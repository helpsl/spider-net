// Minimal typings for the Node built-ins used by the *.test.ts files, so tests
// type-check without adding @types/node.
declare module 'node:test' {
  export function describe(name: string, fn: () => void): void
  export function it(name: string, fn: () => void | Promise<void>): void
}
declare module 'node:assert/strict' {
  const assert: {
    equal(actual: unknown, expected: unknown, message?: string): void
    deepEqual(actual: unknown, expected: unknown, message?: string): void
    ok(value: unknown, message?: string): asserts value
    throws(fn: () => unknown, expected?: RegExp, message?: string): void
  }
  export default assert
}
declare module 'node:util' {
  export function isDeepStrictEqual(a: unknown, b: unknown): boolean
}
