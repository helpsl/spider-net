import SendDataOptions from "./SendDataOptions";

/**
 * Public STUN servers, which tell each player the public address (and port)
 * their network gives them, so players on different networks can punch
 * through to each other directly. They see each player's IP address.
 */
const iceServers: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/**
 * Longest we wait for ICE candidates before sending connection details
 * anyway. Mobile networks can take seconds to answer STUN; without the
 * public address in the code, nobody outside this network can connect.
 */
const GatherTimeoutMs = 10000;
/** Once a public address is found, how much longer to wait for others (e.g. IPv6 as well as IPv4). */
const GatherGraceMs = 1500;

/**
 * What kind of address a candidate is, for Peer.Diagnostics, without
 * giving away the address: hidden (behind a ".local" name), a home network
 * range, a mobile carrier's shared range, IPv6, or public (from STUN); and
 * TCP where it isn't UDP.
 */
function DescribeCandidate(protocol: string, address: string, type: string) {
  const v6 = address.includes(':');
  let kind: string;
  if (type === 'srflx' || type === 'prflx')
    kind = v6 ? 'public v6' : 'public';
  else if (type !== 'host')
    kind = type;
  else if (address === '' || address === '0.0.0.0' || /^[:0]+$/.test(address))
    kind = 'no address (placeholder)';
  else if (address.endsWith('.local'))
    kind = 'hidden local';
  else if (v6) {
    // The device's own IPv6 address is public unless it's link-local
    // (fe80::) or unique-local (fc00::/7): there's no NAT to look past.
    const start = address.toLowerCase();
    kind = start.startsWith('fe80') ? 'link-local v6' : /^f[cd]/.test(start) ? 'local v6' : 'public v6';
  } else {
    // Private ranges with their network part (not the device's), so two
    // players can see whether they're on the same part of a network: an
    // extender or mesh node can put them on separate ones.
    const [a, b, c] = address.split('.').map(Number);
    kind = a === 192 && b === 168 ? `home 192.168.${c}`
      : a === 10 ? `local 10.${b}.${c}`
        : a === 172 && b >= 16 && b < 32 ? `local 172.${b}.${c}`
          : a === 100 && b >= 64 && b < 128 ? 'mobile carrier 100.x'
            : a === 169 && b === 254 ? 'link-local'
              : `local ${a}.x`;
  }
  return protocol === 'tcp' ? `${kind} (tcp)` : kind;
}

/** Data channel per delivery guarantee; negotiated, so both ends create them by id. */
const channelConfigs: Record<SendDataOptions, RTCDataChannelInit> = {
  [SendDataOptions.None]: { ordered: false, maxRetransmits: 0 },
  [SendDataOptions.Reliable]: { ordered: false },
  [SendDataOptions.InOrder]: { ordered: true, maxRetransmits: 0 },
  [SendDataOptions.ReliableInOrder]: { ordered: true },
};
const ControlChannelId = 4;
/** Control message type Peer keeps for itself: renegotiation for media tracks. */
const NegotiationMessage = 'peer-sdp';
/** Unordered and unreliable: carries SendLatest messages, where only the newest matters. */
const LatestChannelId = 5;
/**
 * SendLatest hands a message to the browser only while at most this many
 * bytes are already queued on the channel. Anything newer waits in
 * pendingLatest, where a newer message with the same key replaces it, so a
 * slow connection drops stale messages instead of falling behind.
 */
const LatestQueueLimit = 8 * 1024;

/**
 * One WebRTC connection to another player: a JSON control channel for
 * session management, plus binary channels for game data.
 */
export default class Peer {
  /** Gamer id of the other end, once known. */
  RemoteId: string | null = null;

  OnOpen?: () => void;
  OnClose?: () => void;
  /**
   * The connection attempt failed before ever opening. The peer stays
   * open: if the other player's side starts checking later (the host
   * pasting a reply code), the browser can still connect.
   */
  OnFailed?: () => void;
  OnControl?: (message: Record<string, unknown>) => void;
  OnData?: (data: ArrayBuffer) => void;
  /** A SendLatest message (still with its key and sequence header). */
  OnLatestData?: (data: ArrayBuffer) => void;

