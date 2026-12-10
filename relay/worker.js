/**
 * Multiplayer relay for OSM-Front. The game runs in the players' browsers (host-tick lockstep);
 * this only forwards their messages, so that two players meet even when their networks do not
 * allow a direct WebRTC connection. One Durable Object per room; every message is JSON text.
 *
 *   client -> relay: { type, data, to?, meta?, chunk? }
 *   relay -> client: { t: 'welcome', id, peers } | { t: 'join', id } | { t: 'leave', id } | { t: 'replay', messages } | { ...message, from }
 *
 * Reconnect: a client connects with `?key=<secret>`; its peer id is derived from the key (so it stays the same and the
 * key is never broadcast). A closed socket is only announced as 'leave' after GRACE_MS; a socket that comes back with the
 * same id in time is silent. The relay also logs the host's 'start' / 'grid' / 'turn' messages and replays them to every
 * (re)connecting socket right after 'welcome', so a returning player catches up. Clients without a key behave as before.
 */
import { DurableObject } from 'cloudflare:workers';

const MAX_PEERS = 16;
/** Text frames above this are refused; the client splits big payloads into chunks below it. */
const MAX_FRAME = 900 * 1024;
/** How long a closed socket may come back before the others are told it left. */
const GRACE_MS = 30_000;
/** Game log: only the host's messages of these types are kept. 'start' resets it. */
const LOGGED = new Set(['start', 'grid', 'turn']);
/**
 * Cost trade-off: the log lives in memory and is written to storage in batches (one write per FLUSH_MS or FLUSH_COUNT
 * messages) instead of per turn, to stay inside the free tier's write quota; a crash can lose the last ~2 s, which the
 * next host turns do not repair (clients would wait for the missing turn). Capped at LOG_MAX bytes: beyond it recording
 * stops and replay is switched off, because a log with a hole is worse than none.
 */
const LOG_MAX = 8 * 1024 * 1024;
const FLUSH_MS = 2000;
const FLUSH_COUNT = 100;
/** One replay frame stays below MAX_FRAME. */
const REPLAY_FRAME = 500 * 1024;

