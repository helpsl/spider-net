import NetworkSession, { type NetworkGamer, type LocalNetworkGamer, type NetworkSessionEndReason } from '../core/NetworkSession';
import { GetIdentity, type Identity } from '../core/net/Identity';
import SendDataOptions from '../core/net/SendDataOptions';
import NetworkSessionType from '../types/NetworkSessionType';
import { CheckPost, ChunkSizeFor, MaxFileBytes, PostId, SignPost, type FileInfo, type Post, type PostBody } from './Posts';
import { GetBoxKey, IsSealed, Open, Seal, type Sealed } from './Seal';
import { ToBase64Url } from '../core/net/Identity';

/** Most people in a room. */
export const MaxPeople = 16;
/** Public posts kept (and sent to people joining). */
const MaxKeptPosts = 1000;
/** Posts per second an author can have passed on by this player, on average, with bursts of PostBurst. */
const PostRate = 5, PostBurst = 20;
/** A history message holds posts up to about this many bytes of JSON. */
const HistoryBatchBytes = 120 * 1024;
/** Bytes queued on a connection before file chunks wait. */
const FileBufferLimit = 1024 * 1024;
/** Chunks asked of one source at a time. */
const ChunkWindow = 16;
/** Most hops in a route. */
export const MaxRouteHops = 8;
/** Ids remembered to drop repeats, before the oldest are forgotten. */
const MaxSeen = 50000;

const JsonFrame = 0, ChunkFrame = 1;

/**
 * The number of this page's next post. Posts are known by author and
 * number, and the author (Identity) is the same for every room on the page,
 * so numbers carry on from room to room: rejoining a room doesn't reuse
 * numbers the others have already seen (and would drop as repeats).
 */
let nextPostNumber = Date.now();

export type MediaKind = 'mic' | 'camera' | 'screen';

/** Messages between directly connected players (JSON frames). */
type Wire =
  /** A post, passed on to everyone (gossip). */
  | { k: 'post', p: unknown }
  /** Asks for the posts so far; answered with history messages. */
  | { k: 'history?' }
  | { k: 'history', posts: unknown[] }
  /** A layer of a private message on its route (see SendPrivate). */
  | { k: 'onion', b: Sealed }
  /** Asks for chunks of a file (by its post id). */
  | { k: 'want', file: string, chunks: number[] }
  /** Has the whole of a file, so can be asked for chunks. */
  | { k: 'have', file: string }
  /** Which of the sender's media streams is which. */
  | { k: 'media', streams: Record<string, MediaKind> }
  /** Asks the receiver to pass the sender's media on to everyone else it's connected to (or to stop). */
  | { k: 'relay', on: boolean }
  /** Which of the sender's streams are someone else's media it's passing on, and whose (by their word). */
  | { k: 'relayed', streams: Record<string, { kind: MediaKind, origin: string }> };

/** Most people one player passes media on for. */
const MaxRelayedOrigins = 4;

/** One person's media, as they arrive. */
export interface RemoteMedia {
  gamer: NetworkGamer;
  stream: MediaStream;
  kind: MediaKind | 'unknown';
  /**
   * Set when `gamer` is passing on someone else's media (relay mode): whose
   * it says it is. It can't be proven: the forwarder decodes and re-sends it.
   */
  origin?: string;
}

export interface Download {
  received: number;
  total: number;
  /** Once complete: a blob: URL for the file. */
  url: string | null;
  failed: string | null;
}

interface FileState {
  post: Post & { body: { type: 'file' } };
  /** The file itself, when this player shared it or has downloaded all of it. */
  blob: Blob | null;
  url: string | null;
  /** Downloading: chunks received so far, and which are asked for, from whom. */
  chunks: (Uint8Array | undefined)[] | null;
  received: number;
  asked: Map<number, string>;
  /** Directly connected players who have the whole file. */
  sources: Set<string>;
}

/** What the page shows: raised as things happen. */
export interface ChatEvents {
  /** A public post (text or file) to show; `history` when it came from before this player joined. */
  Post?: (post: Post, history: boolean) => void;
  /** A private message to this player, and whether it came along a route through others. */
  Private?: (post: Post) => void;
  /** Something to tell the player (people coming and going, problems). */
  Notice?: (text: string) => void;
  /** Members or connections changed. */
  Members?: () => void;
  /** A file's download progressed, finished or failed. */
  File?: (postId: string, download: Download) => void;
  /** Someone's media started (or their stream got a new track). */
  MediaAdded?: (media: RemoteMedia) => void;
  /** Someone's media stream ended. */
  MediaRemoved?: (gamer: NetworkGamer, streamId: string) => void;
  /** This player is out of the room. */
  Ended?: (reason: NetworkSessionEndReason) => void;
}

export function InviteLink(code: string) {
  return `${location.origin}${location.pathname}#join=${code}`;
}