  private readonly pc = new RTCPeerConnection({ iceServers });
  private readonly control: RTCDataChannel;
  private readonly channels = new Map<SendDataOptions, RTCDataChannel>();
  private readonly latest: RTCDataChannel;
  /** Newest not-yet-sent SendLatest message per key, oldest-waiting key first. */
  private readonly pendingLatest = new Map<number, ArrayBuffer>();
  private opened = false;
  private closed = false;
  /** Whether connection details have been handed out (so addresses found later go to OnLateCandidate). */
  private detailsTaken = false;
  /** Candidates from the other side that arrived before its connection details. */
  private readonly earlyCandidates: RTCIceCandidateInit[] = [];
  /** Candidates from the other side already added. */
  private readonly addedCandidates = new Set<string>();
  /** How the connectivity checks are going (see Diagnostics), read from the browser's stats while connecting. */
  private checks = '';
  private checksTimer: ReturnType<typeof setInterval> | undefined;
  /** The ICE state when this side gave up on the connection (Close), for Diagnostics. */
  private gaveUpWhile: RTCIceConnectionState | null = null;
  /** Each route tried (this side's address to theirs) and how its checks went, as last read (see Report). */
  private routes: string[] = [];
  /** Each address this side's browser holds, whether it went to the other side, and the network it's on (see Report). */
  private addresses: string[] = [];
  /** What happened when, in seconds from this connection's start (see Report). */
  private readonly timeline: string[] = [];
  private readonly started = performance.now();
  /** Addresses found after the details went and sent on (OnLateCandidate), as "address port". */
  private readonly lateSent = new Set<string>();
  /** Kinds of address already in the timeline. */
  private readonly noted = new Set<string>();

  /** Adds to the timeline (see Report). */
  private note(what: string) {
    if (this.timeline.length < 60)
      this.timeline.push(`${((performance.now() - this.started) / 1000).toFixed(1)}s ${what}`);
  }

  /**
   * For media sent after connecting: which side gives way when both start
   * renegotiating at once ("perfect negotiation"). Exactly one side of a
   * connection must be polite; NetworkSession picks by comparing ids.
   */
  Polite = false;
  private makingOffer = false;
  /** A track was added or removed before the connection opened: renegotiate once it does. */
  private renegotiateOnOpen = false;
  /** Tracks that arrived before OnTrack was set, handed over when it is. */
  private readonly earlyTracks: RTCTrackEvent[] = [];
  private onTrack?: (e: RTCTrackEvent) => void;

  /**
   * An address found after the connection details were handed out (for
   * sending on, "trickle ICE"): phones often find their local address
   * seconds after their public one, and the details are sealed once the
   * public one is in; without it, players on the same network have to
   * reach each other through the router's public address, which many
   * routers don't allow.
   */
  OnLateCandidate?: (candidate: RTCIceCandidateInit) => void;

  constructor() {
    this.control = this.pc.createDataChannel('control', { negotiated: true, id: ControlChannelId, ordered: true });
    this.control.onmessage = (e) => {
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(e.data as string) as Record<string, unknown>;
      } catch (error) {
        console.warn('Peer: bad control message', error);
        return;
      }
      if (typeof message !== 'object' || message === null || Array.isArray(message))
        return;
      // Renegotiation for media tracks is the connection's own business.
      if (message.t === NegotiationMessage)
        void this.receiveNegotiation(message.d).catch((error) => console.warn('Peer: renegotiation', error));
      else
        this.OnControl?.(message);
    };

    for (const [option, config] of Object.entries(channelConfigs)) {
      const id = Number(option) as SendDataOptions;
      const channel = this.pc.createDataChannel(`data-${id}`, { ...config, negotiated: true, id });
      channel.binaryType = 'arraybuffer';
      channel.onmessage = (e) => this.OnData?.(e.data as ArrayBuffer);
      this.channels.set(id, channel);
    }

    this.latest = this.pc.createDataChannel('latest', { negotiated: true, id: LatestChannelId, ordered: false, maxRetransmits: 0 });
    this.latest.binaryType = 'arraybuffer';
    this.latest.bufferedAmountLowThreshold = LatestQueueLimit;
    this.latest.onmessage = (e) => this.OnLatestData?.(e.data as ArrayBuffer);
    this.latest.onbufferedamountlow = () => this.sendPendingLatest();

