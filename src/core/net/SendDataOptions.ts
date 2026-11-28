/**
 * Delivery guarantees for SendData, mapped onto WebRTC data channels.
 * Combine with bitwise or: Reliable | InOrder === ReliableInOrder.
 */
const enum SendDataOptions {
  /** May arrive out of order, or not at all. Cheapest; for frequent state. */
  None = 0,
  /** Always arrives, but possibly out of order. */
  Reliable = 1,
  /** May be dropped, but never arrives after a newer packet. */
  InOrder = 2,
  /** Always arrives, in the order sent. */
  ReliableInOrder = 3,
}

export default SendDataOptions;
