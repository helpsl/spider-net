import { IdForPublicKey, Verify, type Identity } from '../core/net/Identity';

/**
 * Everything someone says in a room is a post, signed by its author. The
 * author's id is the hash of the key that signs it, so a post can be
 * passed along by anyone (to people its author isn't connected to, or in
 * the history sent to someone joining) and nobody along the way can change
 * it or pass off one of their own as someone else's.
 */

export const MaxTextLength = 4000;
export const MaxNameLength = 40;
/** Largest file that can be shared. */
export const MaxFileBytes = 200 * 1024 * 1024;
/** Most chunks a file is split into: bigger files get bigger chunks. */
export const MaxFileChunks = 2048;
export const MinChunkBytes = 64 * 1024;
/** A peer's whole connection list (see LinksBody). */
const MaxLinks = 64;

export interface FileInfo {
  name: string;
  size: number;
  mime: string;
  chunkSize: number;
  /** SHA-256 of each chunk, base64url, in order: each chunk is checked against its own. */
  hashes: string[];
}

export type PostBody =
  /** A message to everyone. */
  | { type: 'text', name: string, text: string }
  /** A file offered to everyone: they download it if and when they choose. */
  | { type: 'file', name: string, file: FileInfo }
  /** The author's key for sealed boxes (Seal), for private messages to them. */
  | { type: 'box', name: string, box: string }
  /** Who the author is connected to directly, for finding routes. Not shown. */
  | { type: 'links', name: string, peers: string[] }
  /** A private message: only ever inside a sealed box, never sent openly. */
  | { type: 'private', name: string, text: string, to: string };

export interface Post {
  /** The room (session id): a post can't be replayed into another room. */
  room: string;
  /** Author's id (hash of key). */
  from: string;
  /** Author's signing key (SPKI, base64url). */
  key: string;
  /** Author's counter: with `from`, identifies the post. */
  n: number;
  /** When the author sent it (their clock, ms since 1970). */
  ts: number;
  body: PostBody;
  sig: string;
}

export function PostId(post: Pick<Post, 'from' | 'n'>) {
  return `${post.from}:${post.n}`;
}

function signedParts(post: Omit<Post, 'sig'>) {
  return ['post', post.room, post.from, post.n, post.ts, post.body];
}

export async function SignPost(identity: Identity, room: string, n: number, body: PostBody): Promise<Post> {
  const unsigned = { room, from: identity.Id, key: identity.PublicKey, n, ts: Date.now(), body };
  return { ...unsigned, sig: await identity.Sign(signedParts(unsigned)) };
}

const isString = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v);

function checkFile(file: unknown): file is FileInfo {
  const f = file as FileInfo;
  if (typeof f !== 'object' || f === null)
    return false;
  if (!isString(f.name, 255) || !isString(f.mime, 100) || !Number.isInteger(f.size) || f.size < 0 || f.size > MaxFileBytes)
    return false;
  if (!Number.isInteger(f.chunkSize) || f.chunkSize < MinChunkBytes || f.chunkSize > MaxFileBytes)
    return false;
  const chunks = Math.max(1, Math.ceil(f.size / f.chunkSize));
  return Array.isArray(f.hashes) && chunks <= MaxFileChunks && f.hashes.length === chunks
    && f.hashes.every((h) => typeof h === 'string' && /^[A-Za-z0-9_-]{43}$/.test(h));
}

/** Whether a post body is well formed (types and sizes). */
function checkBody(body: unknown): body is PostBody {
  const b = body as PostBody;
  if (typeof b !== 'object' || b === null || !isString(b.name, MaxNameLength))
    return false;
  switch (b.type) {
    case 'text': return isString(b.text, MaxTextLength) && b.text.length > 0;
    case 'private': return isString(b.text, MaxTextLength) && b.text.length > 0 && isId(b.to);
    case 'file': return checkFile(b.file);
    case 'box': return isString(b.box, 200);
    case 'links': return Array.isArray(b.peers) && b.peers.length <= MaxLinks && b.peers.every(isId);
    default: return false;
  }
}

/**
 * Checks a post that arrived: its shape, that its key hashes to its
 * author, and its signature. Returns it typed, or null.
 */
export async function CheckPost(value: unknown, room: string): Promise<Post | null> {
  const p = value as Post;
  if (typeof p !== 'object' || p === null || p.room !== room || !isId(p.from) || !isString(p.key, 200)
    || !Number.isSafeInteger(p.n) || p.n < 1 || !Number.isFinite(p.ts) || !checkBody(p.body))
    return null;
  if (await IdForPublicKey(p.key) !== p.from)
    return null;
  if (!await Verify(p.key, signedParts(p), p.sig))
    return null;
  return { room: p.room, from: p.from, key: p.key, n: p.n, ts: p.ts, body: p.body, sig: p.sig };
}

/** How big each chunk of a file of `size` bytes is. */
export function ChunkSizeFor(size: number) {
  const step = 16 * 1024;
  return Math.max(MinChunkBytes, Math.ceil(size / MaxFileChunks / step) * step);
}
