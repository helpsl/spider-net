import MqttClient from "./MqttClient";

/**
 * Public MQTT brokers that accept anonymous WebSocket connections. Each
 * message goes through all of them, so it arrives as long as one is up.
 */
export const RelayBrokers = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const TopicPrefix = 'helpsl-net/signal/v1/';

/** A private channel on the relays: a random topic, and the key that encrypts its messages. */
export interface RelayChannel {
  /** Random, base64url: the topic name brokers see. */
  topic: string;
  /** Random AES-128 key, base64url. Only ever in invite links (after the #), never sent to a broker. */
  key: string;
}

function randomBase64Url(bytes: number) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64 + '='.repeat((4 - base64.length % 4) % 4)), (c) => c.charCodeAt(0));
}

export function CreateRelayChannel(): RelayChannel {
  return { topic: randomBase64Url(12), key: randomBase64Url(16) };
}

const importKey = (key: string) => crypto.subtle.importKey('raw', fromBase64Url(key), 'AES-GCM', false, ['encrypt', 'decrypt']);

/**
 * Passes short text messages between players through public MQTT brokers,
 * for setting up connections without copying codes back and forth. The
 * messages (connection details, which include IP addresses) are encrypted
 * with AES-GCM under the channel's key, so the brokers see only a random
 * topic and ciphertext.
 */
export default class Relay {
  private readonly clients: MqttClient[];
  private readonly handlers = new Map<string, (text: string) => void>();
  private readonly keys = new Map<string, Promise<CryptoKey>>();

  constructor(brokers: string[] = RelayBrokers) {
    this.clients = brokers.map((url) => {
      const client = new MqttClient(url);
      client.OnMessage = (topic, payload) => { void this.receive(topic, payload); };
      return client;
    });
  }

  /** How many brokers are connected right now. */
  get ConnectedCount() {
    return this.clients.filter((c) => c.IsConnected).length;
  }

  /** Calls `handler` with each message on the channel (possibly once per broker: deduplicate). */
  Listen(channel: RelayChannel, handler: (text: string) => void) {
    const topic = TopicPrefix + channel.topic;
    this.handlers.set(topic, handler);
    this.keys.set(topic, importKey(channel.key));
    for (const client of this.clients)
      client.Subscribe(topic);
  }

  /** Stops passing on messages for the channel. */
  Forget(channel: RelayChannel) {
    this.handlers.delete(TopicPrefix + channel.topic);
  }

  /**
   * Sends `text` on the channel through every broker, now and again each
   * `intervalMs` (and as brokers connect) until `until` resolves or
   * `timeoutMs` passes: messages aren't stored, so the first may go out
   * before a broker connects or the other side is listening.
   */
  async Send(channel: RelayChannel, text: string, until: Promise<unknown>, intervalMs = 3000, timeoutMs = 60000) {
    const topic = TopicPrefix + channel.topic;
    const key = await importKey(channel.key);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
    const payload = new Uint8Array(iv.length + ciphertext.length);
    payload.set(iv);
    payload.set(ciphertext, iv.length);

    const sendAll = () => { for (const client of this.clients) client.Publish(topic, payload); };
    const previous = this.clients.map((c) => c.OnConnect);
    this.clients.forEach((client, i) => { client.OnConnect = () => { previous[i]?.(); client.Publish(topic, payload); }; });
    sendAll();
    const timer = window.setInterval(sendAll, intervalMs);
    const stop = () => {
      clearInterval(timer);
      this.clients.forEach((client, i) => { client.OnConnect = previous[i]; });
    };
    await Promise.race([until, new Promise((resolve) => setTimeout(resolve, timeoutMs))]).catch(() => undefined);
    stop();
  }

  Close() {
    for (const client of this.clients)
      client.Close();
    this.handlers.clear();
  }

  private async receive(topic: string, payload: Uint8Array<ArrayBuffer>) {
    const handler = this.handlers.get(topic);
    const key = this.keys.get(topic);
    if (!handler || !key || payload.length < 13)
      return;
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.subarray(0, 12) }, await key, payload.subarray(12));
      handler(new TextDecoder().decode(plain));
    } catch {
      // Not ours (someone else on the topic) or corrupted: ignore.
    }
  }
}
