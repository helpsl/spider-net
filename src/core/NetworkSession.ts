import type NetworkSessionType from "../types/NetworkSessionType";
import { LocalNetworkGamer, NetworkGamer, type PacketSender } from "./net/NetworkGamer";
import { GetIdentity, IdForPublicKey, Verify, type Identity } from "./net/Identity";
import Peer from "./net/Peer";
import Relay, { CreateRelayChannel, RelayBrokers, type RelayChannel } from "./net/Relay";
import type SendDataOptions from "./net/SendDataOptions";
import { DecodeSignal, EncodeSignal, type InviteCode } from "./net/SignalCode";

export { LocalNetworkGamer, NetworkGamer };

export interface GamerJoinedEventArgs {
  Gamer: NetworkGamer;
}
export interface GamerLeftEventArgs {
  Gamer: NetworkGamer;
}
export interface PacketReceivedEventArgs {
  /** The local gamer whose inbox the packet is in: read it with ReceiveData. */
  Gamer: LocalNetworkGamer;
}

/** Why a session ended, from this machine's point of view. */
export type NetworkSessionEndReason =
  /** The host left or closed the session. */
  | 'HostEndedSession'
  /** The connection to the host failed or was lost. */
  | 'Disconnected'
  /** The host already had the maximum number of players. */
  | 'SessionFull';

export interface NetworkSessionEndedEventArgs {
  EndReason: NetworkSessionEndReason;
}

/** Choices for NetworkSession.Create and Join. */
export interface NetworkSessionOptions {
  /**
   * Which kind of page this is ("chat"; absent for games). Invites and
   * same-browser sessions only work between pages of the same kind.
   */
  App?: string;
  /**
   * When the host leaves, the player who joined first after it becomes the
   * host, instead of the session ending. Players not directly connected to
   * the new host leave.
   */
  KeepGoingWithoutHost?: boolean;
  /** Refuse to start without WebCrypto (Identity), instead of falling back to unverified ids. */
  RequireIdentity?: boolean;
}

/** Someone in the session as the host lists them, connected directly to this player or not. */
export interface SessionMember {
  readonly Id: string;
  readonly Gamertag: string;
  readonly JoinOrder: number;
  /** Signing key (Identity), or null on a page without WebCrypto. */
  readonly PublicKey: string | null;
}

/** A session found by NetworkSession.Find. */
export interface AvailableNetworkSession {
  readonly SessionId: string;
  readonly HostGamertag: string;
  readonly CurrentGamerCount: number;
  readonly OpenPublicGamerSlots: number;
}

