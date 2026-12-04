/**
 * Refreshes src/verdant/, this site's copy of Verdant's plant generator
 * (https://github.com/helpsl/Verdant), from a checkout of it.
 *
 * Verdant builds plants in a worker, through a typed message API
 * (api/verdant.d.ts): the page or game sends parameters and gets back a
 * PlantOutput (typed-array meshes and leaf instance sets). Since API 17 the
 * plants are grown by its C++ core, built as a WebAssembly module; the
 * scripts round it pack the parameters for it and read its output back.
 * Copied here, in Verdant's own layout so its files' references to each
 * other still hold:
 *
 *   src/verdant-params.js   the parameter structs (the API's) to and from the flat form
 *   src/verdant-presets.js  the example presets
 *   src/verdant-output.js   template ids and plant keys (the module packs the plant)
 *   src/verdant-wasm.js     the module: parameters in, PlantOutput and Templates out
 *   src/verdant-worker.js   the worker answering the API's messages
 *   cpp/js/params-pack.js   the flat parameters packed for the module (generated: see below)
 *   cpp/verdant-core.wasm   the module, built here (cmake --preset wasm: needs cmake, ninja,
 *                           and wasi-sdk, which Verdant's toolchain file fetches if it isn't installed)
 *   src/verdant-flat-params.d.ts, api/verdant.d.ts, api/plant-params.d.ts   types
 *
 * The module is built from a copy of the checkout with the patches below
 * (this site's bladeLod: see BladeLod.ts), its parameters generated again
 * (cpp/tools/gen_params.mjs), so the packer and the module agree.
 *
 * The site's own worker entry (src/verdant/VerdantWorker.ts) bundles the
 * scripts and the module, with GameOutput.ts and BladeLod.ts (what this site
 * takes of the output, and the patch's parameter); VerdantGenerator.ts is
 * the client.
 *
 *   node scripts/update-verdant.ts DIR      DIR: a checkout of Verdant (at the commit wanted)
 */
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const Output = new URL('../src/verdant/', import.meta.url);
const Files = [
  'src/verdant-params.js', 'src/verdant-presets.js', 'src/verdant-output.js', 'src/verdant-wasm.js', 'src/verdant-worker.js',
  'src/verdant-flat-params.d.ts', 'api/verdant.d.ts', 'api/plant-params.d.ts',
];
/** Made by the build (from the patched copy), copied too. */
const Built = ['cpp/js/params-pack.js'];
const Module = 'cpp/build/verdant-core.wasm';

const source = process.argv[2];
if (!source)
  throw new Error('Give a checkout of Verdant: node scripts/update-verdant.ts DIR (its site still serves API 16, before the module)');
const git = (...args: string[]) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim();
const commit = git('rev-parse', '--short', 'HEAD');
const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
const dirty = git('status', '--porcelain', '--untracked-files=no') ? ', with uncommitted changes' : '';
const from = `Verdant ${commit} (${branch}${dirty})`;

/** Patches to the module's sources: each must apply exactly once, or Verdant's code has changed and they need a look. */
const patches: Record<string, [string, RegExp, string][]> = {
  'cpp/tools/gen_params.mjs': [
    [
      'bladeLod, an option of the flat parameters (packed when given: null otherwise)',
      /^(\s*)\{ name: 'organsAsMesh', kind: 'bool', option: true \},.*$/m,
      "$&\n$1{ name: 'bladeLod', kind: 'numN', option: true },        // spider-net: every blade's level of detail",
    ],
  ],
  'cpp/src/grow.cpp': [
    [
      'bladeLod for every blade (Verdant only uses it for leaf templates): cfg.bladeLod picks the level',
      /^(\s*)SUP = buildSupport\(cfg\);$/m,
      '$1bladeLod = isNull(cfg.bladeLod) ? 0 : static_cast<int>(cfg.bladeLod);   // spider-net: cfg.bladeLod sets every blade\'s level of detail\n$&',
    ],
  ],
  'cpp/src/grow_foliage.cpp': [
    [
      'restore cfg.bladeLod, not 0, after building templates',
      /^(\s*)bladeLod = 0;(\r?\n\s*const bool compound = )/m,
      '$1bladeLod = isNull(cfg.bladeLod) ? 0 : static_cast<int>(cfg.bladeLod);   // spider-net$2',
    ],
  ],
};

const run = (command: string, args: string[], cwd: string) => execFileSync(command, args, { cwd, stdio: 'inherit' });
const work = await mkdtemp(join(tmpdir(), 'verdant-'));
try {
  await cp(source, work, { recursive: true, filter: (path) => !/[/\\](\.git|node_modules|build)$/.test(path) });
  for (const [path, list] of Object.entries(patches)) {
    let text = await readFile(join(work, path), 'utf8');
    for (const [what, from, to] of list) {
      const count = [...text.matchAll(new RegExp(from.source, from.flags + 'g'))].length;
      if (count !== 1)
        throw new Error(`Patch "${what}" matched ${count} times in ${path}; Verdant's code has changed`);
      text = text.replace(from, to);
    }
    await writeFile(join(work, path), text);
  }
  run('node', ['cpp/tools/gen_params.mjs'], work);
  run('cmake', ['--preset', 'wasm'], join(work, 'cpp'));
  run('cmake', ['--build', '--preset', 'wasm'], join(work, 'cpp'));

  const fetched = new Date().toISOString().slice(0, 10);
  for (const path of [...Files, ...Built]) {
    let text = (await readFile(join(Built.includes(path) ? work : source, path), 'utf8')).replace(/\r\n/g, '\n');
    // (The packer's CommonJS export, for Verdant's node tools: in this site's
    // bundles, which are ES modules, `module` is only a warning.)
    if (path === 'cpp/js/params-pack.js') {
      const exports = /^\s*if \(typeof module === 'object' && module\.exports\).*\n/m;
      if (!exports.test(text))
        throw new Error(`${path}: its CommonJS export has changed`);
      text = text.replace(exports, '');
    }
    const header = `// Verdant's ${path}, copied from ${from} by scripts/update-verdant.ts${Built.includes(path) ? ' (generated with its patches)' : ''}.\n`
      + `// Don't edit this file: change Verdant, then rerun the script. Copied ${fetched}.\n`;
    const target = new URL(path, Output);
    await mkdir(dirname(target.pathname), { recursive: true });
    await writeFile(target, header + text);
    console.log(`Wrote ${target.pathname}: ${text.split('\n').length} lines`);
  }
  const module = await readFile(join(work, Module));
  const target = new URL('cpp/verdant-core.wasm', Output);
  await writeFile(target, module);
  await writeFile(new URL('cpp/verdant-core.wasm.txt', Output), `${from}, built by scripts/update-verdant.ts with its patches, ${fetched}.\n`);
  console.log(`Wrote ${target.pathname}: ${module.length} bytes`);
} finally {
  await rm(work, { recursive: true, force: true });
}