    const all = [this.control, this.latest, ...this.channels.values()];
    for (const channel of all) {
      channel.onopen = () => {
        if (!this.opened && all.every((c) => c.readyState === 'open')) {
          this.opened = true;
          this.note('open');
          this.OnOpen?.();
          if (this.renegotiateOnOpen)
            void this.renegotiate().catch((error) => console.warn('Peer: renegotiation', error));
          // Anything sent with SendLatest before the connection opened.
          this.sendPendingLatest();
        }
      };
      channel.onclose = () => this.Close();
    }

    this.pc.onnegotiationneeded = () => {
      // The first negotiation is the offer and answer swapped as codes;
      // only later changes (media tracks) go over the control channel.
      if (this.opened)
        void this.renegotiate().catch((error) => console.warn('Peer: renegotiation', error));
    };
    this.pc.ontrack = (e) => {
      if (this.onTrack)
        this.onTrack(e);
      else if (this.earlyTracks.length < 16)
        this.earlyTracks.push(e);
    };

    this.pc.onicegatheringstatechange = () => this.note(`finding addresses: ${this.pc.iceGatheringState}`);
    this.pc.oniceconnectionstatechange = () => {
      console.info(`Peer: ${this.Diagnostics}`);
      this.note(`checks: ${this.pc.iceConnectionState}`);
      // Counted from when checking starts until it opens or closes.
      if (this.pc.iceConnectionState === 'checking' && !this.checksTimer)
        this.checksTimer = setInterval(() => void this.countChecks(), 1000);
    };
    this.pc.addEventListener('icecandidate', (e) => {
      const kind = e.candidate ? DescribeCandidate(e.candidate.protocol ?? '', e.candidate.address ?? '', e.candidate.type ?? '') : null;
      if (kind && !this.noted.has(`you ${kind}`)) {
        this.noted.add(`you ${kind}`);
        this.note(`found ${kind}${this.detailsTaken ? ' (late, sent on)' : ''}`);
      }
      if (e.candidate && this.detailsTaken && this.OnLateCandidate)
        this.lateSent.add(`${e.candidate.address} ${e.candidate.port}`);
      if (e.candidate && this.detailsTaken)
        this.OnLateCandidate?.(e.candidate.toJSON());
    });
    this.pc.onconnectionstatechange = () => {
      const state = this.pc.connectionState;
      // Before it has ever opened, "failed" isn't final. With codes swapped
      // by hand, the joiner starts checking as soon as it has the invite,
      // but the host can only answer once the reply is pasted, which may
      // be after the browser has given up; the host's checks then revive it.
      if (state === 'failed' && !this.opened)
        this.OnFailed?.();
      else if (state === 'failed' || state === 'closed')
        this.Close();
    };
  }

  get IsOpen() {
    return this.opened && !this.closed;
  }

  /**
   * Whether this side's connection details include a public address from
   * STUN. Without one, only players on the same network can connect.
   */
  get HasPublicAddress() {
    return / typ (srflx|prflx|relay)/.test(this.pc.localDescription?.sdp ?? '');
  }

  /**
   * How far connecting has got, for showing players when it fails: the
   * kinds of address each side offered (local; local hidden behind a
   * random ".local" name, which the other device has to look up on the
   * network; public, from STUN), and the browser's connection state.
   */
  get Diagnostics() {
    const kinds = (sdp: string | undefined) => {
      const found = new Set<string>();
      for (const match of (sdp ?? '').matchAll(/a=candidate:\S+ \d+ (\S+) \d+ (\S+) \d+ typ (\w+)/g))
        found.add(DescribeCandidate(match[1].toLowerCase(), match[2], match[3]));
      return found.size ? [...found].join(' + ') : 'none';
    };
    const state = !this.gaveUpWhile ? this.pc.iceConnectionState
      : this.gaveUpWhile === 'new' ? 'gave up before any checks' : `gave up while ${this.gaveUpWhile}`;
    return `you: ${kinds(this.pc.localDescription?.sdp)}; them: ${this.pc.remoteDescription ? kinds(this.pc.remoteDescription.sdp) : '(not yet)'}; ${state}${this.checks}`;
  }

  /**
   * Reads how the connectivity checks are going (for Diagnostics): each
   * side sends checks to each of the other's addresses, and answers the
   * other's. Checks sent with none answered and none arriving from the
   * other side mean nothing gets through either way (a firewall, or Wi-Fi
   * that keeps its devices apart); theirs arriving but ours unanswered,
   * only one way.
   */
  private async countChecks() {
    if (this.opened || this.closed) {
      clearInterval(this.checksTimer);
      return;
    }
    await this.readStats();
  }

  /** Reads the checks' totals (for Diagnostics) and each route's (for Report) from the browser's stats. */
  private async readStats() {
    const stats = await this.pc.getStats();
    if (this.closed)
      return;
    type Candidate = RTCStats & { address?: string, port?: number, protocol?: string, candidateType?: string, networkType?: string, url?: string };
    const candidates = new Map<string, string>();
    // What this side sent: its connection details and any addresses sent on later.
    const sentSdp = this.pc.localDescription?.sdp ?? '';
    const addresses: string[] = [];
    stats.forEach((report: Candidate) => {
      if (report.type === 'local-candidate') {
        const sent = report.address && report.port && sentSdp.includes(` ${report.address} ${report.port} typ `);
        addresses.push(`${DescribeCandidate(report.protocol ?? '', report.address ?? '', report.candidateType ?? '')}`
          + ` (${report.candidateType ?? '?'}${report.networkType ? `, ${report.networkType}` : ''}${report.url ? `, from ${report.url.replace(/:\d+$/, '')}` : ''}): `
          + (sent ? 'sent' : this.lateSent.has(`${report.address} ${report.port}`) ? 'sent late' : 'NOT sent'));
      }
      if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
        const kind = DescribeCandidate(report.protocol ?? '', report.address ?? '', report.candidateType ?? '');
        // An address the other side's checks came from, not one it offered.
        candidates.set(report.id, report.candidateType === 'prflx' ? `${kind} (seen in checks)` : kind);
      }
    });
    let pairs = 0, sent = 0, answered = 0, arrived = 0;
    let succeeded = false;
    const routes: [number, string][] = [];
    stats.forEach((report: RTCStats & Partial<RTCIceCandidatePairStats>) => {
      if (report.type !== 'candidate-pair')
        return;
      pairs++;
      sent += report.requestsSent ?? 0;
      answered += report.responsesReceived ?? 0;
      arrived += report.requestsReceived ?? 0;
      succeeded ||= report.state === 'succeeded';
      const from = candidates.get(report.localCandidateId ?? '') ?? '?', to = candidates.get(report.remoteCandidateId ?? '') ?? '?';
      routes.push([report.requestsSent ?? 0, `${from} -> ${to}: ${report.state}${report.nominated ? ', in use' : ''}; `
        + `checks sent ${report.requestsSent ?? 0}, answered ${report.responsesReceived ?? 0}; theirs arrived ${report.requestsReceived ?? 0}, answered ${report.responsesSent ?? 0}`]);
    });
    this.checks = `; ${pairs} routes, checks sent ${sent}, answered ${answered}, theirs arrived ${arrived}${succeeded ? ', a route worked' : ''}`;
    this.routes = routes.sort((a, b) => b[0] - a[0]).slice(0, 20).map(([, route]) => route);
    this.addresses = addresses.slice(0, 20);
  }

  /**
   * Everything known about how connecting went, for the player to copy
   * and send to whoever's helping: Diagnostics, each route tried with its
   * checks, and the timeline. Kinds of address only, never the addresses.
   */
  async Report() {
    if (!this.closed)
      await this.readStats().catch(() => undefined);
    return [
      this.Diagnostics,
      `your addresses (${this.addresses.length}):`,
      ...this.addresses.map((address) => `  ${address}`),
      `routes tried (${this.routes.length}):`,
      ...this.routes.map((route) => `  ${route}`),
      `timeline: ${this.timeline.join(', ')}`,
    ].join('\n');
  }

  /**
   * The DTLS certificate fingerprints in this side's and the other side's
   * connection details. Data and media are encrypted to these certificates,
   * so whoever signs them (see NetworkSession's hello) is provably the one
   * at the other end, not someone who swapped the details in between.
   */
  get Fingerprints() {
    const of = (sdp: string | undefined) => [...(sdp ?? '').matchAll(/^a=fingerprint:(\S+ \S+)/gm)].map((m) => m[1].toUpperCase()).sort().join(',');
    return { local: of(this.pc.localDescription?.sdp), remote: of(this.pc.remoteDescription?.sdp) };
  }

  /**
   * Sends a media track to the other side (renegotiating over the control
   * channel), or replaces nothing and returns null if the connection closed.
   */
  AddTrack(track: MediaStreamTrack, ...streams: MediaStream[]): RTCRtpSender | null {
    if (this.closed)
      return null;
    if (!this.opened)
      this.renegotiateOnOpen = true;
    return this.pc.addTrack(track, ...streams);
  }

  RemoveTrack(sender: RTCRtpSender) {
    if (this.closed)
      return;
    if (!this.opened)
      this.renegotiateOnOpen = true;
    try {
      this.pc.removeTrack(sender);
    } catch {
      // Already removed.
    }
  }

  /** Media tracks from the other side; tracks that arrived before it was set are handed over at once. */
  set OnTrack(handler: ((e: RTCTrackEvent) => void) | undefined) {
    this.onTrack = handler;
    if (handler)
      for (const e of this.earlyTracks.splice(0))
        handler(e);
  }
  get OnTrack() {
    return this.onTrack;
  }

  private async renegotiate() {
    if (this.closed || this.control.readyState !== 'open')
      return;
    this.renegotiateOnOpen = false;
    try {
      this.makingOffer = true;
      await this.pc.setLocalDescription();
      this.control.send(JSON.stringify({ t: NegotiationMessage, d: this.pc.localDescription }));
    } finally {
      this.makingOffer = false;
    }
  }

  private async receiveNegotiation(value: unknown) {
    const d = value as RTCSessionDescriptionInit | null;
    if (this.closed || typeof d !== 'object' || d === null || (d.type !== 'offer' && d.type !== 'answer') || typeof d.sdp !== 'string')
      return;
    const collision = d.type === 'offer' && (this.makingOffer || this.pc.signalingState !== 'stable');
    if (collision && !this.Polite)
      return;
    if (d.type === 'answer' && this.pc.signalingState !== 'have-local-offer')
      return;
    await this.pc.setRemoteDescription(d);
    if (d.type === 'offer') {
      await this.pc.setLocalDescription();
      this.control.send(JSON.stringify({ t: NegotiationMessage, d: this.pc.localDescription }));
    }
  }

  /** Bytes queued on a data channel, not yet sent. */
  BufferedAmount(options: SendDataOptions) {
    return this.channels.get(options)?.bufferedAmount ?? 0;
  }

  /**
   * Resolves once at most `limit` bytes are queued on the channel (at once
   * if so already, or if it's closed), for sending a lot without filling
   * the browser's buffer, which closes the channel when it overflows.
   */
  WhenBuffered(options: SendDataOptions, limit: number): Promise<void> {
    const channel = this.channels.get(options);
    if (!channel || channel.readyState !== 'open' || channel.bufferedAmount <= limit)
      return Promise.resolve();
    return new Promise((resolve) => {
      channel.bufferedAmountLowThreshold = limit;
      const done = () => {
        channel.removeEventListener('bufferedamountlow', done);
        channel.removeEventListener('close', done);
        resolve();
      };
      channel.addEventListener('bufferedamountlow', done);
      channel.addEventListener('close', done);
    });
  }

  /** Resolves true once open, or false if it isn't open after `timeoutMs` or closes. */
  WhenOpen(timeoutMs: number): Promise<boolean> {
    if (this.opened || this.closed)
      return Promise.resolve(this.IsOpen);
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(false), timeoutMs);
      const previousOpen = this.OnOpen, previousClose = this.OnClose;
      const finish = (open: boolean) => {
        clearTimeout(timer);
        if (this.OnOpen === onOpen) this.OnOpen = previousOpen;
        if (this.OnClose === onClose) this.OnClose = previousClose;
        resolve(open);
      };
      const onOpen = () => { previousOpen?.(); finish(true); };
      const onClose = () => { previousClose?.(); finish(false); };
      this.OnOpen = onOpen;
      this.OnClose = onClose;
    });
  }

  /**
   * Resolves once candidates are gathered: when the browser says it's done,
   * shortly after the first public address arrives, or at the timeout.
   */
  private waitForIceGathering() {
    const { pc } = this;
    if (pc.iceGatheringState === 'complete')
      return Promise.resolve();
    return new Promise<void>((resolve) => {
      const note = (what: string) => this.note(what);
      let timer = setTimeout(() => { note('gave up waiting for a public address'); stopWaiting(); }, GatherTimeoutMs);
      let graceStarted = false;
      function stopWaiting() {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', stopWaitingIfComplete);
        pc.removeEventListener('icecandidate', onCandidate);
        resolve();
      }
      function stopWaitingIfComplete() {
        if (pc.iceGatheringState === 'complete')
          stopWaiting();
      }
      function onCandidate(e: RTCPeerConnectionIceEvent) {
        if (!e.candidate)
          return stopWaiting();
        if (!graceStarted && e.candidate.type === 'srflx') {
          graceStarted = true;
          clearTimeout(timer);
          timer = setTimeout(stopWaiting, GatherGraceMs);
        }
      }
      pc.addEventListener('icegatheringstatechange', stopWaitingIfComplete);
      pc.addEventListener('icecandidate', onCandidate);
    });
  }

  private getLocalSdp() {
    const description = this.pc.localDescription;
    if (!description)
      throw new Error("Peer: no local description after negotiating");
    this.detailsTaken = true;
    return description.sdp;
  }

  /** An address from the other side, found after its connection details (see OnLateCandidate). */
  AddCandidate(candidate: RTCIceCandidateInit) {
    // The same one arrives once per relay, and repeatedly until connected.
    const key = candidate.candidate ?? '';
    if (this.addedCandidates.has(key))
      return;
    if (!this.pc.remoteDescription) {
      if (!this.earlyCandidates.some((c) => c.candidate === key))
        this.earlyCandidates.push(candidate);
      return;
    }
    this.addedCandidates.add(key);
    const match = /^candidate:\S+ \d+ (\S+) \d+ (\S+) \d+ typ (\w+)/.exec(key);
    const kind = match && DescribeCandidate(match[1].toLowerCase(), match[2], match[3]);
    if (kind && !this.noted.has(`them ${kind}`)) {
      this.noted.add(`them ${kind}`);
      this.note(`their ${kind} arrived late`);
    }
    this.pc.addIceCandidate(candidate).catch((e) => console.warn('Peer: candidate', e));
  }

  /** Applies candidates that came before the other side's details. */
  private addEarlyCandidates() {
    for (const candidate of this.earlyCandidates.splice(0))
      this.AddCandidate(candidate);
  }

  /** Creates an offer, with candidates included, to hand to the other player. */
  async CreateOffer(): Promise<string> {
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.waitForIceGathering();
    return this.getLocalSdp();
  }

  /** Accepts another player's offer and returns the answer to send back. */
  async AcceptOffer(sdp: string): Promise<string> {
    await this.pc.setRemoteDescription({ type: 'offer', sdp });
    this.addEarlyCandidates();
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await this.waitForIceGathering();
    return this.getLocalSdp();
  }

  /** Completes a connection we offered. */
  async AcceptAnswer(sdp: string) {
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
    this.addEarlyCandidates();
  }

  SendControl(message: Record<string, unknown>) {
    if (this.control.readyState === 'open')
      this.control.send(JSON.stringify(message));
  }

  SendData(data: ArrayBuffer, options: SendDataOptions) {
    const channel = this.channels.get(options);
    if (channel?.readyState === 'open')
      channel.send(data);
  }

  /**
   * Sends `data` as soon as the connection can take it. Until then it waits,
   * and a later message with the same key replaces it: on a backed-up
   * connection only the newest message per key is ever sent.
   */
  SendLatest(key: number, data: ArrayBuffer) {
    // Replacing keeps the key's place in the queue, so a key that updates
    // constantly can't push others back indefinitely.
    this.pendingLatest.set(key, data);
    this.sendPendingLatest();
  }

  /** Hands waiting SendLatest messages to the browser while its queue is short. */
  private sendPendingLatest() {
    if (this.latest.readyState !== 'open')
      return;
    for (const [key, data] of this.pendingLatest) {
      if (this.latest.bufferedAmount > LatestQueueLimit)
        break;
      this.pendingLatest.delete(key);
      this.latest.send(data);
    }
  }

  /** How many bytes the browser has queued for SendLatest messages (for diagnostics). */
  get LatestBufferedAmount() {
    return this.latest.bufferedAmount;
  }

  Close() {
    if (this.closed)
      return;
    this.closed = true;
    clearInterval(this.checksTimer);
    if (!this.opened)
      this.gaveUpWhile = this.pc.iceConnectionState;
    this.note('closed');
    this.pc.close();
    this.OnClose?.();
  }
}