/**
 * The type a downloaded file's blob gets. Blob URLs belong to this page,
 * so a shared HTML or SVG file opened from one could run script here: only
 * plain image types keep theirs (to show inline); anything else is just bytes.
 */
export function SafeMime(mime: string) {
  return /^image\/(png|jpeg|gif|webp|avif)$/.test(mime) ? mime : 'application/octet-stream';
}

async function sha256(bytes: BufferSource) {
  return ToBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
}

/**
 * A chat room on a NetworkSession: posts (signed, passed on to everyone,
 * so people who can't connect directly still get them), private messages
 * along routes through others (sealed layer by layer, so each hop only
 * learns the next), files (downloaded on request, chunk by chunk, each
 * chunk checked against the author's signed list of hashes) and media
 * (straight to each person connected directly).
 */
export default class ChatRoom {
  readonly Session: NetworkSession;
  readonly Events: ChatEvents = {};
  private readonly identity: Identity;
  private readonly me: LocalNetworkGamer;
  /** Public posts in arrival order, by id. */
  private readonly posts = new Map<string, Post>();
  /** Post ids seen (kept and not), to drop repeats. */
  private readonly seen = new Set<string>();
  /** Newest box key and connection list, per author. */
  private readonly boxes = new Map<string, string>();
  private readonly links = new Map<string, { n: number, peers: string[] }>();
  /** Latest name each author signed. */
  private readonly names = new Map<string, string>();
  /** Rate limit per author: tokens and when last topped up. */
  private readonly buckets = new Map<string, { tokens: number, at: number }>();
  private readonly files = new Map<string, FileState>();
  private readonly media = new Map<MediaKind, { stream: MediaStream, senders: Map<string, RTCRtpSender[]> }>();
  /** Remote streams' kinds, per gamer id and stream id. */
  private readonly remoteKinds = new Map<string, Record<string, MediaKind>>();
  private readonly remoteStreams = new Map<string, Map<string, MediaStream>>();
  /** Relay mode: the person this player's media goes through, instead of to everyone. */
  private relayVia: string | null = null;
  /** Passing on others' media: whose, and the senders for it, by "gamer id/track id". */
  private readonly forwards = new Map<string, Map<string, RTCRtpSender>>();
  /** Others' media streams passed on to this player, by forwarder id then stream id. */
  private readonly relayedKinds = new Map<string, Record<string, { kind: MediaKind, origin: string }>>();
  /** Posts from authors the host hasn't listed yet (the list can arrive just after them), tried again when it does. */
  private pendingPosts: { sender: NetworkGamer, p: unknown }[] = [];
  /** Who this player asked for the posts so far: history is only taken from them. */
  private historyFrom: string | null = null;
  private linksTimer = 0;
  private readonly pump: number;
  private closed = false;

  private constructor(session: NetworkSession, identity: Identity) {
    this.Session = session;
    this.identity = identity;
    this.me = session.LocalGamers[0];
    session.PacketReceived = () => this.drain();
    session.GamerJoined = ({ Gamer }) => this.gamerJoined(Gamer);
    session.GamerLeft = ({ Gamer }) => this.gamerLeft(Gamer);
    session.MembersChanged = () => {
      for (const { sender, p } of this.pendingPosts.splice(0))
        void this.receive(sender, { k: 'post', p });
      this.Events.Members?.();
    };
    session.SessionEnded = ({ EndReason }) => this.end(EndReason);
    // Session events wait for Update, as in a game loop.
    this.pump = window.setInterval(() => session.Update(), 100);
  }

  private static async options() {
    const identity = await GetIdentity();
    if (!identity)
      throw new Error("Chat needs a secure connection (https) for encryption. Open the page over https and try again.");
    await GetBoxKey();
    return { identity, options: { App: 'chat', KeepGoingWithoutHost: true, RequireIdentity: true } };
  }

  static async Create(name: string): Promise<ChatRoom> {
    NetworkSession.LocalGamertag = name;
    const { identity, options } = await ChatRoom.options();
    const room = new ChatRoom(await NetworkSession.Create(NetworkSessionType.SystemLink, 1, MaxPeople, options), identity);
    await room.introduce();
    return room;
  }

  static async Join(code: string, name: string): Promise<ChatRoom> {
    NetworkSession.LocalGamertag = name;
    const { identity, options } = await ChatRoom.options();
    const room = new ChatRoom(await NetworkSession.Join(code, options), identity);
    await room.introduce();
    return room;
  }

  get MyId() {
    return this.me.Id;
  }

  get MyName() {
    return this.me.Gamertag;
  }

  /** The name someone last signed, else the one the host lists. */
  NameOf(id: string) {
    return this.names.get(id) ?? this.Session.Members.find((m) => m.Id === id)?.Gamertag
      ?? this.Session.AllGamers.find((g) => g.Id === id)?.Gamertag ?? 'Someone';
  }

  /** Whether this player is connected to `id` directly. */
  IsDirect(id: string) {
    return this.Session.AllGamers.some((g) => g.Id === id && !g.IsLocal);
  }