async function peerId(key, room) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key + room));
  return [...new Uint8Array(hash).slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = /^\/room\/([\w-]{3,40})$/.exec(url.pathname);
    if (!match) return new Response('OSM-Front relay. Connect a WebSocket to /room/<id>.', { status: match === null && url.pathname === '/' ? 200 : 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(match[1])).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    /** Serialized host messages in order, and their size. */
    this.log = [];
    this.logBytes = 0;
    this.flushed = 0;
    this.overflow = false;
    this.hostId = '';
    /** Game number: counts 'start' messages, so clients can tell a replay of their game from a new one. */
    this.gen = 0;
    /** Peers whose socket closed, with the time their grace ends: { id: deadline }. */
    this.gone = {};
    this.flushTimer = null;
    // After hibernation the fields are fresh: restore them from storage.
    ctx.blockConcurrencyWhile(async () => {
      const meta = await ctx.storage.get('meta');
      if (meta) ({ hostId: this.hostId, overflow: this.overflow, gen: this.gen } = meta);
      this.gone = (await ctx.storage.get('gone')) ?? {};
      for (const text of (await ctx.storage.list({ prefix: 'm:' })).values()) {
        this.log.push(text);
        this.logBytes += text.length;
      }
      this.flushed = this.log.length;
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const room = url.pathname.slice('/room/'.length);
    const key = url.searchParams.get('key');
    const keyed = !!key && key.length >= 8 && key.length <= 100;
    const id = keyed ? await peerId(key, room) : crypto.randomUUID().slice(0, 12);
    // A stale socket of the same player is closed without a 'leave'.
    const stale = this.ctx.getWebSockets(id);
    if (this.ctx.getWebSockets().length - stale.length >= MAX_PEERS) return new Response('Room is full', { status: 403 });
    for (const old of stale) {
      old.serializeAttachment({ stale: true });
      try {
        old.close(4000, 'replaced');
      } catch {
        // already closed
      }
    }
    const returning = stale.length > 0 || id in this.gone;
    if (id in this.gone) {
      delete this.gone[id];
      await this.saveGone();
    }
    const others = new Set(this.ctx.getWebSockets().filter((ws) => !ws.deserializeAttachment()?.stale).map((ws) => this.ctx.getTags(ws)[0]));
    for (const g of Object.keys(this.gone)) others.add(g);
    others.delete(id);
    const { 0: client, 1: server } = new WebSocketPair();
    // Hibernation: the object may sleep between messages; the tag keeps each socket's peer id.
    this.ctx.acceptWebSocket(server, [id]);
    server.serializeAttachment({ keyed });
    server.send(JSON.stringify({ t: 'welcome', id, peers: [...others] }));
    if (!returning) this.broadcast(JSON.stringify({ t: 'join', id }), server);
    if (id !== this.hostId) this.replay(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  replay(ws) {
    if (this.overflow || this.log.length === 0) return;
    let batch = [];
    let size = 0;
    const send = () => {
      if (batch.length) ws.send(`{"t":"replay","messages":[${batch.join(',')}]}`);
      batch = [];
      size = 0;
    };
    for (const text of this.log) {
      if (size + text.length > REPLAY_FRAME) send();
      batch.push(text);
      size += text.length;
    }
    send();
  }

  webSocketMessage(ws, message) {
    if (typeof message !== 'string' || message.length > MAX_FRAME) return;
    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    if (typeof msg !== 'object' || msg === null || typeof msg.type !== 'string') return;
    const from = this.ctx.getTags(ws)[0];
    msg.from = from;
    if (typeof msg.to !== 'string' && LOGGED.has(msg.type)) this.record(from, msg);
    const out = JSON.stringify(msg);
    if (typeof msg.to === 'string') {
      for (const peer of this.ctx.getWebSockets(msg.to)) {
        try {
          peer.send(out);
        } catch {
          // a socket on its way out
        }
      }
    } else this.broadcast(out, ws);
  }

  /** Keeps the host's broadcast; whoever sends 'start' is the host, unless the current host is still around. */
  record(from, msg) {
    if (msg.type === 'start') {
      const hostHere = this.hostId && this.hostId !== from && (this.ctx.getWebSockets(this.hostId).length > 0 || this.hostId in this.gone);
      if (hostHere) return;
      this.hostId = from;
      this.gen++;
      this.log = [];
      this.logBytes = 0;
      this.flushed = 0;
      this.overflow = false;
      this.resetStorage = true;
    } else if (from !== this.hostId || this.overflow) return;
    msg.gen = this.gen;
    const text = JSON.stringify(msg);
    if (this.logBytes + text.length > LOG_MAX) {
      this.overflow = true;
      this.log = [];
    } else {
      this.log.push(text);
      this.logBytes += text.length;
    }
    if (this.log.length - this.flushed >= FLUSH_COUNT || this.overflow) void this.flush();
    else this.flushTimer ??= setTimeout(() => void this.flush(), FLUSH_MS);
  }

  async flush() {
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const storage = this.ctx.storage;
    if (this.resetStorage) {
      this.resetStorage = false;
      await storage.deleteAll();
      await storage.put('gone', this.gone);
    }
    await storage.put('meta', { hostId: this.hostId, overflow: this.overflow, gen: this.gen });
    for (let i = this.flushed; i < this.log.length; i += 100) {
      const entries = {};
      for (let j = i; j < Math.min(i + 100, this.log.length); j++) entries[`m:${String(j).padStart(8, '0')}`] = this.log[j];
      await storage.put(entries);
    }
    this.flushed = this.log.length;
  }

  saveGone() {
    return this.ctx.storage.put('gone', this.gone);
  }

  webSocketClose(ws, code) {
    return this.left(ws, code);
  }

  webSocketError(ws) {
    return this.left(ws, 1006);
  }

  async left(ws, code) {
    const id = this.ctx.getTags(ws)[0];
    const att = ws.deserializeAttachment();
    try {
      ws.close(1000, 'bye');
    } catch {
      // already closed
    }
    if (att?.stale) return; // replaced by a newer socket of the same player
    // A deliberate leave (1000) or a client that cannot come back (no key) is announced at once.
    if (code === 1000 || !att?.keyed) {
      this.broadcast(JSON.stringify({ t: 'leave', id }), ws);
      return;
    }
    this.gone[id] = Date.now() + GRACE_MS;
    await this.saveGone();
    await this.ctx.storage.setAlarm(Math.min(...Object.values(this.gone)));
  }

  /** Ends the grace period of everybody who did not come back. */
  async alarm() {
    const now = Date.now();
    for (const [id, deadline] of Object.entries(this.gone)) {
      if (deadline > now) continue;
      delete this.gone[id];
      if (this.ctx.getWebSockets(id).length === 0) this.broadcast(JSON.stringify({ t: 'leave', id }));
    }
    await this.saveGone();
    const rest = Object.values(this.gone);
    if (rest.length) await this.ctx.storage.setAlarm(Math.min(...rest));
  }

  broadcast(text, except) {
    for (const peer of this.ctx.getWebSockets()) {
      if (peer === except) continue;
      try {
        peer.send(text);
      } catch {
        // a socket on its way out
      }
    }
  }
}
