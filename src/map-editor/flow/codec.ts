import type { FlowLevel } from './types'

// A level travels to Roll20 by being pasted into a GM Notes field, which Roll20
// stores as HTML (wrapping it in tags, escaping characters). So the JSON is sent as
// one prefixed run of URL-safe base64, which survives that, and the decoder strips
// markup before looking for it. Self-contained: no atob/btoa/Buffer, because the
// Mod sandbox may not provide them.

export const LEVEL_PREFIX = 'R20FLOW1:'
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

// JSON with every non-ASCII character escaped, so one char == one byte.
const asciiJson = (v: unknown) =>
  JSON.stringify(v).replace(/[\u0080-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))

export function encodeLevel(level: FlowLevel): string {
  const s = asciiJson(level)
  let out = ''
  for (let i = 0; i < s.length; i += 3) {
    const n = (s.charCodeAt(i) << 16) | ((s.charCodeAt(i + 1) || 0) << 8) | (s.charCodeAt(i + 2) || 0)
    const chars = Math.min(4, s.length - i + 1)
    for (let j = 0; j < chars; j++) out += ALPHABET[(n >> (18 - 6 * j)) & 63]
  }
  return LEVEL_PREFIX + out
}

export function decodeLevel(text: string): FlowLevel {
  const clean = text
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|\s/g, '')
  const start = clean.indexOf(LEVEL_PREFIX)
  if (start < 0) throw new Error(`No level data found (expected text starting with ${LEVEL_PREFIX})`)
  const body = /^[A-Za-z0-9_-]*/.exec(clean.slice(start + LEVEL_PREFIX.length))![0]
  let s = ''
  for (let i = 0; i < body.length; i += 4) {
    let n = 0, count = 0
    for (let j = 0; j < 4; j++) {
      const c = body[i + j]
      if (c !== undefined) { n |= ALPHABET.indexOf(c) << (18 - 6 * j); count++ }
    }
    for (let j = 0; j < count - 1; j++) s += String.fromCharCode((n >> (16 - 8 * j)) & 255)
  }
  const level = JSON.parse(s) as FlowLevel
  if (level.format !== 'r20-flow') throw new Error('Not an r20 flow level')
  if (level.version !== 1) throw new Error(`Unsupported level version ${level.version}; update the Mod script`)
  return level
}