  /** Whether a private message can be sealed to `id` (their box key has arrived). */
  CanSealTo(id: string) {
    return this.boxes.has(id);
  }

  // -------------------------------------------------------------------------
  // Sending

  private async post(body: PostBody) {
    // Held to the same limit everyone else holds this player's posts to.
    if ((body.type === 'text' || body.type === 'file') && !this.allow(this.MyId))
      throw new Error("You're sending too fast; wait a moment.");
    const post = await SignPost(this.identity, this.Session.Id, nextPostNumber++, body);
    this.accept(post, null, false);
    return post;
  }

  /** Signs this player's box key and connection list, for others to route private messages. */
  private async introduce() {
    await this.post({ type: 'box', name: this.MyName, box: (await GetBoxKey()).PublicKey });
    await this.publishLinks();
  }

  private publishLinks() {
    const peers = this.Session.AllGamers.filter((g) => !g.IsLocal).map((g) => g.Id);
    return this.post({ type: 'links', name: this.MyName, peers });
  }

  /** Connections changed: says so, once things settle. */
  private linksChanged() {
    clearTimeout(this.linksTimer);
    this.linksTimer = window.setTimeout(() => { if (!this.closed) void this.publishLinks(); }, 1000);
  }

  async SendText(text: string) {
    const trimmed = text.trim();
    if (trimmed)
      await this.post({ type: 'text', name: this.MyName, text: trimmed });
  }

  /**
   * Offers a file to everyone: its name, size and each chunk's hash go out
   * signed; the file itself only to those who download it.
   */
  async ShareFile(file: File) {
    if (!this.allow(this.MyId))
      throw new Error("You're sending too fast; wait a moment.");
    if (file.size > MaxFileBytes)
      throw new Error(`That file is too big to share (the most is ${MaxFileBytes / 1024 / 1024} MB).`);
    const chunkSize = ChunkSizeFor(file.size);
    const hashes: string[] = [];
    for (let offset = 0; offset < file.size || hashes.length === 0; offset += chunkSize)
      hashes.push(await sha256(await file.slice(offset, offset + chunkSize).arrayBuffer()));
    const info: FileInfo = { name: file.name.slice(0, 255) || 'file', size: file.size, mime: (file.type || 'application/octet-stream').slice(0, 100), chunkSize, hashes };
    const post = await SignPost(this.identity, this.Session.Id, nextPostNumber++, { type: 'file', name: this.MyName, file: info });
    // Known as a source before anyone hears of it.
    const blob = file.slice(0, file.size, SafeMime(info.mime));
    this.files.set(PostId(post), { post: post as FileState['post'], blob, url: URL.createObjectURL(blob), chunks: null, received: info.hashes.length, asked: new Map(), sources: new Set() });
    this.accept(post, null, false);
  }

  /** The route a private message to `id` would take automatically (ids, ending with theirs), or null if there's none. */
  FindRoute(id: string): string[] | null {
    if (this.IsDirect(id))
      return [id];
    // Breadth-first over connections both ends report.
    const linked = (a: string, b: string) => (a === this.MyId ? this.IsDirect(b) : this.links.get(a)?.peers.includes(b))
      && (b === this.MyId ? this.IsDirect(a) : this.links.get(b)?.peers.includes(a));
    const previous = new Map<string, string>([[this.MyId, '']]);
    const queue = [this.MyId];
    while (queue.length) {
      const at = queue.shift() as string;
      const next = at === this.MyId ? this.Session.AllGamers.filter((g) => !g.IsLocal).map((g) => g.Id) : this.links.get(at)?.peers ?? [];
      for (const n of next) {
        if (previous.has(n) || !linked(at, n))
          continue;
        previous.set(n, at);
        if (n === id) {
          const route = [n];
          for (let p = at; p !== this.MyId; p = previous.get(p) as string)
            route.unshift(p);
          return route.length <= MaxRouteHops ? route : null;
        }
        queue.push(n);
      }
    }
    return null;
  }

  /**
   * A private message to the last person on `route`, passed along by the
   * others in order. It's sealed in layers, one for each hop, from the
   * inside out: each hop can open only its own layer, which says only
   * where to pass the rest. The first hop sees it come from this player;
   * later hops see only the hop before them; only the last can read it,
   * and it's signed, so they know who wrote it. Nobody confirms delivery.
   */
  async SendPrivate(text: string, route: string[]) {
    const trimmed = text.trim();
    if (!trimmed || route.length === 0 || route.length > MaxRouteHops)
      throw new Error('That route is empty or too long.');
    if (!this.IsDirect(route[0]))
      throw new Error(`You aren't connected to ${this.NameOf(route[0])} directly, so they can't be the first hop.`);
    if (new Set(route).size !== route.length || route.includes(this.MyId))
      throw new Error('A route can visit each person only once.');
    const missing = route.find((id) => !this.boxes.has(id));
    if (missing)
      throw new Error(`${this.NameOf(missing)}'s encryption key hasn't arrived yet. Try again in a moment.`);
    const to = route[route.length - 1];
    const post = await SignPost(this.identity, this.Session.Id, nextPostNumber++, { type: 'private', name: this.MyName, text: trimmed, to });
    let layer: unknown = { post };
    for (let i = route.length - 1; i >= 0; i--) {
      const plain = new TextEncoder().encode(JSON.stringify({ next: i === route.length - 1 ? null : route[i + 1], inner: layer }));
      layer = await Seal(this.boxes.get(route[i]) as string, plain);
    }
    this.sendTo(route[0], { k: 'onion', b: layer as Sealed });
    return post;
  }

