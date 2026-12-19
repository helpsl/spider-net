/**
 * Encodes connection details (SDP offers/answers) as short, copy-pasteable
 * text: JSON, deflated, then base64url.
 */

import type { RelayChannel } from "./Relay";

export interface InviteCode {
  kind: 'invite';
  /** Session id, host gamer id and gamertag. */
  session: string;
  host: string;
  hostTag: string;
  /** Which of the host's pending invites this is. */
  invite: string;
  sdp: string;
  /** Which kind of page the session is on (NetworkSessionOptions.App); absent for games. */
  app?: string;
  /** Where to send the reply automatically, instead of the player copying it back. */
  relay?: RelayChannel;
}

export interface ReplyCode {
  kind: 'reply';
  session: string;
  invite: string;
  sdp: string;
}

export type SignalCode = InviteCode | ReplyCode;

async function transformThroughStream(data: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const writer = stream.writable.getWriter();
  // Bad input fails the read below; don't also leave these promises rejected.
  writer.write(data).catch(() => undefined);
  writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

function encodeBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const b of bytes)
    binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(text: string) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export async function EncodeSignal(code: SignalCode): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(code));
  return encodeBase64Url(await transformThroughStream(json, new CompressionStream('deflate-raw')));
}

/**
 * Decodes a code, or a link containing one (…#join=CODE or …#reply=CODE).
 * Returns null if the text isn't a valid code.
 */
export async function DecodeSignal(text: string): Promise<SignalCode | null> {
  const match = /(?:#(?:join|reply)=)?([A-Za-z0-9_-]{16,})\s*$/.exec(text.trim());
  if (!match)
    return null;
  try {
    const json = new TextDecoder().decode(await transformThroughStream(decodeBase64Url(match[1]), new DecompressionStream('deflate-raw')));
    const value = JSON.parse(json) as SignalCode;
    if ((value.kind === 'invite' || value.kind === 'reply') && typeof value.sdp === 'string')
      return value;
  } catch {
    // Not a code: fall through.
  }
  return null;
}
