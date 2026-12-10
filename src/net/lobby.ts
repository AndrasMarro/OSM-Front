import { sanitizeNation, type NationProfile } from '../core/nation';
import type { Transport } from './transport';

export interface Player {
  nation: NationProfile;
  host: boolean;
}

/**
 * Who is in the room. Peers introduce themselves with a `hello` that carries
 * their nation; whoever opened the room says so and is the host. Should two
 * peers claim that, the one with the smaller id is it, so everybody agrees
 * without a server.
 */
export class Lobby {
  readonly net: Transport;
  /** The other peers. */
  readonly roster = new Map<string, Player>();
  nation: NationProfile;
  /** Called whenever somebody joins, leaves or changes. */
  onChange: () => void = () => {};
  /** The host's map, level, rules and opponents arrived. Untrusted: the receiver validates. */
  onSettings: (data: unknown) => void = () => {};
  private settings: unknown = null;
  private readonly claimsHost: boolean;

  constructor(net: Transport, claimsHost: boolean, nation: NationProfile) {
    this.net = net;
    this.claimsHost = claimsHost;
    this.nation = nation;
    net.on('hello', (data, from) => {
      // Whatever a peer sends is cleaned up before anything here shows or stores it.
      this.roster.set(from, { nation: sanitizeNation(data?.nation), host: data?.host === true });
      // A peer that comes back (reload, reconnect) is not announced as a join: answer its broadcast hello, once.
      if (data?.ask === true) {
        this.hello(from);
        if (this.isHost && this.settings) void this.net.send('settings', this.settings, from);
      }
      this.onChange();
    });
    net.on('settings', (data, from) => {
      if (from === this.hostId && !this.isHost) this.onSettings(data);
    });
    net.onJoin = (peer) => {
      this.hello(peer);
      if (this.isHost && this.settings) void this.net.send('settings', this.settings, peer);
    };
    net.onLeave = (peer) => {
      if (this.roster.delete(peer)) this.onChange();
    };
    this.hello();
  }

  /** The peer everybody takes the timeline from, or null while no host is in the room. */
  get hostId(): string | null {
    const claims = [...this.roster].filter(([, p]) => p.host).map(([id]) => id);
    if (this.claimsHost) claims.push(this.net.selfId);
    return claims.length ? claims.sort()[0] : null;
  }

  get isHost(): boolean {
    return this.hostId === this.net.selfId;
  }

  /** The player edited their nation: tell the room. */
  present(nation: NationProfile): void {
    this.nation = nation;
    this.hello();
    this.onChange();
  }

  /** The host picked something: everybody else shows it. Newcomers get the latest on arrival. */
  publish(settings: unknown): void {
    this.settings = settings;
    if (this.isHost) void this.net.send('settings', settings);
  }

  private hello(to?: string): void {
    void this.net.send('hello', { nation: this.nation, host: this.claimsHost, ask: to === undefined }, to);
  }
}

/** A room from what a player typed: a bare code ("0i6l90") or a whole invitation link. Null if neither. */
export function parseRoom(input: string): string | null {
  const text = input.trim();
  const code = /[#&?]room=([^&#\s]+)/.exec(text)?.[1] ?? text;
  return /^[\w-]{3,40}$/.test(code) ? code : null;
}
