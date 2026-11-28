import SendDataOptions from "./SendDataOptions";

/**
 * Public STUN server, used so peers on different networks can discover the
 * addresses to reach each other. It sees each player's IP address.
 */
const iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

/** Longest we wait for ICE candidates before sending connection details anyway. */
const GatherTimeoutMs = 3000;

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

    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'closed')
        this.Close();
    };
  }

  get IsOpen() {
    return this.opened && !this.closed;
  }

  /** Resolves once candidates are gathered (or the timeout passes). */
  private waitForIceGathering() {
    const { pc } = this;
    if (pc.iceGatheringState === 'complete')
      return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(stopWaiting, GatherTimeoutMs);
      function stopWaiting() {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', stopWaitingIfComplete);
        resolve();
      }
      function stopWaitingIfComplete() {
        if (pc.iceGatheringState === 'complete')
          stopWaiting();
      }
      pc.addEventListener('icegatheringstatechange', stopWaitingIfComplete);
    });
  }

  private getLocalSdp() {
    const description = this.pc.localDescription;
    if (!description)
      throw new Error("Peer: no local description after negotiating");
    return description.sdp;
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
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await this.waitForIceGathering();
    return this.getLocalSdp();
  }

  /** Completes a connection we offered. */
  async AcceptAnswer(sdp: string) {
    await this.pc.setRemoteDescription({ type: 'answer', sdp });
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
    this.pc.close();
    this.OnClose?.();
  }
}
