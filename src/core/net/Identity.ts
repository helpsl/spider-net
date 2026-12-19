/**
 * Who a player is, provably: an ECDSA P-256 key pair made fresh for each
 * page load. A player's id is a hash of their public key, so nobody can
 * claim an id without its private key, and anything they sign can be
 * checked by anyone who knows the id.
 *
 * Needs WebCrypto, which browsers only offer on secure pages (https, or
 * localhost). Elsewhere CreateIdentity returns null and sessions fall back
 * to random, unverified ids.
 */

const Signing: EcKeyImportParams = { name: 'ECDSA', namedCurve: 'P-256' };
const SignatureAlgorithm: EcdsaParams = { name: 'ECDSA', hash: 'SHA-256' };
/** Bytes of the public key's SHA-256 kept as the id: 96 bits, 16 base64url characters. */
const IdBytes = 12;

export function ToBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const b of bytes)
    binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decodes base64url, or returns null if it isn't. */
export function FromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text))
    return null;
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  try {
    return Uint8Array.from(atob(base64 + '='.repeat((4 - base64.length % 4) % 4)), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Whether this page can make and check signatures (see the module comment). */
export function HasWebCrypto() {
  return typeof crypto !== 'undefined' && typeof crypto.subtle?.sign === 'function';
}

/** The id belonging to a public key (SPKI, base64url). */
export async function IdForPublicKey(publicKey: string): Promise<string | null> {
  const spki = FromBase64Url(publicKey);
  if (!spki)
    return null;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', spki));
  return ToBase64Url(hash.subarray(0, IdBytes));
}

/**
 * A short code for an id, for two people to compare out loud or side by
 * side: if theirs match, nobody in between is pretending to be either.
 */
export function SafetyCode(id: string) {
  const bytes = FromBase64Url(id) ?? new Uint8Array();
  const digits = [...bytes.subarray(0, 6)].map((b) => String(b % 100).padStart(2, '0')).join('');
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** Bytes to sign for `parts`: their JSON, so fields can't run into each other. */
export function SignedBytes(parts: unknown[]) {
  return new TextEncoder().encode(JSON.stringify(parts));
}

const importedKeys = new Map<string, Promise<CryptoKey | null>>();

function importPublicKey(publicKey: string) {
  let key = importedKeys.get(publicKey);
  if (!key) {
    const spki = FromBase64Url(publicKey);
    key = spki
      ? crypto.subtle.importKey('spki', spki, Signing, false, ['verify']).catch(() => null)
      : Promise.resolve(null);
    if (importedKeys.size > 256)
      importedKeys.clear();
    importedKeys.set(publicKey, key);
  }
  return key;
}

/** Whether `signature` (base64url) is `publicKey`'s signature of `parts`. */
export async function Verify(publicKey: string, parts: unknown[], signature: unknown): Promise<boolean> {
  if (typeof signature !== 'string')
    return false;
  const key = await importPublicKey(publicKey);
  const bytes = FromBase64Url(signature);
  if (!key || !bytes)
    return false;
  try {
    return await crypto.subtle.verify(SignatureAlgorithm, key, bytes, SignedBytes(parts));
  } catch {
    return false;
  }
}

export interface Identity {
  /** Hash of PublicKey (IdForPublicKey). */
  readonly Id: string;
  /** SPKI, base64url. */
  readonly PublicKey: string;
  /** Signs `parts` (see SignedBytes); base64url. */
  Sign(parts: unknown[]): Promise<string>;
}

let identity: Promise<Identity | null> | null = null;

/** This page's identity (the same one each call), or null without WebCrypto. */
export function GetIdentity(): Promise<Identity | null> {
  return identity ??= (async () => {
    if (!HasWebCrypto())
      return null;
    try {
      const pair = await crypto.subtle.generateKey(Signing, false, ['sign', 'verify']) as CryptoKeyPair;
      const PublicKey = ToBase64Url(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
      const Id = await IdForPublicKey(PublicKey);
      if (!Id)
        return null;
      return {
        Id,
        PublicKey,
        async Sign(parts: unknown[]) {
          return ToBase64Url(new Uint8Array(await crypto.subtle.sign(SignatureAlgorithm, pair.privateKey, SignedBytes(parts))));
        },
      };
    } catch (error) {
      console.warn('Identity: WebCrypto failed', error);
      return null;
    }
  })();
}
