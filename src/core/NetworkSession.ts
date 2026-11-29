import type NetworkSessionType from "../types/NetworkSessionType";
import { LocalNetworkGamer, NetworkGamer, type PacketSender } from "./net/NetworkGamer";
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
  | { t: 'announce', s: string, host: string, count: number, max: number }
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
const announced = new Map<string, AvailableNetworkSession & { seen: number }>();
const localListeners = new Set<(message: LocalMessage) => void>();

if (local) {
  local.onmessage = (e: MessageEvent<LocalMessage>) => {
    const message = e.data;
    if (message.t === 'announce') {
      announced.set(message.s, {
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
 * relays connection details between them.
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
  readonly IsHost: boolean;
  readonly MaxGamers: number;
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

  private readonly hostId: string;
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

  private constructor(isHost: boolean, sessionId: string, hostId: string | null, maxGamers: number) {
    this.IsHost = isHost;
    this.Id = sessionId;
    this.MaxGamers = maxGamers;

    const me = new LocalNetworkGamer(CreateRandomId(), localGamertag, isHost, 0, this);
    this.hostId = hostId ?? me.Id;
    this.LocalGamers.push(me);
    // The host is in straight away; a joiner joins once the host admits it.
    if (isHost) {
      me.JoinOrder = 0;
      this.addGamerInJoinOrder(me);
    }
    localListeners.add(this.sameBrowserMessageHandler);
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
  static async Create(_sessionType: NetworkSessionType, _maxLocalGamers: number, maxGamers: number): Promise<NetworkSession> {
    const session = new NetworkSession(true, CreateRandomId(), null, maxGamers);
    session.announceToSameBrowserTabs();
    session.announceTimer = window.setInterval(() => session.announceToSameBrowserTabs(), AnnounceIntervalMs);
    return session;
  }

  /** Sessions hosted in other tabs of this browser. */
  static Find(_sessionType: NetworkSessionType, _maxLocalGamers: number): AvailableNetworkSession[] {
    const now = performance.now();
    const result: AvailableNetworkSession[] = [];
    for (const [id, session] of announced) {
      if (now - session.seen > AnnounceIntervalMs * 3)
        announced.delete(id);
      else if (session.OpenPublicGamerSlots > 0)
        result.push(session);
    }
    return result;
  }

  /**
   * Joins a session from an invite code or link, or one returned by Find.
   * With a code, the session waits for the host to accept ReplyCode.
   */
  static async Join(target: string | AvailableNetworkSession): Promise<NetworkSession> {
    if (typeof target === 'string') {
      const invite = await DecodeSignal(target);
      if (invite?.kind !== 'invite')
        throw new Error("That isn't an invite code. Ask the host for a new invite link.");
      const session = new NetworkSession(false, invite.session, invite.host, Infinity);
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

    const joined = await NetworkSession.Join(code);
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
      return EncodeSignal({ kind: 'invite', session: this.Id, host: this.hostId, hostTag: this.LocalGamers[0].Gamertag, invite: inviteId, sdp });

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
    return EncodeSignal({ kind: 'invite', session: this.Id, host: this.hostId, hostTag: this.LocalGamers[0].Gamertag, invite: inviteId, sdp, relay: channel });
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
    postToSameBrowserTabs({ t: 'announce', s: this.Id, host: this.LocalGamers[0].Gamertag, count: this.AllGamers.length, max: this.MaxGamers });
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
    const me = this.LocalGamers[0];
    peer.OnOpen = () => peer.SendControl({ t: 'hello', id: me.Id, tag: me.Gamertag, host: this.IsHost, order: me.JoinOrder });
    peer.OnControl = (message) => { void this.handleControlMessage(peer, message); };
    peer.OnData = (data) => {
      const sender = this.AllGamers.find((g) => g.Id === peer.RemoteId);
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
      const sender = this.AllGamers.find((g) => g.Id === peer.RemoteId);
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

  private async handleControlMessage(peer: Peer, message: Record<string, unknown>) {
    if (this.ended)
      return;
    switch (message.t) {
      case 'hello': {
        const id = String(message.id);
        if (this.AllGamers.some((g) => g.Id === id))
          return;
        if (this.IsHost && this.AllGamers.length >= this.MaxGamers) {
          peer.SendControl({ t: 'full' });
          setTimeout(() => peer.Close(), 500);
          return;
        }
        for (const [inviteId, pending] of this.pendingInvites)
          if (pending === peer)
            this.pendingInvites.delete(inviteId);
        peer.RemoteId = id;
        this.peers.set(id, peer);
        const gamer = new NetworkGamer(id, String(message.tag), message.host === true);
        gamer.JoinOrder = Number(message.order);

        // The host admits a newcomer: gives it the next place in the join
        // order and says who else is here. The newcomer then connects to
        // each of them, with the host relaying the handshake.
        if (this.IsHost) {
          gamer.JoinOrder = this.nextJoinOrder++;
          const others = this.RemoteGamers.map((g) => g.Id);
          peer.SendControl({ t: 'welcome', order: gamer.JoinOrder, gamers: others });
        }
        this.addGamerInJoinOrder(gamer);
        // Anything that arrived before this introduction.
        const early = this.earlyData.get(peer);
        this.earlyData.delete(peer);
        for (const data of early ?? [])
          this.deliverData(gamer, data);
        return;
      }

      case 'welcome': {
        const me = this.LocalGamers[0];
        if (this.IsConnected)
          return;
        me.JoinOrder = Number(message.order);
        this.addGamerInJoinOrder(me);
        const host = this.peers.get(this.hostId);
        for (const id of message.gamers as string[]) {
          if (this.peers.has(id) || id === this.LocalGamers[0].Id)
            continue;
          const offer = await this.createPeerFor(id).CreateOffer();
          host?.SendControl({ t: 'relay', to: id, from: this.LocalGamers[0].Id, kind: 'offer', sdp: offer });
        }
        return;
      }

      case 'relay': {
        const to = String(message.to);
        const from = String(message.from);
        if (to !== this.LocalGamers[0].Id) {
          // Host: pass the handshake between two other players.
          if (this.IsHost)
            this.peers.get(to)?.SendControl(message);
          return;
        }
        if (message.kind === 'offer') {
          const answer = await this.createPeerFor(from).AcceptOffer(String(message.sdp));
          peer.SendControl({ t: 'relay', to: from, from: to, kind: 'answer', sdp: answer });
        } else if (message.kind === 'answer') {
          await this.peers.get(from)?.AcceptAnswer(String(message.sdp));
        }
        return;
      }

      case 'full':
        this.endSession('SessionFull');
        return;

      case 'bye':
        peer.Close();
        return;
    }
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

    if (!this.IsHost && id === this.hostId)
      this.endSession(gamer ? 'HostEndedSession' : 'Disconnected');
  }
}
