/**
 * Refreshes src/verdant/, this site's copy of Verdant's plant generator
 * (https://helpsl.github.io/Verdant/, where its source files are served).
 *
 * Verdant builds plants in a worker, through a typed message API
 * (api/verdant.d.ts): the page or game sends parameters and gets back a
 * PlantOutput (typed-array meshes and leaf instance sets). Copied here, in
 * Verdant's own layout so its files' references to each other still hold:
 *
 *   src/verdant-core.js     the generator (with the patch below), on its flat parameters
 *   src/verdant-params.js   the parameter structs (the API's) to and from the flat form
 *   src/verdant-presets.js  the example presets
 *   src/verdant-output.js   packs a plant into a PlantOutput and its templates
 *   src/verdant-worker.js   the worker answering the API's messages
 *   src/verdant-core-types.d.ts, src/verdant-core-params.d.ts, api/verdant.d.ts, api/plant-params.d.ts   types
 *
 * The site's own worker entry (src/verdant/VerdantWorker.ts) bundles the
 * scripts, with BladeLod.ts (which carries the patch's parameter through
 * the structs); VerdantGenerator.ts is the client.
 *
 *   node scripts/update-verdant.ts              fetch from the published site
 *   node scripts/update-verdant.ts DIR          copy from a checkout of Verdant (or a saved copy, same layout)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const SiteUrl = 'https://helpsl.github.io/Verdant/';
const Output = new URL('../src/verdant/', import.meta.url);
const Files = [
  'src/verdant-core.js', 'src/verdant-params.js', 'src/verdant-presets.js', 'src/verdant-output.js', 'src/verdant-worker.js',
  'src/verdant-core-types.d.ts', 'src/verdant-core-params.d.ts', 'api/verdant.d.ts', 'api/plant-params.d.ts',
];

const source = process.argv[2];
const read = async (path: string) => source
  ? readFile(`${source}/${path}`, 'utf8')
  : (async () => {
    const response = await fetch(SiteUrl + path);
    if (!response.ok)
      throw new Error(`${SiteUrl + path}: ${response.status}`);
    return response.text();
  })();

/** Patches: each must apply exactly once, or Verdant's code has changed and they need a look. */
const patches: Record<string, [string, RegExp, string][]> = {
  'src/verdant-core.js': [
    [
      'bladeLod for every blade (Verdant only uses it for leaf templates): params.bladeLod picks the level',
      /^(\s*)let bladeLod = 0;$/m,
      '$1let bladeLod = cfg.bladeLod || 0;   // spider-net: cfg.bladeLod sets every blade\'s level of detail',
    ],
    [
      'restore cfg.bladeLod, not 0, after building templates',
      /^(\s*)bladeLod = 0;(\r?\n\s*ids\.push\(leafSets\.length\);)/m,
      '$1bladeLod = cfg.bladeLod || 0;$2',
    ],
  ],
};

const fetched = new Date().toISOString().slice(0, 10);
for (const path of Files) {
  let text = (await read(path)).replace(/\r\n/g, '\n');
  for (const [what, from, to] of patches[path] ?? []) {
    const count = [...text.matchAll(new RegExp(from.source, from.flags + 'g'))].length;
    if (count !== 1)
      throw new Error(`Patch "${what}" matched ${count} times in ${path}; Verdant's code has changed`);
    text = text.replace(from, to);
  }
  const header = `// Verdant's ${path}, copied from ${SiteUrl} by scripts/update-verdant.ts${patches[path] ? ' (with the small patches listed there)' : ''}.\n`
    + `// Don't edit this file: change Verdant, then rerun the script. Fetched ${fetched}.\n`;
  const target = new URL(path, Output);
  await mkdir(dirname(target.pathname), { recursive: true });
  await writeFile(target, header + text);
  console.log(`Wrote ${target.pathname}: ${text.split('\n').length} lines`);
}