  // -------------------------------------------------------------------------
  // Files

  /** Starts downloading a file someone shared (by its post id). */
  Download(postId: string) {
    const state = this.files.get(postId);
    if (!state || state.blob || state.chunks)
      return;
    state.chunks = new Array(state.post.body.file.hashes.length);
    state.received = 0;
    this.requestChunks(state);
    this.reportFile(state);
  }

  DownloadState(postId: string): Download | null {
    const state = this.files.get(postId);
    return state ? this.describe(state) : null;
  }

  private describe(state: FileState): Download {
    const total = state.post.body.file.hashes.length;
    const waiting = state.chunks && state.received < total && this.sourcesFor(state).length === 0;
    return {
      received: state.received,
      total,
      url: state.url,
      failed: waiting ? `Waiting for ${state.post.body.name} or someone who has the file to be connected to you directly.` : null,
    };
  }

  private reportFile(state: FileState) {
    this.Events.File?.(PostId(state.post), this.describe(state));
  }

  /** Directly connected players who can send chunks of the file. */
  private sourcesFor(state: FileState) {
    const ids = new Set(state.sources);
    ids.add(state.post.from);
    return [...ids].filter((id) => this.IsDirect(id));
  }

  /** Asks sources for chunks not yet received or asked for, a window at a time each. */
  private requestChunks(state: FileState) {
    if (!state.chunks || state.blob)
      return;
    const sources = this.sourcesFor(state);
    // Chunks asked of someone no longer connected go back in the pool.
    for (const [index, from] of state.asked)
      if (!sources.includes(from))
        state.asked.delete(index);
    for (const source of sources) {
      const outstanding = [...state.asked.values()].filter((s) => s === source).length;
      const wanted: number[] = [];
      for (let i = 0; i < state.chunks.length && outstanding + wanted.length < ChunkWindow; i++)
        if (!state.chunks[i] && !state.asked.has(i)) {
          wanted.push(i);
          state.asked.set(i, source);
        }
      if (wanted.length)
        this.sendTo(source, { k: 'want', file: PostId(state.post), chunks: wanted });
    }
  }

  private async receiveChunk(sender: NetworkGamer, fileId: string, index: number, bytes: Uint8Array<ArrayBuffer>) {
    const state = this.files.get(fileId);
    if (!state?.chunks || state.chunks[index] || state.asked.get(index) !== sender.Id)
      return;
    state.asked.delete(index);
    const { hashes, chunkSize, size } = state.post.body.file;
    const expectedLength = index === hashes.length - 1 ? size - chunkSize * index : chunkSize;
    // Checked against this chunk's own hash, from the author's signed list.
    if (bytes.length !== expectedLength || await sha256(bytes) !== hashes[index]) {
      state.sources.delete(sender.Id);
      this.Events.Notice?.(`${this.NameOf(sender.Id)} sent part of "${state.post.body.file.name}" that doesn't match; asking someone else.`);
      this.requestChunks(state);
      return;
    }
    if (!state.chunks || state.chunks[index])
      return;
    state.chunks[index] = bytes;
    state.received++;
    if (state.received === hashes.length) {
      state.blob = new Blob(state.chunks as BlobPart[], { type: SafeMime(state.post.body.file.mime) });
      state.url = URL.createObjectURL(state.blob);
      state.chunks = null;
      for (const gamer of this.directGamers())
        this.sendTo(gamer.Id, { k: 'have', file: fileId });
    } else
      this.requestChunks(state);
    this.reportFile(state);
  }

  private async sendChunks(gamer: NetworkGamer, fileId: string, indices: number[]) {
    const state = this.files.get(fileId);
    const peer = this.Session.PeerFor(gamer);
    if (!state?.blob || !peer)
      return;
    const { chunkSize, hashes } = state.post.body.file;
    const id = new TextEncoder().encode(fileId);
    for (const index of indices.slice(0, ChunkWindow * 2)) {
      if (!Number.isInteger(index) || index < 0 || index >= hashes.length)
        continue;
      // Wait for the connection to drain: an overfull buffer closes it.
      await peer.WhenBuffered(SendDataOptions.Reliable, FileBufferLimit);
      if (!peer.IsOpen)
        return;
      const bytes = new Uint8Array(await state.blob.slice(index * chunkSize, (index + 1) * chunkSize).arrayBuffer());
      const frame = new Uint8Array(1 + 1 + id.length + 4 + bytes.length);
      frame[0] = ChunkFrame;
      frame[1] = id.length;
      frame.set(id, 2);
      new DataView(frame.buffer).setUint32(2 + id.length, index, true);
      frame.set(bytes, 6 + id.length);
      // Unordered, so file chunks don't hold up messages.
      peer.SendData(frame.buffer, SendDataOptions.Reliable);
    }
  }