/** 32-bit FNV-1a hash of a SendLatest key, sent instead of the string. */
function LatestKeyHash(key: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Bytes before a SendLatest payload: key hash and sequence number, both uint32. */
const LatestHeaderBytes = 8;

function CreateRandomId() {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
}

/**
 * This tab's player name. Kept per tab (sessionStorage) so two tabs of one
 * browser show up as different players; survives reloads where allowed.
 */
let localGamertag = (() => {
  try {
    const saved = sessionStorage.getItem('gamertag');
    if (saved)
      return saved;
  } catch {
    // Storage unavailable (private mode, sandbox): fall back to a fresh name.
  }
  const name = `Player ${Math.floor(100 + Math.random() * 900)}`;
  try {
    sessionStorage.setItem('gamertag', name);
  } catch {
    // Not remembered; fine.
  }
  return name;
})();

// ---------------------------------------------------------------------------
// Same-browser discovery: hosts announce on a BroadcastChannel so other tabs
// can list and join them without exchanging codes. Handy for local testing.

type LocalMessage =
  | { t: 'announce', s: string, host: string, count: number, max: number, app?: string }
  | { t: 'gone', s: string }
  | { t: 'join', s: string, from: string }
  | { t: 'invite', to: string, code: string }
  | { t: 'reply', s: string, code: string };

const AnnounceIntervalMs = 1000;
/** Most packets kept from a peer before its 'hello' introduces it. */
const MaxEarlyPackets = 64;
/** How long the host waits, after accepting a reply, for the connection to open. */
const ReplyConnectTimeoutMs = 30000;
const RelayBrokerCount = RelayBrokers.length;
/** Joining through the relays: attempts, each with fresh connection details, before giving up. */
const JoinAttempts = 3;
/** How long a joiner waits for the host's answer through the relays (else: the reply code, by hand). */
const JoinAnswerTimeoutMs = 25000;
/** How long a joiner waits, once answered, for the connection to open before trying again. */
const JoinConnectTimeoutMs = 20000;
/**
 * How long a connection between two members (neither the host) has to
 * open, counted from when its offer is sent or received, before it's
 * dropped for another attempt with fresh connection details.
 */
const LinkTimeoutMs = 45000;
/** Waits before each new attempt at a member connection that didn't open; the last repeats. */
const LinkRetryMs = [2000, 5000, 15000, 30000, 60000];

/**
 * Messages on an invite's relay channel, for joining with fresh connection
 * details: the joiner's offer, made when it opens the link, and the host's
 * answer to it. (Text that isn't one of these is a reply code.)
 */
type RelayJoinMessage =
  | { t: 'join', id: string, sdp: string }
  | { t: 'answer', id: string, sdp: string }
  /** An address found after the details were sent (Peer.OnLateCandidate), from the joiner (`from` 'j') or host ('h'). */
  | { t: 'candidate', id: string, from: 'j' | 'h', c: RTCIceCandidateInit };

function ParseRelayJoinMessage(text: string): RelayJoinMessage | null {
  if (!text.startsWith('{'))
    return null;
  try {
    const message = JSON.parse(text) as RelayJoinMessage;
    if (typeof message.id !== 'string')
      return null;
    if (message.t === 'candidate')
      return (message.from === 'j' || message.from === 'h') && typeof message.c === 'object' && message.c !== null ? message : null;
    return (message.t === 'join' || message.t === 'answer') && typeof message.sdp === 'string' ? message : null;
  } catch {
    return null;
  }
}
const local = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('network-sessions');
const announced = new Map<string, AvailableNetworkSession & { seen: number, app?: string }>();
const localListeners = new Set<(message: LocalMessage) => void>();

if (local) {
  local.onmessage = (e: MessageEvent<LocalMessage>) => {
    const message = e.data;
    if (message.t === 'announce') {
      announced.set(message.s, {
        app: message.app,
        SessionId: message.s,
        HostGamertag: message.host,
        CurrentGamerCount: message.count,
        OpenPublicGamerSlots: Math.max(message.max - message.count, 0),
        seen: performance.now(),
      });
    } else if (message.t === 'gone') {
      announced.delete(message.s);
    }
    for (const listener of localListeners)
      listener(message);
  };
}

function postToSameBrowserTabs(message: LocalMessage) {
  local?.postMessage(message);
}

// ---------------------------------------------------------------------------

/**
 * A peer-to-peer multiplayer session over WebRTC data channels. Every player
 * connects directly to every other player; the host admits new players and
 * relays connection details between them. A connection between two members
 * that doesn't open, or drops, is tried again with fresh details for as
 * long as both are in the session (linkMembers).
 *
 * Players join with invite codes exchanged out of band (the host's invite,
 * then the joiner's reply), or automatically between tabs of one browser.
 *
 * Events are queued as they happen and raised during Update, so game code
 * sees them at a predictable point in its update.
 */
export default class NetworkSession implements PacketSender {
  /** Name used for local gamers in new sessions. */
  static get LocalGamertag() {
    return localGamertag;
  }
  static set LocalGamertag(value: string) {
    localGamertag = value;
    try {
      sessionStorage.setItem('gamertag', value);
    } catch {
      // Not remembered; fine.
    }
  }

  readonly Id: string;
  readonly MaxGamers: number;
  /**
   * Everyone in the session as the host lists them, including players this
   * one couldn't connect to directly (who aren't in AllGamers). Players
   * reached directly are in both.
   */
  Members: SessionMember[] = [];
  readonly AllGamers: NetworkGamer[] = [];
  readonly LocalGamers: LocalNetworkGamer[] = [];

  /** Joining only: the code the host needs to admit this player. */
  ReplyCode: string | null = null;
  /**
   * Whether the latest invite (host) or the reply code (joining) carries
   * this device's public address. Without it, only players on the same
   * network can connect.
   */
  HasPublicAddress = false;
  /** Joining: whether the reply is being sent to the host automatically, through the relays. */
  SendsReplyAutomatically = false;
  /**
   * Host: a reply arrived through the relays and is being connected;
   * `connected` resolves to whether the connection opened.
   */
  ReplyArrived?: (connected: Promise<boolean>) => void;

  /** Members changed (raised during Update, like the other events). */
  MembersChanged?: () => void;
  GamerJoined?: (e: GamerJoinedEventArgs) => void;
  GamerLeft?: (e: GamerLeftEventArgs) => void;
  SessionEnded?: (e: NetworkSessionEndedEventArgs) => void;
  /**
   * Raised the moment a packet from another machine arrives, not during
   * Update, so game logic can react without waiting for the next update.
   * Optional: games can instead read packets in Update, as XNA games did.
   * A game on a variable time step can call Game.UpdateNow here to run its
   * Update straight away with the time elapsed so far.
   */
  PacketReceived?: (e: PacketReceivedEventArgs) => void;

  private isHost: boolean;
  private hostId: string;
  private readonly options: NetworkSessionOptions;
  private readonly identity: Identity | null;
  /** Peers whose hello has been checked (and, with identities, its signature verified). */
  private readonly verified = new WeakSet<Peer>();
  /**
   * Connections with other members (neither of us the host), by their id:
   * the attempt under way or last made (its id goes with its offer, answer
   * and late addresses), how many there have been since it last opened,
   * the timer for the next, and how far the last one that failed got.
   */
  private readonly links = new Map<string, { attempt: string, tries: number, retry: number, failed: string | null }>();
  /** Each peer's control messages, handled one after another (checking a hello takes a moment). */
  private readonly controlQueues = new WeakMap<Peer, Promise<void>>();
  /** Peers that said they were leaving, rather than their connection failing. */
  private readonly saidBye = new WeakSet<Peer>();
  /** Open (or opening) connections, by the remote gamer's id. */
  private readonly peers = new Map<string, Peer>();
  /** Host only: invites handed out and waiting for a reply, by invite id; and joins through the relays being connected, by "join:" and their id. */
  private readonly pendingInvites = new Map<string, Peer>();
  /** Joining through the relays: which attempt this is (1-based), and what it's waiting for. */
  private joinAttempt = 0;
  private joinPhase = '';
  /** Host: the last player connecting through the relays (for Diagnostics). */
  private lastJoin: Peer | null = null;
  /** Host only: joins through the relays already answered, by id; and those still connecting, for their late candidates. */
  private readonly relayedJoins = new Set<string>();
  private readonly relayedJoinPeers = new Map<string, Peer>();
  private readonly events: (() => void)[] = [];
  /** SendLatest: the last sequence number sent, per key hash. */
  private readonly latestSent = new Map<number, number>();
  /** SendLatest: the newest sequence number delivered, per "sender id:key hash". */
  private readonly latestReceived = new Map<string, number>();
  private readonly sameBrowserMessageHandler = (message: LocalMessage) => { void this.handleSameBrowserMessage(message); };
  private announceTimer = 0;
  /** Packets from a peer whose 'hello' hasn't arrived yet. */
  private readonly earlyData = new Map<Peer, ArrayBuffer[]>();
  /** Passes reply codes automatically: the host listens for them, a joiner sends one. */
  private relay: Relay | null = null;
  /** Host: join order for the next player admitted. */
  private nextJoinOrder = 1;
  private ended = false;
  private disposed = false;

  private constructor(isHost: boolean, sessionId: string, hostId: string | null, maxGamers: number, identity: Identity | null, options: NetworkSessionOptions) {
    this.isHost = isHost;
    this.Id = sessionId;
    this.MaxGamers = maxGamers;
    this.identity = identity;
    this.options = options;

    const me = new LocalNetworkGamer(identity?.Id ?? CreateRandomId(), localGamertag, isHost, 0, this);
    me.PublicKey = identity?.PublicKey ?? null;
    this.hostId = hostId ?? me.Id;
    this.LocalGamers.push(me);
    // The host is in straight away; a joiner joins once the host admits it.
    if (isHost) {
      me.JoinOrder = 0;
      this.addGamerInJoinOrder(me);
      this.updateMembers();
    }
    localListeners.add(this.sameBrowserMessageHandler);
  }

  private static async identityFor(options: NetworkSessionOptions) {
    const identity = await GetIdentity();
    if (!identity && options.RequireIdentity)
      throw new Error("This page needs a secure connection (https) for encryption. Open it over https and try again.");
    return identity;
  }

  /** Whether this player is the host (which can change, see NetworkSessionOptions.KeepGoingWithoutHost). */
  get IsHost() {
    return this.isHost;
  }

  /**
   * The direct connection to a gamer, for sending media tracks
   * (Peer.AddTrack); undefined for local gamers and players not reached
   * directly.
   */
  PeerFor(gamer: NetworkGamer): Peer | undefined {
    const peer = this.peers.get(gamer.Id);
    return peer && this.verified.has(peer) ? peer : undefined;
  }

  get Host(): NetworkGamer | undefined {
    return this.AllGamers.find((g) => g.IsHost);
  }

  get RemoteGamers(): NetworkGamer[] {
    return this.AllGamers.filter((g) => !g.IsLocal);
  }

  /** Host: always. Joining: once the host has admitted this player. */
  get IsConnected() {
    return this.AllGamers.includes(this.LocalGamers[0]);
  }

  /** Starts hosting a session. */
  static async Create(_sessionType: NetworkSessionType, _maxLocalGamers: number, maxGamers: number, options: NetworkSessionOptions = {}): Promise<NetworkSession> {
    const identity = await NetworkSession.identityFor(options);
    const session = new NetworkSession(true, CreateRandomId(), null, maxGamers, identity, options);
    session.announceToSameBrowserTabs();
    session.announceTimer = window.setInterval(() => session.announceToSameBrowserTabs(), AnnounceIntervalMs);
    return session;
  }

  /** Sessions hosted in other tabs of this browser. */
  static Find(_sessionType: NetworkSessionType, _maxLocalGamers: number, app?: string): AvailableNetworkSession[] {
    const now = performance.now();
    const result: AvailableNetworkSession[] = [];
    for (const [id, session] of announced) {
      if (now - session.seen > AnnounceIntervalMs * 3)
        announced.delete(id);
      else if (session.OpenPublicGamerSlots > 0 && session.app === app)
        result.push(session);
    }
    return result;
  }

  /**
   * Joins a session from an invite code or link, or one returned by Find.
   * With a code, the session waits for the host to accept ReplyCode.
   */
  static async Join(target: string | AvailableNetworkSession, options: NetworkSessionOptions = {}): Promise<NetworkSession> {
    if (typeof target === 'string') {
      const invite = await DecodeSignal(target);
      if (invite?.kind !== 'invite' || typeof invite.host !== 'string' || typeof invite.session !== 'string')
        throw new Error("That isn't an invite code. Ask the host for a new invite link.");
      if (invite.app !== options.App)
        throw new Error("That invite is for a different page.");
      const identity = await NetworkSession.identityFor(options);
      const session = new NetworkSession(false, invite.session, invite.host, Infinity, identity, options);
      if (invite.relay) {
        // Fresh connection details, swapped through the relays now (see joinThroughRelays).
        session.SendsReplyAutomatically = true;
        void session.joinThroughRelays(invite as InviteCode & { relay: RelayChannel });
      } else
        await session.acceptInvite(invite);
      return session;
    }

    // Same-browser session: swap the same codes over the BroadcastChannel.
    const me = CreateRandomId();
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        localListeners.delete(waitForInvite);
        reject(new Error("The host didn't respond. The session may have closed."));
      }, 5000);
      const waitForInvite = (message: LocalMessage) => {
        if (message.t === 'invite' && message.to === me) {
          clearTimeout(timer);
          localListeners.delete(waitForInvite);
          resolve(message.code);
        }
      };
      localListeners.add(waitForInvite);
      postToSameBrowserTabs({ t: 'join', s: target.SessionId, from: me });
    });

    const joined = await NetworkSession.Join(code, options);
    if (joined.ReplyCode)
      postToSameBrowserTabs({ t: 'reply', s: joined.Id, code: joined.ReplyCode });
    return joined;
  }

  /**
   * Joining: answers the offer in the invite itself, for the host to accept
   * as a reply code (ReplyCode, copied back by hand; or sent through the
   * relays, `relay`). The offer may be minutes old by now.
   */
  private async acceptInvite(invite: InviteCode, relay?: RelayChannel) {
    const peer = this.createPeerFor(invite.host);
    const answer = await peer.AcceptOffer(invite.sdp);
    this.HasPublicAddress = peer.HasPublicAddress;
    this.ReplyCode = await EncodeSignal({ kind: 'reply', session: invite.session, invite: invite.invite, sdp: answer });
    if (!relay)
      return;
    // Send the reply straight to the host, until connected (a minute at most).
    const relays = this.relay ??= new Relay();
    void relays.Send(relay, this.ReplyCode, peer.WhenOpen(60000));
  }

  /**
   * Joining through an invite's relay channel, with fresh connection
   * details: this side makes an offer now, the host answers it straight
   * away, and both start connecting at once. The invite's own offer was
   * made when the host copied the link (or before), and routers forget the
   * openings it relies on within a minute or two, so a link opened later
   * would often fail. If the connection doesn't open, it tries again with
   * new details (JoinAttempts in all); if no answer comes back at all (the
   * relays can't reach the host), it falls back to the invite's own offer
   * and a reply code to copy back by hand.
   */
  private async joinThroughRelays(invite: InviteCode & { relay: RelayChannel }) {
    const relays = this.relay ??= new Relay();
    let waiting: { id: string, answered: (sdp: string) => void } | null = null;
    let current: { id: string, peer: Peer } | null = null;
    relays.Listen(invite.relay, (text) => {
      const message = ParseRelayJoinMessage(text);
      if (message?.t === 'answer' && message.id === waiting?.id)
        waiting.answered(message.sdp);
      else if (message?.t === 'candidate' && message.from === 'h' && message.id === current?.id)
        current.peer.AddCandidate(message.c);
    });
    for (let attempt = 0; attempt < JoinAttempts && !this.ended; attempt++) {
      this.joinAttempt = attempt + 1;
      this.joinPhase = 'finding addresses';
      // A new connection, replacing the last (which then closes unnoticed).
      const previous = this.peers.get(invite.host);
      const peer = this.createPeerFor(invite.host);
      previous?.Close();
      const id = CreateRandomId();
      current = { id, peer };
      // Addresses found after the offer went, sent on as they come, until connected.
      peer.OnLateCandidate = (c) => void relays.Send(invite.relay, JSON.stringify({ t: 'candidate', id, from: 'j', c } satisfies RelayJoinMessage),
        peer.WhenOpen(JoinAnswerTimeoutMs + JoinConnectTimeoutMs), 2000, JoinAnswerTimeoutMs + JoinConnectTimeoutMs);
      const offer = await peer.CreateOffer();
      this.HasPublicAddress = peer.HasPublicAddress;
      const answer = new Promise<string | null>((resolve) => {
        waiting = { id, answered: resolve };
        setTimeout(() => resolve(null), JoinAnswerTimeoutMs);
      });
      this.joinPhase = "waiting for the host's answer";
      void relays.Send(invite.relay, JSON.stringify({ t: 'join', id, sdp: offer } satisfies RelayJoinMessage), answer, 2000, JoinAnswerTimeoutMs);
      const sdp = await answer;
      waiting = null;
      if (this.ended)
        return;
      if (sdp === null) {
        if (attempt > 0)
          break;
        // The host never answered: perhaps it can't reach the relays. The
        // invite's own offer, and a reply code to copy back by hand.
        relays.Forget(invite.relay);
        this.peers.delete(invite.host);
        peer.Close();
        this.joinPhase = 'no answer through the relays: the host needs your reply code';
        await this.acceptInvite(invite, invite.relay);
        return;
      }
      this.joinPhase = 'connecting';
      await peer.AcceptAnswer(sdp);
      if (await peer.WhenOpen(JoinConnectTimeoutMs))
        break;
    }
    relays.Forget(invite.relay);
    if (!this.ended && !this.peers.get(invite.host)?.IsOpen)
      this.endSession('Disconnected');
  }

  /**
   * Host: someone opened an invite link and sent a fresh offer through its
   * relay channel (see joinThroughRelays): answer it, through the relays.
   */
  private async answerRelayedJoin(relays: Relay, channel: RelayChannel, message: RelayJoinMessage & { t: 'join' }) {
    // The same offer arrives once per broker, and repeatedly until answered.
    if (this.relayedJoins.has(message.id))
      return;
    this.relayedJoins.add(message.id);
    const peer = this.attachPeerHandlers(new Peer());
    this.pendingInvites.set(`join:${message.id}`, peer);
    this.relayedJoinPeers.set(message.id, peer);
    this.lastJoin = peer;
    const connected = peer.WhenOpen(JoinConnectTimeoutMs + 10000);
    // Addresses found after the answer went, sent on as they come, until connected.
    peer.OnLateCandidate = (c) => void relays.Send(channel, JSON.stringify({ t: 'candidate', id: message.id, from: 'h', c } satisfies RelayJoinMessage),
      connected, 2000, JoinConnectTimeoutMs + 10000);
    const answer = await peer.AcceptOffer(message.sdp);
    void relays.Send(channel, JSON.stringify({ t: 'answer', id: message.id, sdp: answer } satisfies RelayJoinMessage), connected, 2000, JoinConnectTimeoutMs);
    // A connection that never opened is no use to anyone (the joiner tries again with a new one).
    void connected.then((open) => {
      this.relayedJoinPeers.delete(message.id);
      if (!open)
        peer.Close();
    });
    this.ReplyArrived?.(connected);
  }

  /**
   * Host: prepares a single-use invite. Share it as a link. With `relay`,
   * the joiner's reply comes back automatically through the relays;
   * either way, a reply code pasted into AcceptReply works too.
   */
  async CreateInvite(relay = true): Promise<string> {
    if (!this.IsHost)
      throw new Error("Only the host can invite players.");
    const inviteId = CreateRandomId();
    const peer = this.attachPeerHandlers(new Peer());
    this.pendingInvites.set(inviteId, peer);

    // Don't let unanswered invites pile up.
    if (this.pendingInvites.size > 8) {
      const [oldest] = this.pendingInvites.keys();
      this.pendingInvites.get(oldest)?.Close();
      this.pendingInvites.delete(oldest);
    }

    const sdp = await peer.CreateOffer();
    this.HasPublicAddress = peer.HasPublicAddress;

    if (!relay)
      return EncodeSignal({ kind: 'invite', session: this.Id, host: this.hostId, hostTag: this.LocalGamers[0].Gamertag, invite: inviteId, sdp, app: this.options.App });

    // Listen for the reply on a fresh relay channel, so the joiner needn't send it back by hand.
    const relays = this.relay ??= new Relay();
    const channel = CreateRelayChannel();
    // Kept listening while hosting: the link stays good for joining with
    // fresh details (see joinThroughRelays), as many times as it's opened.
    relays.Listen(channel, (text) => {
      const message = ParseRelayJoinMessage(text);
      if (message) {
        if (message.t === 'join')
          void this.answerRelayedJoin(relays, channel, message).catch((e) => console.warn('Relayed join:', e));
        else if (message.t === 'candidate' && message.from === 'j')
          this.relayedJoinPeers.get(message.id)?.AddCandidate(message.c);
        return;
      }
      // A reply code: the same one arrives once per broker, and repeatedly until connected.
      if (!this.pendingInvites.has(inviteId))
        return;
      this.AcceptReply(text)
        .then(({ connected }) => this.ReplyArrived?.(connected))
        .catch((e) => console.warn('Relayed reply:', e));
    });
    return EncodeSignal({ kind: 'invite', session: this.Id, host: this.hostId, hostTag: this.LocalGamers[0].Gamertag, invite: inviteId, sdp, relay: channel, app: this.options.App });
  }

  /**
   * Host: admits the player who sent this reply code. Resolves once the
   * reply is applied, with `connected`: whether the connection opened
   * within ReplyConnectTimeoutMs.
   */
  async AcceptReply(text: string): Promise<{ connected: Promise<boolean> }> {
    const reply = await DecodeSignal(text);
    if (reply?.kind !== 'reply')
      throw new Error("That isn't a reply code.");
    if (reply.session !== this.Id)
      throw new Error("That reply is for a different session.");
    const peer = this.pendingInvites.get(reply.invite);
    if (!peer)
      throw new Error("That reply's invite was already used. Send a new invite.");
    this.pendingInvites.delete(reply.invite);
    await peer.AcceptAnswer(reply.sdp);
    const connected = peer.WhenOpen(ReplyConnectTimeoutMs);
    // A connection that never opened is no use to anyone.
    void connected.then((open) => { if (!open) peer.Close(); });
    return { connected };
  }

  /**
   * A line on how connecting is going, to show players (and for them to
   * report when it fails); null when there's nothing to show. Joining: the
   * attempt, what it's waiting for, how many relays are reachable, and the
   * connection's details (Peer.Diagnostics). Hosting: the last player
   * connecting through the relays.
   */
  get Diagnostics(): string | null {
    const relays = this.relay ? `relays ${this.relay.ConnectedCount}/${RelayBrokerCount}` : 'no relays';
    if (!this.IsHost) {
      if (this.IsConnected)
        return null;
      const peer = this.peers.get(this.hostId);
      const attempt = this.joinAttempt ? `attempt ${this.joinAttempt} of ${JoinAttempts}, ${this.joinPhase}; ` : '';
      return `${attempt}${relays}; ${peer?.Diagnostics ?? 'no connection'}`;
    }
    return this.lastJoin && !this.lastJoin.IsOpen ? `Last player connecting: ${this.lastJoin.Diagnostics}; ${relays}` : null;
  }

  /**
   * The full story of the connection Diagnostics is about, for the player
   * to copy and send to whoever's helping (Peer.Report: every route tried
   * and a timeline), with the browser and what this side is doing. Kinds
   * of address only, never the addresses themselves.
   */
  async DiagnosticsReport(): Promise<string> {
    // Hosting with no one connecting yet: the newest invite's connection, for what this side found.
    const invite = [...this.pendingInvites.values()].at(-1);
    const peer = this.IsHost ? this.lastJoin ?? invite : this.peers.get(this.hostId);
    const ua = navigator.userAgent;
    const browser = /(Edg|OPR|SamsungBrowser|Firefox|CriOS|FxiOS|Chrome|Version)\/(\d+)/.exec(ua);
    // The most specific first: Android's says Linux as well, and an iPad's may say Mac OS X.
    const system = ['Android', 'iPhone', 'iPad', 'CrOS', 'Windows', 'Mac OS X', 'Linux'].find((name) => ua.includes(name));
    return [
      `${this.options.App ?? 'game'}, ${this.IsHost ? 'hosting' : 'joining'}; ${browser ? `${browser[1] === 'Version' ? 'Safari' : browser[1]} ${browser[2]}` : 'browser?'} on ${system ?? '?'}`,
      // What Diagnostics adds to the connection's own (in its report).
      `${!this.IsHost && this.joinAttempt ? `attempt ${this.joinAttempt} of ${JoinAttempts}, ${this.joinPhase}; ` : ''}${this.IsConnected ? 'in the session' : 'not in the session yet'}; `
        + (this.relay ? `relays ${this.relay.ConnectedCount}/${RelayBrokerCount}` : 'no relays'),
      peer ? `${!this.IsHost ? '' : peer === this.lastJoin ? 'last player connecting: ' : 'newest invite, no one connecting yet: '}${await peer.Report()}` : 'no invite made yet',
    ].join('\n');
  }

  /** Raises queued events. Call once per game update. */
  Update() {
    const pending = this.events.splice(0);
    for (const raise of pending) {
      if (this.disposed)
        break;
      raise();
    }
  }

  /** Leaves the session and closes every connection. */
  Dispose() {
    if (this.disposed)
      return;
    this.disposed = true;
    this.ended = true;
    clearInterval(this.announceTimer);
    this.relay?.Close();
    this.relay = null;
    localListeners.delete(this.sameBrowserMessageHandler);
    if (this.IsHost)
      postToSameBrowserTabs({ t: 'gone', s: this.Id });
    for (const peer of [...this.peers.values(), ...this.pendingInvites.values()]) {
      peer.SendControl({ t: 'bye' });
      peer.Close();
    }
    this.peers.clear();
    this.pendingInvites.clear();
  }

  // -------------------------------------------------------------------------

  /** PacketSender: delivers a local gamer's packet. */
  SendPacket(from: LocalNetworkGamer, data: ArrayBuffer, options: SendDataOptions, recipient?: NetworkGamer) {
    if (this.ended)
      return;
    if (recipient) {
      if (recipient instanceof LocalNetworkGamer)
        recipient.DeliverPacket(from, data.slice(0));
      else
        this.peers.get(recipient.Id)?.SendData(data, options);
      return;
    }
    for (const gamer of this.LocalGamers)
      gamer.DeliverPacket(from, data.slice(0));
    for (const peer of this.peers.values())
      peer.SendData(data, options);
  }

  /** PacketSender: sends a local gamer's SendLatest packet. */
  SendLatestPacket(from: LocalNetworkGamer, data: ArrayBuffer, key: string, recipient?: NetworkGamer) {
    if (this.ended)
      return;
    const keyHash = LatestKeyHash(key);
    const sequence = ((this.latestSent.get(keyHash) ?? 0) + 1) >>> 0;
    this.latestSent.set(keyHash, sequence);

    const framed = new Uint8Array(LatestHeaderBytes + data.byteLength);
    const header = new DataView(framed.buffer);
    header.setUint32(0, keyHash, true);
    header.setUint32(4, sequence, true);
    framed.set(new Uint8Array(data), LatestHeaderBytes);

    const targets = recipient ? [recipient] : [...this.LocalGamers, ...this.RemoteGamers];
    for (const target of targets) {
      if (target instanceof LocalNetworkGamer)
        target.DeliverLatestPacket(from, keyHash, data.slice(0));
      else
        this.peers.get(target.Id)?.SendLatest(keyHash, framed.buffer);
    }
  }

  /** A SendLatest packet arrived: drop it if it's older than one already delivered. */
  private receiveLatestPacket(sender: NetworkGamer, framed: ArrayBuffer) {
    if (framed.byteLength < LatestHeaderBytes)
      return;
    const header = new DataView(framed);
    const keyHash = header.getUint32(0, true);
    const sequence = header.getUint32(4, true);
    const slot = `${sender.Id}:${keyHash}`;
    const newest = this.latestReceived.get(slot);
    // Sequence numbers wrap at 2^32; compare as a signed difference.
    if (newest !== undefined && ((sequence - newest) | 0) <= 0)
      return;
    this.latestReceived.set(slot, sequence);
    const payload = framed.slice(LatestHeaderBytes);
    for (const gamer of this.LocalGamers) {
      gamer.DeliverLatestPacket(sender, keyHash, payload);
      this.raisePacketReceived(gamer);
    }
  }

  private raisePacketReceived(gamer: LocalNetworkGamer) {
    if (this.disposed || !this.PacketReceived)
      return;
    try {
      this.PacketReceived({ Gamer: gamer });
    } catch (error) {
      // A failing handler mustn't stop other packets being delivered.
      console.error('NetworkSession: PacketReceived handler failed', error);
    }
  }

  private announceToSameBrowserTabs() {
    postToSameBrowserTabs({ t: 'announce', s: this.Id, host: this.LocalGamers[0].Gamertag, count: this.AllGamers.length, max: this.MaxGamers, app: this.options.App });
  }

  private async handleSameBrowserMessage(message: LocalMessage) {
    if (!this.IsHost || this.disposed)
      return;
    try {
      if (message.t === 'join' && message.s === this.Id)
        postToSameBrowserTabs({ t: 'invite', to: message.from, code: await this.CreateInvite(false) });
      else if (message.t === 'reply' && message.s === this.Id)
        await this.AcceptReply(message.code);
    } catch (error) {
      console.warn('NetworkSession: same-browser join failed', error);
    }
  }

  private queueEvent(raise: () => void) {
    this.events.push(raise);
  }

  /** Adds a gamer, keeping AllGamers in join order. */
  private addGamerInJoinOrder(gamer: NetworkGamer) {
    const at = this.AllGamers.findIndex((g) => g.JoinOrder > gamer.JoinOrder);
    this.AllGamers.splice(at < 0 ? this.AllGamers.length : at, 0, gamer);
    this.queueEvent(() => this.GamerJoined?.({ Gamer: gamer }));
  }

  private endSession(reason: NetworkSessionEndReason) {
    if (this.ended)
      return;
    this.ended = true;
    this.queueEvent(() => this.SessionEnded?.({ EndReason: reason }));
  }

  /** A new connection to a known gamer, tracked by their id. */
  private createPeerFor(remoteId: string) {
    const peer = this.attachPeerHandlers(new Peer());
    peer.RemoteId = remoteId;
    this.peers.set(remoteId, peer);
    return peer;
  }

  private attachPeerHandlers(peer: Peer) {
    peer.OnOpen = () => { void this.sendHello(peer).catch((e) => console.warn('NetworkSession: hello', e)); };
    peer.OnControl = (message) => {
      const previous = this.controlQueues.get(peer) ?? Promise.resolve();
      this.controlQueues.set(peer, previous.then(() => this.handleControlMessage(peer, message))
        .catch((e) => console.warn('NetworkSession: control message', e)));
    };
    peer.OnData = (data) => {
      const sender = this.verified.has(peer) ? this.AllGamers.find((g) => g.Id === peer.RemoteId) : undefined;
      if (!sender) {
        // Data can overtake the 'hello' that introduces its sender (they go
        // on different channels): keep it until the sender is known.
        const early = this.earlyData.get(peer) ?? [];
        if (early.length < MaxEarlyPackets)
          early.push(data);
        this.earlyData.set(peer, early);
        return;
      }
      this.deliverData(sender, data);
    };
    peer.OnLatestData = (data) => {
      const sender = this.verified.has(peer) ? this.AllGamers.find((g) => g.Id === peer.RemoteId) : undefined;
      if (sender)
        this.receiveLatestPacket(sender, data);
    };
    peer.OnClose = () => this.handlePeerClosed(peer);
    return peer;
  }

  private deliverData(sender: NetworkGamer, data: ArrayBuffer) {
    for (const gamer of this.LocalGamers) {
      gamer.DeliverPacket(sender, data);
      this.raisePacketReceived(gamer);
    }
  }

  /**
   * Introduces this player on a newly opened connection. With identities,
   * the hello is signed together with both ends' DTLS fingerprints, so it
   * only verifies on this exact connection: whoever passed the connection
   * details along (the host, or the relays) can't sit in the middle.
   */
  private async sendHello(peer: Peer) {
    const me = this.LocalGamers[0];
    const { local, remote } = peer.Fingerprints;
    const sig = this.identity ? await this.identity.Sign(['hello', this.Id, me.Id, me.Gamertag, local, remote]) : undefined;
    peer.SendControl({ t: 'hello', id: me.Id, tag: me.Gamertag, order: me.JoinOrder, key: this.identity?.PublicKey, sig });
  }

  /** Checks a hello (see sendHello); returns the sender's gamer, or null to drop the connection. */
  private async checkHello(peer: Peer, message: Record<string, unknown>): Promise<NetworkGamer | null> {
    const id = message.id, tag = message.tag, key = message.key;
    if (typeof id !== 'string' || id.length > 64 || typeof tag !== 'string')
      return null;
    // A connection made for someone in particular must be with them.
    if (peer.RemoteId !== null && peer.RemoteId !== id)
      return null;
    if (id === this.LocalGamers[0].Id)
      return null;
    // Without identities, an id already here can't be told from someone
    // claiming it; with them, it's the same player on a new connection.
    if (!this.identity && this.AllGamers.some((g) => g.Id === id))
      return null;
    let publicKey: string | null = null;
    if (this.identity) {
      if (typeof key !== 'string' || await IdForPublicKey(key) !== id)
        return null;
      const { local, remote } = peer.Fingerprints;
      // Their local fingerprint is our remote one.
      if (!await Verify(key, ['hello', this.Id, id, tag, remote, local], message.sig))
        return null;
      publicKey = key;
    }
    const gamer = new NetworkGamer(id, tag.slice(0, 40), id === this.hostId);
    gamer.PublicKey = publicKey;
    const order = Number(message.order);
    gamer.JoinOrder = Number.isInteger(order) ? order : -1;
    return gamer;
  }

  private async handleControlMessage(peer: Peer, message: Record<string, unknown>) {
    if (this.ended)
      return;
    if (message.t === 'hello') {
      if (this.verified.has(peer))
        return;
      const gamer = await this.checkHello(peer, message);
      if (this.ended)
        return;
      if (!gamer) {
        console.warn('NetworkSession: hello failed its checks; closing that connection');
        peer.Close();
        return;
      }
      if (this.IsHost && this.AllGamers.length >= this.MaxGamers) {
        peer.SendControl({ t: 'full' });
        setTimeout(() => peer.Close(), 500);
        return;
      }
      for (const [inviteId, pending] of this.pendingInvites)
        if (pending === peer)
          this.pendingInvites.delete(inviteId);
      // The same player again (verified above), on a new connection: a
      // reconnect, so the old connection goes, as if they'd left.
      const existing = this.peers.get(gamer.Id);
      if (existing && existing !== peer) {
        this.peers.delete(gamer.Id);
        existing.Close();
        const old = this.AllGamers.find((g) => g.Id === gamer.Id);
        if (old) {
          this.AllGamers.splice(this.AllGamers.indexOf(old), 1);
          old.HasLeftSession = true;
          this.queueEvent(() => this.GamerLeft?.({ Gamer: old }));
        }
      }
      peer.RemoteId = gamer.Id;
      peer.Polite = this.LocalGamers[0].Id < gamer.Id;
      this.peers.set(gamer.Id, peer);
      this.verified.add(peer);
      const link = this.links.get(gamer.Id);
      if (link) {
        link.tries = 0;
        link.failed = null;
      }

      // The host admits a newcomer: gives it the next place in the join
      // order and says who else is here. The newcomer then connects to
      // each of them, with the host passing the handshake along.
      if (this.IsHost) {
        gamer.JoinOrder = this.nextJoinOrder++;
        const others = this.RemoteGamers.map((g) => g.Id);
        peer.SendControl({ t: 'welcome', order: gamer.JoinOrder, gamers: others });
      } else {
        // The host's word on join order, where it has one.
        const member = this.Members.find((m) => m.Id === gamer.Id);
        if (member)
          gamer.JoinOrder = member.JoinOrder;
      }
      this.addGamerInJoinOrder(gamer);
      if (this.IsHost)
        this.updateMembers();
      // Anything that arrived before this introduction.
      const early = this.earlyData.get(peer);
      this.earlyData.delete(peer);
      for (const data of early ?? [])
        this.deliverData(gamer, data);
      return;
    }

    // Nothing else counts until the hello has.
    if (!this.verified.has(peer))
      return;
    const fromHost = peer.RemoteId === this.hostId;

    switch (message.t) {
      case 'welcome': {
        const me = this.LocalGamers[0];
        const gamers = message.gamers;
        const order = Number(message.order);
        if (!fromHost || this.IsConnected || !Number.isInteger(order) || !Array.isArray(gamers))
          return;
        me.JoinOrder = order;
        this.addGamerInJoinOrder(me);
        for (const id of gamers.slice(0, 64)) {
          if (typeof id !== 'string' || this.peers.has(id) || id === me.Id)
            continue;
          // All at once: each waits to find its own addresses.
          void this.offerLink(id).catch((e) => console.warn('NetworkSession: member connection', e));
        }
        return;
      }

      case 'members': {
        if (!fromHost || !Array.isArray(message.members))
          return;
        const members: SessionMember[] = [];
        for (const value of message.members.slice(0, 256) as Record<string, unknown>[]) {
          if (typeof value !== 'object' || value === null)
            continue;
          const { id, tag, order, key } = value;
          if (typeof id !== 'string' || typeof tag !== 'string' || !Number.isInteger(order))
            continue;
          if (this.identity && (typeof key !== 'string' || await IdForPublicKey(key) !== id))
            continue;
          members.push({ Id: id, Gamertag: tag.slice(0, 40), JoinOrder: order as number, PublicKey: typeof key === 'string' ? key : null });
        }
        this.setMembers(members);
        this.linkMembers();
        return;
      }

      case 'relay': {
        const to = message.to;
        const kind = message.kind;
        const attempt = message.n;
        const payload = kind === 'candidate' ? message.c : message.sdp;
        if (typeof to !== 'string' || (kind !== 'offer' && kind !== 'answer' && kind !== 'candidate')
          || (attempt !== undefined && (typeof attempt !== 'string' || attempt.length > 32))
          || (kind === 'candidate' ? typeof payload !== 'object' || payload === null : typeof payload !== 'string'))
          return;
        if (this.IsHost) {
          // Pass the handshake between two other players, saying who it's
          // from (it can only be from whoever sent it).
          const target = this.peers.get(to);
          if (target && this.verified.has(target) && to !== peer.RemoteId)
            target.SendControl({ t: 'relay', to, from: peer.RemoteId, kind, n: attempt, ...(kind === 'candidate' ? { c: payload } : { sdp: payload }) });
          return;
        }
        // Handshakes come only through the host.
        const from = message.from;
        if (!fromHost || to !== this.LocalGamers[0].Id || typeof from !== 'string' || from === this.hostId)
          return;
        const existing = this.peers.get(from);
        if (kind === 'offer') {
          // A newcomer connecting, or trying again; never replaces a connection already made.
          if (existing && this.verified.has(existing))
            return;
          const link = this.startLink(from, typeof attempt === 'string' ? attempt : '');
          const answer = await link.AcceptOffer(payload as string);
          if (this.peers.get(from) === link)
            peer.SendControl({ t: 'relay', to: from, kind: 'answer', n: attempt, sdp: answer });
        } else if (existing && !this.verified.has(existing) && (attempt === undefined || this.links.get(from)?.attempt === attempt)) {
          // Only for the attempt under way: an answer or address from an
          // earlier one would spoil it.
          if (kind === 'answer')
            await existing.AcceptAnswer(payload as string);
          else
            existing.AddCandidate(payload as RTCIceCandidateInit);
        }
        return;
      }

      case 'full':
        if (fromHost)
          this.endSession('SessionFull');
        return;

      case 'bye':
        this.saidBye.add(peer);
        peer.Close();
        return;
    }
  }

  /**
   * A fresh connection to another member (neither of us the host) for one
   * attempt, replacing any that hasn't opened. Addresses found after the
   * offer or answer has gone follow it through the host, and the attempt
   * is dropped if it hasn't opened within LinkTimeoutMs.
   */
  private startLink(id: string, attempt: string) {
    const old = this.peers.get(id);
    const link = this.links.get(id) ?? { attempt, tries: 0, retry: 0, failed: null };
    this.links.set(id, link);
    link.attempt = attempt;
    link.tries++;
    clearTimeout(link.retry);
    link.retry = 0;
    const peer = this.createPeerFor(id);
    // After the new one takes its place, so this isn't taken for them leaving.
    old?.Close();
    peer.OnLateCandidate = (c) => this.peers.get(this.hostId)?.SendControl({ t: 'relay', to: id, kind: 'candidate', n: attempt, c });
    const giveUp = () => {
      if (this.verified.has(peer) || this.peers.get(id) !== peer)
        return;
      link.failed = peer.Diagnostics;
      peer.Close();
    };
    peer.OnFailed = giveUp;
    setTimeout(giveUp, LinkTimeoutMs);
    this.queueEvent(() => this.MembersChanged?.());
    return peer;
  }

  /** Offers a connection to another member, through the host. */
  private async offerLink(id: string) {
    const attempt = CreateRandomId();
    const peer = this.startLink(id, attempt);
    const offer = await peer.CreateOffer();
    if (this.peers.get(id) === peer)
      this.peers.get(this.hostId)?.SendControl({ t: 'relay', to: id, kind: 'offer', n: attempt, sdp: offer });
  }

  /**
   * Connects to every member this player has no connection with, now or
   * (after an attempt that didn't open) a little later. Of any two, the
   * one who joined later makes the offer, so they never cross.
   */
  private linkMembers() {
    if (this.IsHost || this.ended || !this.IsConnected)
      return;
    const me = this.LocalGamers[0];
    for (const [id, link] of this.links)
      if (!this.Members.some((m) => m.Id === id)) {
        clearTimeout(link.retry);
        this.links.delete(id);
      }
    for (const member of this.Members) {
      const id = member.Id;
      if (id === me.Id || id === this.hostId || this.peers.has(id) || member.JoinOrder >= me.JoinOrder)
        continue;
      const link = this.links.get(id);
      if (link?.retry)
        continue;
      const offer = () => {
        if (link)
          link.retry = 0;
        if (!this.ended && !this.peers.has(id) && this.Members.some((m) => m.Id === id))
          void this.offerLink(id).catch((e) => console.warn('NetworkSession: member connection', e));
      };
      if (link)
        link.retry = window.setTimeout(offer, LinkRetryMs[Math.max(0, Math.min(link.tries, LinkRetryMs.length) - 1)]);
      else
        offer();
    }
  }

  /**
   * How the direct connection to another member stands: 'connected';
   * 'connecting' while an attempt is under way; 'retrying' after one that
   * didn't open (with how far it got, Peer.Diagnostics), until the next.
   */
  LinkState(id: string): { state: 'connected' | 'connecting' | 'retrying', tries: number, failed: string | null } {
    const peer = this.peers.get(id);
    const link = this.links.get(id);
    return { state: peer && this.verified.has(peer) ? 'connected' : peer || !link?.failed ? 'connecting' : 'retrying', tries: link?.tries ?? 0, failed: link?.failed ?? null };
  }

  /** Host: lists everyone it's connected to, and tells them. */
  private updateMembers() {
    // A host leaving closes its connections one by one: don't tell the rest each time.
    if (!this.IsHost || this.disposed)
      return;
    const members = this.AllGamers.map((g) => ({ Id: g.Id, Gamertag: g.Gamertag, JoinOrder: g.JoinOrder, PublicKey: g.PublicKey }));
    this.setMembers(members);
    const wire = members.map((m) => ({ id: m.Id, tag: m.Gamertag, order: m.JoinOrder, key: m.PublicKey ?? undefined }));
    for (const gamer of this.RemoteGamers)
      this.peers.get(gamer.Id)?.SendControl({ t: 'members', members: wire });
  }

  private setMembers(members: SessionMember[]) {
    this.Members = members.sort((a, b) => a.JoinOrder - b.JoinOrder);
    this.queueEvent(() => this.MembersChanged?.());
  }

  /**
   * The host left a session that carries on without it: the member who
   * joined first after it takes over. Returns whether this player is
   * still in the session.
   */
  private replaceHost(oldHost: string): boolean {
    const me = this.LocalGamers[0];
    const next = this.Members.filter((m) => m.Id !== oldHost && m.JoinOrder >= 0)[0];
    if (!next || (next.Id !== me.Id && !this.AllGamers.some((g) => g.Id === next.Id)))
      return false;
    this.hostId = next.Id;
    for (const gamer of this.AllGamers)
      gamer.IsHost = gamer.Id === next.Id;
    if (next.Id === me.Id) {
      this.isHost = true;
      this.nextJoinOrder = Math.max(0, ...this.AllGamers.map((g) => g.JoinOrder)) + 1;
      this.announceToSameBrowserTabs();
      this.announceTimer = window.setInterval(() => this.announceToSameBrowserTabs(), AnnounceIntervalMs);
      this.updateMembers();
    } else {
      this.setMembers(this.Members.filter((m) => m.Id !== oldHost));
    }
    return true;
  }

  private handlePeerClosed(peer: Peer) {
    this.earlyData.delete(peer);
    for (const [inviteId, pending] of this.pendingInvites)
      if (pending === peer)
        this.pendingInvites.delete(inviteId);

    const id = peer.RemoteId;
    if (!id || this.peers.get(id) !== peer)
      return;
    this.peers.delete(id);

    const gamer = this.AllGamers.find((g) => g.Id === id);
    if (gamer) {
      for (const slot of [...this.latestReceived.keys()])
        if (slot.startsWith(`${gamer.Id}:`))
          this.latestReceived.delete(slot);
      this.AllGamers.splice(this.AllGamers.indexOf(gamer), 1);
      gamer.HasLeftSession = true;
      this.queueEvent(() => this.GamerLeft?.({ Gamer: gamer }));
    }

    if (this.IsHost)
      this.updateMembers();
    else if (id !== this.hostId) {
      // A member connection that closed or never opened: try again.
      this.queueEvent(() => this.MembersChanged?.());
      this.linkMembers();
    }
    if (!this.IsHost && id === this.hostId) {
      // Only a host that said goodbye is replaced: a connection to it that
      // failed doesn't mean it's gone for everyone else.
      if (!gamer || !this.options.KeepGoingWithoutHost || !this.saidBye.has(peer) || !this.IsConnected || !this.replaceHost(id))
        this.endSession(gamer && !(this.options.KeepGoingWithoutHost && !this.saidBye.has(peer)) ? 'HostEndedSession' : 'Disconnected');
    }
  }
}
