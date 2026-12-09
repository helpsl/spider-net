/**
 * Refreshes src/verdant/package/, this site's copy of Verdant's plant
 * generator (https://github.com/helpsl/verdant), from one of its releases:
 * the npm package it publishes with each (@helpsl/verdant), as it is.
 *
 * Verdant builds plants in a worker, through a typed message API
 * (Verdant.d.ts): the page or game sends parameters and options and gets
 * back a PlantOutput (typed-array meshes, instance sets, organ sets,
 * tubes). The package's files copied here:
 *
 *   VerdantWorker.js      the worker: its scripts in one file, loading the module
 *   verdant-core.wasm     the module (its C++ core)
 *   Verdant.d.ts, PlantParams.d.ts, VerdantConstants.d.ts   the API's types
 *   LICENSE, LICENSE.v8, README.md, package.json
 *
 * Verdant's package carries no plants: its repository's presets/ are its
 * test page's examples (one JSON file each, the parameters that differ
 * from the defaults keyed by struct path, colours as sRGB '#rrggbb'). The
 * ones the site grows (Plants, below) are copied from the same release to
 * src/verdant/plants/ as the parameters' structs (ParamsPatch, colours
 * linear), which src/verdant/Plants.ts imports.
 *
 * Its own client (VerdantClient.js) is left out: the site's is
 * VerdantGenerator.ts. The site's worker entry (src/verdant/VerdantWorker.ts)
 * bundles the worker with where the site serves the module (WasmUrl.ts).
 *
 *   node scripts/update-verdant.ts TAG      TAG: the release, e.g. v0.2.0 (needs curl and tar)
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const Output = new URL('../src/verdant/package/', import.meta.url);
const Files = ['VerdantWorker.js', 'verdant-core.wasm', 'Verdant.d.ts', 'PlantParams.d.ts', 'VerdantConstants.d.ts', 'LICENSE', 'LICENSE.v8', 'README.md', 'package.json'];

/**
 * The presets of Verdant's the site grows (see src/verdant/Plants.ts, which
 * imports each: add one there too): the trees and shrubs of the space
 * game's woods (src/space/trees/Flora.ts), its grass, and the small plants
 * among the grass (src/space/herbs/Herbs.ts).
 */
const Plants = [
  'oak', 'birch', 'pine', 'spruce', 'willow', 'baobab', 'palm', 'banyan', 'bamboo', 'elder',
  'dragon', 'poplar', 'maple', 'araucaria', 'acacia', 'aspen', 'rowan', 'juniper', 'beech', 'hornbeam',
  'lime', 'hazel', 'holly', 'silverfir', 'mountainpine', 'greenalder', 'alder', 'holmoak', 'corkoak', 'stonepine',
  'olive', 'cypress', 'lentisk', 'marula', 'fevertree', 'doumpalm', 'kapok', 'canopytree', 'treefern', 'datepalm',
  'tamarisk', 'cherry', 'fig', 'mango', 'avocado', 'cocoa', 'cactus', 'bush', 'gorse',
  'grass',
  // The small plants among the grass (src/space/herbs/Herbs.ts).
  'tulip', 'aloe', 'echeveria', 'fern',
];
const PlantsOutput = new URL('../src/verdant/plants/', import.meta.url);

/** Verdant's presets' form ({'orders[1].leaf.sizeM': 0.2, ...}) as its structs (its GeneratePresets.mjs's fromPaths). */
function FromPaths(paths: Record<string, unknown>) {
  const linear = (c: number) => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  type Struct = Record<string, unknown>;
  const params: Struct = {};
  for (const [key, given] of Object.entries(paths)) {
    const colour = typeof given === 'string' ? /^#([0-9a-fA-F]{6})$/.exec(given) : null;
    const value = colour ? [0, 2, 4].map((i) => linear(parseInt(colour[1].slice(i, i + 2), 16) / 255)) : given;
    const parts = key.split('.');
    let at = params;
    for (const part of parts.slice(0, -1)) {
      const indexed = /^(\w+)\[(\d+)\]$/.exec(part);
      if (indexed) {
        const list = (at[indexed[1]] ??= []) as (Struct | null)[], index = +indexed[2];
        while (list.length < index)
          list.push(null);
        at = list[index] ??= {};
      } else
        at = (at[part] ??= {}) as Struct;
    }
    at[parts[parts.length - 1]] = value;
  }
  return params;
}

const tag = process.argv[2];
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw new Error('Give a release of Verdant: node scripts/update-verdant.ts v0.2.0');
const version = tag.slice(1);
const url = `https://github.com/helpsl/verdant/releases/download/${tag}/helpsl-verdant-${version}.tgz`;

const work = await mkdtemp(join(tmpdir(), 'verdant-'));
try {
  const archive = join(work, 'verdant.tgz');
  execFileSync('curl', ['-fsSL', '-o', archive, url], { stdio: 'inherit' });
  execFileSync('tar', ['-xzf', archive, '-C', work], { stdio: 'inherit' });
  const from = join(work, 'package');
  const manifest = JSON.parse(await readFile(join(from, 'package.json'), 'utf8')) as { name: string, version: string };
  if (manifest.name !== '@helpsl/verdant' || manifest.version !== version)
    throw new Error(`${url} holds ${manifest.name} ${manifest.version}, not @helpsl/verdant ${version}`);

  await rm(Output, { recursive: true, force: true });
  await mkdir(Output, { recursive: true });
  for (const file of Files) {
    await cp(join(from, file), new URL(file, Output));
    console.log(`Wrote src/verdant/package/${file}`);
  }
  await rm(PlantsOutput, { recursive: true, force: true });
  await mkdir(PlantsOutput, { recursive: true });
  for (const plant of Plants) {
    const file = join(work, `${plant}.json`);
    execFileSync('curl', ['-fsSL', '-o', file, `https://raw.githubusercontent.com/helpsl/verdant/${tag}/presets/${plant}.json`], { stdio: 'inherit' });
    const preset = JSON.parse(await readFile(file, 'utf8')) as { params: Record<string, unknown> };
    await writeFile(new URL(`${plant}.json`, PlantsOutput), JSON.stringify(FromPaths(preset.params), null, 1) + '\n');
    console.log(`Wrote src/verdant/plants/${plant}.json`);
  }
  const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex');
  await writeFile(new URL('RELEASE.txt', Output),
    `@helpsl/verdant ${version}: ${url}\nsha256 ${sha256}\nCopied by scripts/update-verdant.ts. Don't edit these files: update Verdant, then rerun the script.\n`);
} finally {
  await rm(work, { recursive: true, force: true });
}