  // -------------------------------------------------------------------------
  // Media

  /** Sends a stream of this kind to everyone connected directly (replacing one already sent), or stops it with null. */
  SetMedia(kind: MediaKind, stream: MediaStream | null) {
    const old = this.media.get(kind);
    if (old) {
      this.stopSending(old);
      this.media.delete(kind);
    }
    if (stream) {
      this.media.set(kind, { stream, senders: new Map() });
      for (const gamer of this.directGamers())
        this.sendMediaTo(gamer, kind);
    }
    this.announceMedia();
  }

  private stopSending(entry: { senders: Map<string, RTCRtpSender[]> }) {
    for (const [id, senders] of entry.senders) {
      const gamer = this.Session.AllGamers.find((g) => g.Id === id);
      const peer = gamer && this.Session.PeerFor(gamer);
      for (const sender of senders)
        peer?.RemoveTrack(sender);
    }
    entry.senders.clear();
  }

  /** Who this player's media goes through (relay mode), or null for straight to everyone. */
  get RelayVia() {
    return this.relayVia;
  }

  /**
   * Relay mode: sends this player's media only to `id`, who passes it on
   * to everyone else they're connected to (for a connection that can't
   * send to everyone at once). They decode it to pass it on, so they can
   * see and hear it. Null sends it straight to everyone again.
   */
  SetRelay(id: string | null) {
    if (id !== null && (!this.IsDirect(id) || id === this.MyId))
      throw new Error(`You aren't connected to ${this.NameOf(id ?? '')} directly, so they can't pass on your media.`);
    const previous = this.relayVia;
    if (previous === id)
      return;
    this.relayVia = id;
    if (previous)
      this.sendTo(previous, { k: 'relay', on: false });
    if (id)
      this.sendTo(id, { k: 'relay', on: true });
    for (const [kind, entry] of this.media) {
      this.stopSending(entry);
      for (const gamer of this.directGamers())
        this.sendMediaTo(gamer, kind);
    }
    this.announceMedia();
  }

  private sendMediaTo(gamer: NetworkGamer, kind: MediaKind) {
    const entry = this.media.get(kind);
    const peer = this.Session.PeerFor(gamer);
    if (!entry || !peer || (this.relayVia && gamer.Id !== this.relayVia))
      return;
    const senders = entry.stream.getTracks().map((track) => peer.AddTrack(track, entry.stream)).filter((s): s is RTCRtpSender => s !== null);
    entry.senders.set(gamer.Id, senders);
  }

  private announceMedia() {
    const streams: Record<string, MediaKind> = {};
    for (const [kind, entry] of this.media)
      streams[entry.stream.id] = kind;
    for (const gamer of this.directGamers())
      this.sendTo(gamer.Id, { k: 'media', streams });
  }

