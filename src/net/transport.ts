import type { MessageAction } from 'trystero';

/**
 * What the game needs from a network: named messages to everyone or to one
 * peer, in order, and to know who is there. JSON goes through as JSON, typed
 * arrays as bytes (with optional JSON metadata alongside).
 */
export interface Transport {
  readonly selfId: string;
  peers(): string[];
  /** Resolves once the message has left this machine; later messages arrive after it. */
  send(type: string, data: unknown, to?: string, metadata?: unknown): Promise<void> | void;
  /** Registers the one handler for a message type. Binary payloads arrive as ArrayBuffer or typed array. */
  on(type: string, handler: Handler): void;
  onJoin: (peer: string) => void;
  onLeave: (peer: string) => void;
  leave(): void;
  /** How many of the relays that introduce peers to each other are reachable, if the transport uses any. */
  relays?(): { open: number; total: number };
  /** Relay only: whether the connection is up, being re-established (nobody is reported gone meanwhile) or given up. */
  status?: 'connected' | 'reconnecting' | 'lost';
  onStatus?: (status: 'connected' | 'reconnecting' | 'lost') => void;
  /** How the players are connected, for the lobby: through the relay server or peer to peer. */
  readonly kind: 'server' | 'p2p' | 'local';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- messages are untrusted; every handler checks what it got
export type Handler = (data: any, from: string, metadata?: any) => void;

const APP_ID = 'osm-front';

/** Public Nostr relays come and go; asking more of them at once makes it likelier that two players share one. */
const RELAY_REDUNDANCY = 10;

/** Peer-to-peer over WebRTC; peers find each other through public Nostr relays, no server of our own. */
export async function trysteroTransport(roomId: string): Promise<Transport> {
  const { joinRoom, selfId, getRelaySockets } = await import('trystero');
  const room = joinRoom({ appId: APP_ID, relayConfig: { redundancy: RELAY_REDUNDANCY } }, roomId);
  const actions = new Map<string, MessageAction>();
  const action = (type: string): MessageAction => {
    let a = actions.get(type);
    if (!a) actions.set(type, (a = room.makeAction(type)));
    return a;
  };
  const transport: Transport = {
    kind: 'p2p',
    selfId,
    peers: () => Object.keys(room.getPeers()),
    send: (type, data, to, metadata) => action(type).send(data as never, { target: to, metadata: metadata as never }).then(() => {}),
    on: (type, handler) => (action(type).onMessage = (data, { peerId, metadata }) => handler(data, peerId, metadata)),
    onJoin: () => {},
    onLeave: () => {},
    leave: () => void room.leave(),
    relays: () => {
      const sockets = Object.values(getRelaySockets() as Record<string, WebSocket>);
      return { open: sockets.filter((s) => s.readyState === WebSocket.OPEN).length, total: sockets.length };
    },
  };
  room.onPeerJoin = (peer) => transport.onJoin(peer);
  room.onPeerLeave = (peer) => transport.onLeave(peer);
  return transport;
}

/**
 * The same interface between tabs of one browser, over a BroadcastChannel.
 * For developing and testing multiplayer without relays (`?net=local`).
 */
export function localTransport(roomId: string): Transport {
  const channel = new BroadcastChannel(`${APP_ID}:${roomId}`);
  const selfId = Math.random().toString(36).slice(2, 12);
  const known = new Set<string>();
  const handlers = new Map<string, Handler>();
  const post = (kind: string, rest: object = {}) => channel.postMessage({ kind, from: selfId, ...rest });
  const transport: Transport = {
    kind: 'local',
    selfId,
    peers: () => [...known],
    send: (type, data, to, metadata) => post('msg', { type, data, to, metadata }),
    on: (type, handler) => void handlers.set(type, handler),
    onJoin: () => {},
    onLeave: () => {},
    leave: () => {
      post('leave');
      channel.close();
    },
  };
  channel.onmessage = ({ data: m }) => {
    if (m.to && m.to !== selfId) return;
    if (m.kind === 'leave') {
      if (known.delete(m.from)) transport.onLeave(m.from);
      return;
    }
    if (!known.has(m.from)) {
      known.add(m.from);
      if (m.kind === 'join') post('here', { to: m.from });
      transport.onJoin(m.from);
    }
    if (m.kind === 'msg') handlers.get(m.type)?.(m.data, m.from, m.metadata);
  };
  addEventListener('pagehide', () => post('leave'));
  post('join');
  return transport;
}

/**
 * A room's code says where its players meet: codes that begin like this peer to peer, all others on the relay server.
 * Were each player to choose on their own, one of them would sit alone in the other network.
 */
export const P2P_PREFIX = 'p2p-';
export const meetsPeerToPeer = (roomId: string): boolean => roomId.startsWith(P2P_PREFIX);

/** Asks `connect` again and again, with growing pauses, until it answers or `patience` ms are over; then its last error. */
export async function persist<T>(connect: () => Promise<T>, patience: number): Promise<T> {
  const end = Date.now() + patience;
  for (let i = 0; ; i++) {
    try {
      return await connect();
    } catch (err) {
      const wait = Math.min(250 * 2 ** i, 4000);
      if (Date.now() + wait >= end) throw err;
      await new Promise((ok) => setTimeout(ok, wait));
    }
  }
}

/** Raw bytes per chunk of a binary message on the relay: below its frame limit once base64-encoded. */
const CHUNK_BYTES = 600 * 1024;
/** How long to wait for the relay server before giving up on it. */
const RELAY_TIMEOUT_MS = 5000;

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Reconnect backoff in ms: 0.5, 1, 2, 4, then 8 s; and how long the transport keeps trying before it gives up. */
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
const RECONNECT_GIVE_UP_MS = 60_000;

export type NetStatus = 'connected' | 'reconnecting' | 'lost';

/** A random secret per room and tab (sessionStorage survives a reload): the relay derives the peer id from it. */
function roomKey(roomId: string): string {
  const name = `osm-front:key:${roomId}`;
  try {
    const known = sessionStorage.getItem(name);
    if (known) return known;
    const fresh = crypto.randomUUID();
    sessionStorage.setItem(name, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID();
  }
}

/**
 * Through our relay server (`relay/worker.js`, a Cloudflare Worker): one WebSocket per player,
 * the server forwards every message to the others. Works on any network that allows HTTPS,
 * where peer-to-peer WebRTC can fail behind strict routers. Rejects if the server does not answer.
 * If the socket drops later it reconnects with the same key (same peer id); the relay replays the game log.
 * Nobody is reported as gone (`onLeave`) until the transport gives up after RECONNECT_GIVE_UP_MS.
 */
export function relayTransport(baseUrl: string, roomId: string): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const url = `${baseUrl.replace(/^http/, 'ws').replace(/\/$/, '')}/room/${encodeURIComponent(roomId)}?key=${encodeURIComponent(roomKey(roomId))}`;
    const handlers = new Map<string, Handler>();
    const known = new Set<string>();
    /** Binary messages in transit: the chunks received so far, per sender and message. */
    const partial = new Map<string, string[]>();
    let ws: WebSocket;
    let selfId = '';
    let next = 0;
    let resolved = false;
    let closed = false;
    let attempt = 0;
    let downSince = 0;
    /** The newest game number seen; a replay of the same game only needs its turns again (Lockstep drops repeats). */
    let gen = 0;
    const transport: Transport & { status: NetStatus; onStatus: (status: NetStatus) => void } = {
      kind: 'server',
      status: 'connected',
      onStatus: () => {},
      get selfId() {
        return selfId;
      },
      peers: () => [...known],
      send: (type, data, to, meta) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
          const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
          const id = next++;
          const n = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));
          for (let i = 0; i < n; i++) ws.send(JSON.stringify({ type, to, meta, chunk: { id, i, n }, data: toBase64(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES)) }));
        } else ws.send(JSON.stringify({ type, to, meta, data }));
      },
      on: (type, handler) => void handlers.set(type, handler),
      onJoin: () => {},
      onLeave: () => {},
      leave: () => {
        closed = true;
        ws.close(1000, 'bye');
      },
      relays: () => ({ open: ws.readyState === WebSocket.OPEN ? 1 : 0, total: 1 }),
    };
    const setStatus = (status: NetStatus) => {
      if (transport.status === status) return;
      transport.status = status;
      transport.onStatus(status);
    };
    const giveUp = () => {
      if (!closed) setStatus('lost'); // a deliberate leave() is not a loss
      for (const peer of known) transport.onLeave(peer);
      known.clear();
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- relay messages are untrusted; checked below
    const dispatch = (m: any) => {
      if (m.t === 'join') {
        if (typeof m.id === 'string' && !known.has(m.id)) {
          known.add(m.id);
          transport.onJoin(m.id);
        }
        return;
      }
      if (m.t === 'leave') {
        if (known.delete(m.id)) transport.onLeave(m.id);
        return;
      }
      if (typeof m.type !== 'string' || typeof m.from !== 'string') return;
      if (m.chunk) {
        const key = `${m.from}:${m.chunk.id}`;
        const parts = partial.get(key) ?? [];
        parts[m.chunk.i] = m.data;
        partial.set(key, parts);
        if (parts.filter((p) => p !== undefined).length < m.chunk.n) return;
        partial.delete(key);
        const chunks = parts.map(fromBase64);
        const whole = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
        let at = 0;
        for (const c of chunks) {
          whole.set(c, at);
          at += c.length;
        }
        handlers.get(m.type)?.(whole, m.from, m.meta);
      } else handlers.get(m.type)?.(m.data, m.from, m.meta);
    };
    const connect = () => {
      const socket = (ws = new WebSocket(url));
      let timer: ReturnType<typeof setTimeout> | undefined;
      if (!resolved)
        timer = setTimeout(() => {
          socket.close();
          reject(new Error('relay did not answer'));
        }, RELAY_TIMEOUT_MS);
      socket.onmessage = ({ data }) => {
        if (socket !== ws) return;
        let m;
        try {
          m = JSON.parse(data);
        } catch {
          return;
        }
        if (m.t === 'welcome') {
          clearTimeout(timer);
          if (!Array.isArray(m.peers)) return;
          if (!resolved) {
            selfId = m.id;
            for (const peer of m.peers) known.add(peer);
            resolved = true;
            resolve(transport);
            for (const peer of m.peers) transport.onJoin(peer);
            return;
          }
          // A reconnect: an id that changed (relay without keys) means the old identity is gone for good.
          if (m.id !== selfId) {
            giveUp();
            closed = true;
            socket.close();
            return;
          }
          attempt = 0;
          downSince = 0;
          setStatus('connected');
          const now = new Set<string>(m.peers);
          for (const peer of [...known]) if (!now.has(peer)) (known.delete(peer), transport.onLeave(peer));
          for (const peer of now) if (!known.has(peer)) (known.add(peer), transport.onJoin(peer));
          return;
        }
        if (m.t === 'replay') {
          if (!Array.isArray(m.messages)) return;
          for (const sub of m.messages) {
            if (typeof sub !== 'object' || sub === null) continue;
            // The same game again: start and grid are already here, only turns may have been missed.
            if (typeof sub.gen === 'number') {
              if (sub.gen < gen || (sub.gen === gen && sub.type !== 'turn')) continue;
              // Only a turn proves that this game's start and grid were delivered; a fresh page must take them too.
              if (sub.type === 'turn') gen = sub.gen;
            }
            dispatch(sub);
          }
          return;
        }
        if (typeof m.gen === 'number' && m.gen > gen) gen = m.gen;
        dispatch(m);
      };
      socket.onerror = () => {
        if (!resolved) {
          clearTimeout(timer);
          reject(new Error('relay unreachable'));
        }
      };
      socket.onclose = () => {
        clearTimeout(timer);
        if (socket !== ws || !resolved) return;
        if (closed) {
          giveUp();
          return;
        }
        if (!downSince) downSince = Date.now();
        setStatus('reconnecting');
        retry();
      };
    };
    const retry = () => {
      if (closed) return;
      const wait = BACKOFF_MS[Math.min(attempt++, BACKOFF_MS.length - 1)];
      if (Date.now() - downSince + wait > RECONNECT_GIVE_UP_MS) return giveUp();
      setTimeout(connect, wait);
    };
    connect();
  });
}
