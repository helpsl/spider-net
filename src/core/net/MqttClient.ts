/**
 * Just enough MQTT 3.1.1 over WebSocket to pass messages through a public
 * broker: connect, subscribe and publish at QoS 0 (at most once), with
 * keep-alive pings. No retained messages, no sessions, no dependencies.
 */

const KeepAliveSeconds = 30;
const Utf8 = new TextEncoder();

/** MQTT's variable-length "remaining length". */
function encodeLength(length: number) {
  const bytes: number[] = [];
  do {
    let b = length % 128;
    length = Math.floor(length / 128);
    if (length > 0)
      b |= 0x80;
    bytes.push(b);
  } while (length > 0);
  return bytes;
}

/** A UTF-8 string prefixed with its 2-byte length. */
function encodeString(text: string) {
  const bytes = Utf8.encode(text);
  return [bytes.length >> 8, bytes.length & 0xff, ...bytes];
}

function packet(type: number, body: ArrayLike<number>) {
  const out = new Uint8Array(1 + 5 + body.length);
  const length = encodeLength(body.length);
  out[0] = type;
  out.set(length, 1);
  out.set(body, 1 + length.length);
  return out.subarray(0, 1 + length.length + body.length);
}

export default class MqttClient {
  /** A message arrived on a subscribed topic. */
  OnMessage?: (topic: string, payload: Uint8Array<ArrayBuffer>) => void;
  /** Connected (again): subscriptions have been sent. */
  OnConnect?: () => void;

  private socket: WebSocket | null = null;
  private connected = false;
  private closed = false;
  private received = new Uint8Array(0);
  private nextPacketId = 1;
  private pingTimer = 0;
  private retryTimer = 0;
  private retryDelay = 2000;
  private readonly topics = new Set<string>();

  constructor(private readonly url: string) {
    this.open();
  }

  get IsConnected() { return this.connected; }

  /** Subscribes now and after every reconnect. */
  Subscribe(topic: string) {
    this.topics.add(topic);
    if (this.connected)
      this.sendSubscribe(topic);
  }

  /** Publishes if connected; returns whether it was sent. */
  Publish(topic: string, payload: Uint8Array) {
    if (!this.connected || !this.socket)
      return false;
    this.socket.send(packet(0x30, [...encodeString(topic), ...payload]));
    return true;
  }

  Close() {
    this.closed = true;
    this.connected = false;
    clearInterval(this.pingTimer);
    clearTimeout(this.retryTimer);
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(new Uint8Array([0xe0, 0]));   // DISCONNECT
    this.socket?.close();
  }

  private open() {
    if (this.closed)
      return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url, 'mqtt');
    } catch {
      this.retry();
      return;
    }
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      const clientId = `sn-${Math.random().toString(36).slice(2, 12)}`;
      // Protocol "MQTT" level 4, clean session, keep-alive, client id.
      socket.send(packet(0x10, [...encodeString('MQTT'), 4, 0x02, KeepAliveSeconds >> 8, KeepAliveSeconds & 0xff, ...encodeString(clientId)]));
    };
    socket.onmessage = (e) => this.receive(new Uint8Array(e.data as ArrayBuffer));
    socket.onclose = () => {
      this.connected = false;
      clearInterval(this.pingTimer);
      this.retry();
    };
    socket.onerror = () => socket.close();
  }

  private retry() {
    if (this.closed)
      return;
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.open(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 30000);
  }

  private sendSubscribe(topic: string) {
    const id = this.nextPacketId++ & 0xffff || 1;
    this.socket?.send(packet(0x82, [id >> 8, id & 0xff, ...encodeString(topic), 0]));
  }

  /** Splits the stream into packets: a WebSocket message may hold part of one, or several. */
  private receive(data: Uint8Array) {
    const all = new Uint8Array(this.received.length + data.length);
    all.set(this.received);
    all.set(data, this.received.length);
    let offset = 0;
    for (;;) {
      if (all.length - offset < 2)
        break;
      let length = 0, multiplier = 1, i = offset + 1, complete = false;
      for (; i < all.length && i < offset + 5; i++) {
        length += (all[i] & 0x7f) * multiplier;
        multiplier *= 128;
        if (!(all[i] & 0x80)) { complete = true; i++; break; }
      }
      if (!complete || all.length < i + length)
        break;
      this.handle(all[offset], all.subarray(i, i + length));
      offset = i + length;
    }
    this.received = all.slice(offset);
  }

  private handle(header: number, body: Uint8Array) {
    switch (header >> 4) {
      case 2:   // CONNACK
        if (body[1] !== 0) {
          this.socket?.close();
          return;
        }
        this.connected = true;
        this.retryDelay = 2000;
        for (const topic of this.topics)
          this.sendSubscribe(topic);
        clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.socket?.send(new Uint8Array([0xc0, 0])), KeepAliveSeconds * 1000 * 0.8);
        this.OnConnect?.();
        break;
      case 3: { // PUBLISH
        const topicLength = (body[0] << 8) | body[1];
        const topic = new TextDecoder().decode(body.subarray(2, 2 + topicLength));
        // QoS above 0 carries a packet id; we only subscribe at 0, but skip it if present.
        const start = 2 + topicLength + (((header >> 1) & 3) ? 2 : 0);
        this.OnMessage?.(topic, body.slice(start));
        break;
      }
      // SUBACK, PINGRESP and the rest need no action.
    }
  }
}