  private watchTracks(gamer: NetworkGamer) {
    const peer = this.Session.PeerFor(gamer);
    if (!peer)
      return;
    peer.OnTrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      const mine = this.remoteStreams.get(gamer.Id) ?? new Map<string, MediaStream>();
      this.remoteStreams.set(gamer.Id, mine);
      mine.set(stream.id, stream);
      this.Events.MediaAdded?.(this.describeStream(gamer, stream));
      this.refreshForwards(gamer.Id);
      // A track the other side stops sending is removed from its stream.
      const gone = () => {
        if (mine.get(stream.id) === stream && stream.getTracks().every((t) => t.readyState === 'ended')) {
          mine.delete(stream.id);
          this.Events.MediaRemoved?.(gamer, stream.id);
        }
        this.refreshForwards(gamer.Id);
      };
      e.track.addEventListener('ended', gone);
      stream.addEventListener('removetrack', gone);
    };
  }

  private describeStream(gamer: NetworkGamer, stream: MediaStream): RemoteMedia {
    const relayed = this.relayedKinds.get(gamer.Id)?.[stream.id];
    if (relayed)
      return { gamer, stream, kind: relayed.kind, origin: relayed.origin };
    return { gamer, stream, kind: this.remoteKinds.get(gamer.Id)?.[stream.id] ?? 'unknown' };
  }

  /**
   * Passing on `origin`'s media: sends each of their live tracks to
   * everyone else connected directly, and stops sending ones that ended
   * (or everything, once they stop asking).
   */
  private refreshForwards(origin: string) {
    const senders = this.forwards.get(origin);
    if (!senders)
      return;
    const wanted = new Map<string, { gamer: NetworkGamer, track: MediaStreamTrack, stream: MediaStream }>();
    if (this.IsDirect(origin)) {
      const kinds = this.remoteKinds.get(origin) ?? {};
      for (const [id, stream] of this.remoteStreams.get(origin) ?? [])
        if (kinds[id])
          for (const track of stream.getTracks())
            if (track.readyState === 'live')
              for (const gamer of this.directGamers())
                if (gamer.Id !== origin)
                  wanted.set(`${gamer.Id}/${track.id}`, { gamer, track, stream });
    }
    for (const [key, sender] of senders)
      if (!wanted.has(key)) {
        const gamer = this.Session.AllGamers.find((g) => g.Id === key.split('/')[0]);
        if (gamer)
          this.Session.PeerFor(gamer)?.RemoveTrack(sender);
        senders.delete(key);
      }
    for (const [key, { gamer, track, stream }] of wanted)
      if (!senders.has(key)) {
        const sender = this.Session.PeerFor(gamer)?.AddTrack(track, stream);
        if (sender)
          senders.set(key, sender);
      }
    this.announceRelayed();
  }

  /** Tells everyone connected directly which streams this player is passing on, and whose. */
  private announceRelayed() {
    const streams: Record<string, { kind: MediaKind, origin: string }> = {};
    for (const origin of this.forwards.keys())
      for (const [id, kind] of Object.entries(this.remoteKinds.get(origin) ?? {}))
        if (this.remoteStreams.get(origin)?.has(id))
          streams[id] = { kind, origin };
    for (const gamer of this.directGamers())
      if (!this.forwards.has(gamer.Id))
        this.sendTo(gamer.Id, { k: 'relayed', streams });
  }

  // -------------------------------------------------------------------------
  // Receiving

  private directGamers() {
    return this.Session.AllGamers.filter((g) => !g.IsLocal);
  }

  private sendTo(id: string, message: Wire) {
    const gamer = this.Session.AllGamers.find((g) => g.Id === id && !g.IsLocal);
    if (!gamer)
      return;
    const json = new TextEncoder().encode(JSON.stringify(message));
    const frame = new Uint8Array(json.length + 1);
    frame[0] = JsonFrame;
    frame.set(json, 1);
    this.Session.SendPacket(this.me, frame.buffer, SendDataOptions.ReliableInOrder, gamer);
  }

  private drain() {
    for (let packet = this.me.ReceiveBytes(); packet; packet = this.me.ReceiveBytes()) {
      const bytes = new Uint8Array(packet.data);
      const sender = packet.sender;
      if (sender.IsLocal || bytes.length < 2)
        continue;
      if (bytes[0] === ChunkFrame) {
        const idLength = bytes[1];
        if (bytes.length < 6 + idLength)
          continue;
        const fileId = new TextDecoder().decode(bytes.subarray(2, 2 + idLength));
        const index = new DataView(bytes.buffer, bytes.byteOffset).getUint32(2 + idLength, true);
        void this.receiveChunk(sender, fileId, index, bytes.slice(6 + idLength));
        continue;
      }
      let message: Wire;
      try {
        message = JSON.parse(new TextDecoder().decode(bytes.subarray(1))) as Wire;
      } catch {
        continue;
      }
      void this.receive(sender, message).catch((e) => console.warn('Chat: message', e));
    }
  }

  private async receive(sender: NetworkGamer, message: Wire) {
    if (typeof message !== 'object' || message === null || this.closed)
      return;
    switch (message.k) {
      case 'post': {
        const id = this.peekId(message.p);
        if (!id || this.seen.has(id))
          return;
        // Only passed on for people in the room, and not too fast.
        const from = id.split(':')[0];
        if (!this.Session.Members.some((m) => m.Id === from)) {
          if (this.pendingPosts.length < 200)
            this.pendingPosts.push({ sender, p: message.p });
          return;
        }
        const post = await CheckPost(message.p, this.Session.Id);
        // Counted only once it's checked, so nobody can use up someone else's allowance.
        if (post && this.allow(from))
          this.accept(post, sender.Id, false);
        return;
      }

      case 'history?': {
        let batch: Post[] = [], bytes = 0;
        for (const post of this.posts.values()) {
          const size = JSON.stringify(post).length;
          if (batch.length && bytes + size > HistoryBatchBytes) {
            this.sendTo(sender.Id, { k: 'history', posts: batch });
            batch = [];
            bytes = 0;
          }
          batch.push(post);
          bytes += size;
        }
        if (batch.length)
          this.sendTo(sender.Id, { k: 'history', posts: batch });
        return;
      }

      case 'history': {
        if (!Array.isArray(message.posts) || sender.Id !== this.historyFrom)
          return;
        for (const value of message.posts.slice(0, 500)) {
          const id = this.peekId(value);
          if (!id || this.seen.has(id))
            continue;
          // Signed by their authors, so it doesn't matter who passed them on.
          const post = await CheckPost(value, this.Session.Id);
          if (post)
            this.accept(post, sender.Id, true);
        }
        return;
      }

      case 'onion': {
        if (!IsSealed(message.b) || !this.allow(`onion:${sender.Id}`))
          return;
        const plain = await Open(message.b);
        if (!plain)
          return;
        let layer: { next: unknown, inner: unknown };
        try {
          layer = JSON.parse(new TextDecoder().decode(plain)) as typeof layer;
        } catch {
          return;
        }
        if (typeof layer.next === 'string') {
          // A hop: pass the rest on, if that's someone connected directly.
          if (IsSealed(layer.inner) && this.IsDirect(layer.next))
            this.sendTo(layer.next, { k: 'onion', b: layer.inner });
          return;
        }
        const inner = layer.inner as { post?: unknown };
        const post = await CheckPost(inner?.post, this.Session.Id);
        if (post?.body.type !== 'private' || post.body.to !== this.MyId || this.seen.has(PostId(post))
          || !this.Session.Members.some((m) => m.Id === post.from))
          return;
        this.remember(PostId(post));
        this.Events.Private?.(post);
        return;
      }

      case 'want': {
        if (typeof message.file === 'string' && Array.isArray(message.chunks))
          void this.sendChunks(sender, message.file, message.chunks);
        return;
      }

      case 'have': {
        const state = typeof message.file === 'string' ? this.files.get(message.file) : undefined;
        if (state) {
          state.sources.add(sender.Id);
          this.requestChunks(state);
          if (state.chunks)
            this.reportFile(state);
        }
        return;
      }

      case 'media': {
        if (typeof message.streams !== 'object' || message.streams === null)
          return;
        const kinds: Record<string, MediaKind> = {};
        for (const [id, kind] of Object.entries(message.streams).slice(0, 8))
          if (kind === 'mic' || kind === 'camera' || kind === 'screen')
            kinds[id] = kind;
        this.remoteKinds.set(sender.Id, kinds);
        // Streams that arrived before their description.
        for (const [id, stream] of this.remoteStreams.get(sender.Id) ?? [])
          if (kinds[id])
            this.Events.MediaAdded?.(this.describeStream(sender, stream));
        this.refreshForwards(sender.Id);
        return;
      }

      case 'relay': {
        if (message.on === true && !this.forwards.has(sender.Id)) {
          if (this.forwards.size >= MaxRelayedOrigins)
            return;
          this.forwards.set(sender.Id, new Map());
          this.Events.Notice?.(`${this.NameOf(sender.Id)} asked you to pass their voice and video on to the others; you're doing so.`);
          this.refreshForwards(sender.Id);
        } else if (message.on === false && this.forwards.has(sender.Id)) {
          this.stopForwarding(sender.Id);
          this.Events.Notice?.(`You've stopped passing on ${this.NameOf(sender.Id)}'s voice and video.`);
        }
        return;
      }

      case 'relayed': {
        if (typeof message.streams !== 'object' || message.streams === null)
          return;
        const streams: Record<string, { kind: MediaKind, origin: string }> = {};
        for (const [id, value] of Object.entries(message.streams).slice(0, 4 * MaxRelayedOrigins)) {
          const { kind, origin } = (value ?? {}) as { kind?: unknown, origin?: unknown };
          if ((kind === 'mic' || kind === 'camera' || kind === 'screen') && typeof origin === 'string' && this.Session.Members.some((m) => m.Id === origin))
            streams[id] = { kind, origin };
        }
        this.relayedKinds.set(sender.Id, streams);
        for (const [id, stream] of this.remoteStreams.get(sender.Id) ?? [])
          if (streams[id])
            this.Events.MediaAdded?.(this.describeStream(sender, stream));
        return;
      }
    }
  }

  private stopForwarding(origin: string) {
    const senders = this.forwards.get(origin);
    if (!senders)
      return;
    this.forwards.delete(origin);
    for (const [key, sender] of senders) {
      const gamer = this.Session.AllGamers.find((g) => g.Id === key.split('/')[0]);
      if (gamer)
        this.Session.PeerFor(gamer)?.RemoveTrack(sender);
    }
    this.announceRelayed();
  }

  /** A post's id, if it looks like one, before checking its signature. */
  private peekId(value: unknown) {
    const p = value as Post;
    return typeof p === 'object' && p !== null && typeof p.from === 'string' && Number.isSafeInteger(p.n) ? PostId(p) : null;
  }

  private remember(id: string) {
    this.seen.add(id);
    if (this.seen.size > MaxSeen) {
      const [oldest] = this.seen;
      this.seen.delete(oldest);
    }
  }

  /** Token bucket per key: whether one more may go now. */
  private allow(key: string) {
    const now = performance.now();
    const bucket = this.buckets.get(key) ?? { tokens: PostBurst, at: now };
    bucket.tokens = Math.min(PostBurst, bucket.tokens + (now - bucket.at) / 1000 * PostRate);
    bucket.at = now;
    this.buckets.set(key, bucket);
    if (bucket.tokens < 1)
      return false;
    bucket.tokens--;
    return true;
  }

  /** A checked post (or this player's own): keep it, show it, and pass it on to everyone else connected directly. */
  private accept(post: Post, from: string | null, history: boolean) {
    const id = PostId(post);
    if (this.seen.has(id))
      return;
    this.remember(id);
    if (post.body.type === 'private')
      return;
    this.names.set(post.from, post.body.name);
    const body = post.body;
    if (body.type === 'box') {
      this.boxes.set(post.from, body.box);
    } else if (body.type === 'links') {
      const known = this.links.get(post.from);
      if (known && known.n > post.n)
        return;
      this.links.set(post.from, { n: post.n, peers: body.peers });
      // Only the newest list matters, in history too.
      for (const [key, kept] of this.posts)
        if (kept.from === post.from && kept.body.type === 'links')
          this.posts.delete(key);
    } else if (body.type === 'file' && !this.files.has(id)) {
      this.files.set(id, { post: post as FileState['post'], blob: null, url: null, chunks: null, received: 0, asked: new Map(), sources: new Set() });
    }

    this.posts.set(id, post);
    if (this.posts.size > MaxKeptPosts) {
      const [oldest] = this.posts.keys();
      this.posts.delete(oldest);
    }
    if (body.type === 'text' || body.type === 'file')
      this.Events.Post?.(post, history);
    if (body.type === 'links' || body.type === 'box')
      this.Events.Members?.();

    // History is old news to everyone else connected.
    if (history)
      return;
    for (const gamer of this.directGamers())
      if (gamer.Id !== from && gamer.Id !== post.from)
        this.sendTo(gamer.Id, { k: 'post', p: post });
  }

  // -------------------------------------------------------------------------
  // People

  private gamerJoined(gamer: NetworkGamer) {
    if (gamer.IsLocal)
      return;
    this.watchTracks(gamer);
    for (const kind of this.media.keys())
      this.sendMediaTo(gamer, kind);
    if (this.media.size)
      this.announceMedia();
    for (const origin of this.forwards.keys())
      this.refreshForwards(origin);
    // Everything said so far comes from the first person connected.
    if (!this.historyFrom) {
      this.historyFrom = gamer.Id;
      this.sendTo(gamer.Id, { k: 'history?' });
    }
    // Keys and connection lists, which they may have missed (this player's
    // own among them, from before anyone was connected).
    for (const post of this.posts.values())
      if (post.body.type === 'box' || post.body.type === 'links')
        this.sendTo(gamer.Id, { k: 'post', p: post });
    this.Events.Notice?.(`Connected to ${this.NameOf(gamer.Id)}.`);
    this.linksChanged();
    this.Events.Members?.();
  }

  private gamerLeft(gamer: NetworkGamer) {
    this.remoteKinds.delete(gamer.Id);
    this.relayedKinds.delete(gamer.Id);
    this.stopForwarding(gamer.Id);
    for (const senders of this.forwards.values())
      for (const key of [...senders.keys()])
        if (key.startsWith(`${gamer.Id}/`))
          senders.delete(key);
    if (this.relayVia === gamer.Id) {
      this.Events.Notice?.(`${this.NameOf(gamer.Id)} was passing on your voice and video and is no longer connected; sending it to everyone directly again.`);
      this.SetRelay(null);
    }
    for (const id of this.remoteStreams.get(gamer.Id)?.keys() ?? [])
      this.Events.MediaRemoved?.(gamer, id);
    this.remoteStreams.delete(gamer.Id);
    for (const entry of this.media.values())
      entry.senders.delete(gamer.Id);
    for (const state of this.files.values()) {
      state.sources.delete(gamer.Id);
      if (state.chunks) {
        this.requestChunks(state);
        this.reportFile(state);
      }
    }
    const stillHere = this.Session.Members.some((m) => m.Id === gamer.Id);
    this.Events.Notice?.(stillHere ? `Lost the direct connection to ${this.NameOf(gamer.Id)}; messages still reach them through others.` : `${this.NameOf(gamer.Id)} left.`);
    this.linksChanged();
    this.Events.Members?.();
  }

  private end(reason: NetworkSessionEndReason) {
    this.Events.Ended?.(reason);
    this.Leave();
  }

  /** Leaves the room: closes every connection, stops this player's media and frees files. */
  Leave() {
    if (this.closed)
      return;
    this.closed = true;
    clearInterval(this.pump);
    clearTimeout(this.linksTimer);
    for (const entry of this.media.values())
      for (const track of entry.stream.getTracks())
        track.stop();
    this.media.clear();
    for (const state of this.files.values())
      if (state.url)
        URL.revokeObjectURL(state.url);
    this.files.clear();
    this.Session.Dispose();
  }
}
