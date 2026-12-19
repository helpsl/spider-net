/**
 * Runs the map editor's tests (src/map-editor/**\/*.test.ts) with Node's own
 * test runner (node:test): esbuild bundles each for Node, as the site's build
 * does the editor for the browser, and each is imported, which runs it. A
 * failing test fails the process.
 *
 *   node scripts/test-map-editor.ts
 */
import * as esbuild from 'esbuild';
import { readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const sources = join(root, 'src', 'map-editor');
const outDir = join(root, 'node_modules', '.cache', 'map-editor-tests');

const tests = readdirSync(sources, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.test.ts'))
  .map((entry) => join(entry.parentPath, entry.name));

rmSync(outDir, { recursive: true, force: true });
const result = await esbuild.build({
  absWorkingDir: root,
  entryPoints: tests,
  outbase: sources,
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  packages: 'bundle',
  external: ['node:*'],
  logLevel: 'warning',
  metafile: true,
});
for (const output of Object.keys(result.metafile.outputs).filter((file) => file.endsWith('.mjs')))
  await import(pathToFileURL(join(root, output)).href);
