import react from '@vitejs/plugin-react'
import ssr from 'vite-plugin-ssr/plugin'
import checker from 'vite-plugin-checker'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin, UserConfigFn } from 'vite'

/**
 * Writes licenses.txt next to the built site, holding the licence of every
 * npm package whose code ends up in the browser bundles (e.g. gl-matrix,
 * which is MIT and requires its notice to travel with every copy), followed
 * by the files in LICENSES/.
 */
function thirdPartyLicenses(): Plugin {
  let isServerBuild = false;
  return {
    name: 'third-party-licenses',
    apply: 'build',
    configResolved(config) {
      isServerBuild = !!config.build.ssr;
    },
    generateBundle(_options, bundle) {
      if (isServerBuild)
        return;
      const packages = new Map<string, string>();
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk')
          continue;
        for (const id of Object.keys(output.modules)) {
          const match = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id);
          if (match)
            packages.set(match[1], match[1]);
        }
      }
      const sections = [...packages.keys()].sort().map((dir) => {
        const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string, version: string, license?: string };
        const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
        const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `License: ${pkg.license ?? 'unknown'}`;
        return `${pkg.name}@${pkg.version}\n${'-'.repeat(40)}\n${text}\n`;
      });
      // Licences for third-party code and assets kept in this repo (e.g. the
      // Ms-PL XNA sample the tank page is ported from).
      for (const file of readdirSync('LICENSES').sort())
        sections.push(`${'-'.repeat(40)}\n${readFileSync(join('LICENSES', file), 'utf8').trim()}\n`);
      if (!sections.length)
        return;
      this.emitFile({
        type: 'asset',
        fileName: 'licenses.txt',
        source: `Third-party code included in this site's scripts.\n\n${sections.join('\n')}`,
      });
    },
  };
}

const config: UserConfigFn = function () {
  return {
    // Site base path. '/' for a domain root (helpsl.net); the Pages workflow
    // sets BASE_PATH (e.g. '/spider-net/') when served under a sub-path.
    base: process.env.BASE_PATH || '/',
    plugins: [
      react(),
      checker({
        // e.g. use TypeScript check
        typescript: true,
        eslint: {
          // for example, lint .ts and .tsx
          lintCommand: 'eslint "./src/**/*.{ts,tsx}"',
        },
      }),
      ssr({
        includeAssetsImportedByServer: true,
        prerender: true
      }),
      thirdPartyLicenses(),
    ]
  };
}

export default config
