/**
 * Prefix a site-root path with Vite's base URL, so the site works both at a
 * domain root (helpsl.net/) and under a sub-path (helpsl.github.io/spider-net/).
 * The base comes from BASE_PATH at build time; see vite.config.ts.
 */
export function withBasePath(path: string): string {
  return import.meta.env.BASE_URL + path.replace(/^\//, '');
}
