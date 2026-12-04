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
      try {
        this.OnControl?.(JSON.parse(e.data as string) as Record<string, unknown>);
      } catch (error) {
        console.warn('Peer: bad control message', error);
      }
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
          this.OnOpen?.();
          // Anything sent with SendLatest before the connection opened.
          this.sendPendingLatest();
        }
      };
      channel.onclose = () => this.Close();
    }

    this.pc.oniceconnectionstatechange = () => {
      console.info(`Peer: ${this.Diagnostics}`);
      // Counted from when checking starts until it opens or closes.
      if (this.pc.iceConnectionState === 'checking' && !this.checksTimer)
        this.checksTimer = setInterval(() => void this.countChecks(), 1000);
    };
    this.pc.addEventListener('icecandidate', (e) => {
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
    let pairs = 0, sent = 0, answered = 0, arrived = 0;
    let succeeded = false;
    (await this.pc.getStats()).forEach((report: RTCStats & Partial<RTCIceCandidatePairStats>) => {
      if (report.type !== 'candidate-pair')
        return;
      pairs++;
      sent += report.requestsSent ?? 0;
      answered += report.responsesReceived ?? 0;
      arrived += report.requestsReceived ?? 0;
      succeeded ||= report.state === 'succeeded';
    });
    if (!this.closed)
      this.checks = `; ${pairs} routes, checks sent ${sent}, answered ${answered}, theirs arrived ${arrived}${succeeded ? ', a route worked' : ''}`;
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
      let timer = setTimeout(stopWaiting, GatherTimeoutMs);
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
    this.pc.close();
    this.OnClose?.();
  }
}
