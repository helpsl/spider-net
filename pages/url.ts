/**
 * Prefix a site-root path with the site's base path, so the site works both
 * at a domain root (helpsl.net/) and under a sub-path
 * (helpsl.github.io/spider-net/). The base comes from BASE_PATH at build
 * time; see scripts/build.ts.
 */
export function withBasePath(path: string): string {
  return SITE_BASE_PATH + path.replace(/^\//, '');
}
