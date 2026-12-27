import { FromBase64Url, ToBase64Url } from '../core/net/Identity';

/**
 * Encryption to one person: anyone can seal bytes to a public ECDH key,
 * and only the holder of its private key can open them. Each seal uses a
 * fresh (ephemeral) key pair, so a sealed box says nothing about who
 * sealed it; anything that should say who sent it goes inside, signed.
 *
 * ECDH P-256, HKDF-SHA-256, AES-256-GCM.
 */

const Ecdh: EcKeyImportParams = { name: 'ECDH', namedCurve: 'P-256' };
const Info = new TextEncoder().encode('helpsl-chat-seal-v1');

/** A sealed box: the ephemeral public key (SPKI), IV and ciphertext, all base64url. */
export interface Sealed {
  e: string;
  iv: string;
  c: string;
}

export function IsSealed(value: unknown): value is Sealed {
  const v = value as Sealed;
  return typeof v === 'object' && v !== null && typeof v.e === 'string' && typeof v.iv === 'string' && typeof v.c === 'string'
    && v.e.length < 200 && v.iv.length < 40;
}

export interface BoxKey {
  /** SPKI, base64url: published (signed) so others can seal to it. */
  readonly PublicKey: string;
  readonly privateKey: CryptoKey;
}

let boxKey: Promise<BoxKey> | null = null;

/** This page's key pair for receiving sealed boxes (the same each call). */
export function GetBoxKey(): Promise<BoxKey> {
  return boxKey ??= (async () => {
    const pair = await crypto.subtle.generateKey(Ecdh, false, ['deriveBits']) as CryptoKeyPair;
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
    return { PublicKey: ToBase64Url(spki), privateKey: pair.privateKey };
  })();
}

async function aesKey(privateKey: CryptoKey, publicKey: CryptoKey, ephemeral: Uint8Array<ArrayBuffer>, recipient: Uint8Array<ArrayBuffer>) {
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const hkdf = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  // Both public keys as salt: the key belongs to this pair of keys only.
  const salt = new Uint8Array(ephemeral.length + recipient.length);
  salt.set(ephemeral);
  salt.set(recipient, ephemeral.length);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: Info }, hkdf, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Seals `plain` to the holder of `recipientKey` (SPKI, base64url). */
export async function Seal(recipientKey: string, plain: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const recipient = FromBase64Url(recipientKey);
  if (!recipient)
    throw new Error('Seal: bad key');
  const theirs = await crypto.subtle.importKey('spki', recipient, Ecdh, false, []);
  const pair = await crypto.subtle.generateKey(Ecdh, false, ['deriveBits']) as CryptoKeyPair;
  const ephemeral = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const key = await aesKey(pair.privateKey, theirs, ephemeral, recipient);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { e: ToBase64Url(ephemeral), iv: ToBase64Url(iv), c: ToBase64Url(c) };
}

/** Opens a box sealed to this page's BoxKey, or returns null if it wasn't (or was tampered with). */
export async function Open(sealed: Sealed): Promise<Uint8Array | null> {
  const ephemeral = FromBase64Url(sealed.e), iv = FromBase64Url(sealed.iv), c = FromBase64Url(sealed.c);
  if (!ephemeral || !iv || !c || iv.length !== 12)
    return null;
  try {
    const mine = await GetBoxKey();
    const theirs = await crypto.subtle.importKey('spki', ephemeral, Ecdh, false, []);
    const key = await aesKey(mine.privateKey, theirs, ephemeral, FromBase64Url(mine.PublicKey)!);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, c));
  } catch {
    return null;
  }
}
