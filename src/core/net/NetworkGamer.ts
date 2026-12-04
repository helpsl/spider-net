import type PacketReader from "../PacketReader";
import type PacketWriter from "../PacketWriter";
import SendDataOptions from "./SendDataOptions";

/** A player in a network session, on this machine or another. */
export class NetworkGamer {
  readonly Id: string;
  readonly Gamertag: string;
  /** Changes only if the host leaves a session that carries on without it (NetworkSessionOptions.KeepGoingWithoutHost). */
  IsHost: boolean;
  /** Public signing key (Identity), when the page has WebCrypto: the id is its hash. */
  PublicKey: string | null = null;
  readonly IsLocal: boolean = false;
  /** No voice chat over WebRTC data channels yet, so always false. */
  readonly IsTalking = false;
  /** Set once the gamer has left; the object stays valid for cleanup. */
  HasLeftSession = false;
  /** Free slot for game data, e.g. the gamer's tank. */
  Tag: unknown = null;
  /**
   * Position in the session's join order (the host is 0), assigned by the
   * host. The same on every machine, so AllGamers is ordered consistently.
   */
  JoinOrder = -1;

  constructor(id: string, gamertag: string, isHost: boolean) {
    this.Id = id;
    this.Gamertag = gamertag;
    this.IsHost = isHost;
  }
}

interface ReceivedPacket {
  sender: NetworkGamer;
  data: ArrayBuffer;
  /** Set for SendLatest packets: a newer one from the same sender replaces this. */
  latestKey?: number;
}

/** Sends packets on behalf of a LocalNetworkGamer. */
export interface PacketSender {
  SendPacket(from: LocalNetworkGamer, data: ArrayBuffer, options: SendDataOptions, recipient?: NetworkGamer): void;
  SendLatestPacket(from: LocalNetworkGamer, data: ArrayBuffer, key: string, recipient?: NetworkGamer): void;
}

/** A player on this machine: can send data and has an inbox of received packets. */
export class LocalNetworkGamer extends NetworkGamer {
  override readonly IsLocal = true;
  readonly SignedInGamer: { PlayerIndex: number };
  private readonly inbox: ReceivedPacket[] = [];
  private readonly sender: PacketSender;

  constructor(id: string, gamertag: string, isHost: boolean, playerIndex: number, sender: PacketSender) {
    super(id, gamertag, isHost);
    this.SignedInGamer = { PlayerIndex: playerIndex };
    this.sender = sender;
  }

  /** Whether ReceiveData has a packet to return. */
  get IsDataAvailable() {
    return this.inbox.length > 0;
  }

  /**
   * Sends the writer's packet to everyone in the session (including local
   * gamers), or only to `recipient`, then resets the writer.
   */
  SendData(packet: PacketWriter, options: SendDataOptions = SendDataOptions.None, recipient?: NetworkGamer) {
    this.sender.SendPacket(this, packet.TakePacket(), options, recipient);
  }

  /**
   * Sends the writer's packet as soon as the network can take it, then
   * resets the writer. Packets with the same `key` replace each other while
   * waiting, both before sending and in the receiver's inbox, so a slow
   * connection delivers only the newest one instead of falling behind.
   * Delivery is unreliable and unordered (stale arrivals are dropped).
   * Use it for state that's resent constantly, like positions.
   */
  SendLatest(packet: PacketWriter, key: string, recipient?: NetworkGamer) {
    this.sender.SendLatestPacket(this, packet.TakePacket(), key, recipient);
  }

  /** Loads the oldest received packet into `packet` and returns who sent it. */
  ReceiveData(packet: PacketReader): NetworkGamer {
    const next = this.inbox.shift();
    if (!next)
      throw new Error("ReceiveData: no data available; check IsDataAvailable first");
    packet.LoadPacket(next.data);
    return next.sender;
  }

  /** The oldest received packet as it came, with who sent it, or null if there's none. */
  ReceiveBytes(): { sender: NetworkGamer, data: ArrayBuffer } | null {
    const next = this.inbox.shift();
    return next ? { sender: next.sender, data: next.data } : null;
  }

  /** Called by the session when a packet arrives for this gamer. */
  DeliverPacket(sender: NetworkGamer, data: ArrayBuffer) {
    this.inbox.push({ sender, data });
  }

  /**
   * Called by the session when a SendLatest packet arrives: replaces an
   * unread one from the same sender with the same key, or queues it.
   */
  DeliverLatestPacket(sender: NetworkGamer, key: number, data: ArrayBuffer) {
    const unread = this.inbox.find((p) => p.sender === sender && p.latestKey === key);
    if (unread)
      unread.data = data;
    else
      this.inbox.push({ sender, data, latestKey: key });
  }
}
