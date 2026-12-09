/**
 * Refreshes this site's copies of Verdant's plant generator
 * (https://github.com/helpsl/verdant) from the npm package it publishes with
 * each release (@helpsl/verdant), as it is.
 *
 * Verdant builds plants in a worker, through a typed message API
 * (Verdant.d.ts): the page or game sends parameters and options and gets
 * back a PlantOutput (typed-array meshes, instance sets, organ sets,
 * tubes). The site holds two copies, since each is tied to the code that
 * draws its plants:
 *
 *   src/verdant/package/          the game's: the worker, the module and the API's types
 *   src/verdant-viewer/package/   the Verdant page's (--viewer): those, and what a page of
 *                                 controls and a viewer need (the worker's client, the generator
 *                                 on the page's thread, the parameters' flat form, the output's
 *                                 decoders, the meshers, the example plants)
 *
 * Verdant's package carries no plants for the game: its repository's
 * presets/ are its page's examples (one JSON file each, the parameters that
 * differ from the defaults keyed by struct path, colours as sRGB '#rrggbb').
 * The ones the game grows (Plants, below) are copied from the same release
 * (or checkout) to src/verdant/plants/ as the parameters' structs
 * (ParamsPatch, colours linear), which src/verdant/Plants.ts imports.
 *
 * The game's own client is VerdantGenerator.ts, so the package's (VerdantClient.js)
 * is left out of both. Each copy's worker entry (VerdantWorker.ts beside it)
 * bundles the worker with where the site serves the module (WasmUrl.ts).
 *
 *   node scripts/update-verdant.ts [--viewer] TAG          TAG: the release, e.g. v0.2.0 (needs curl and tar)
 *   node scripts/update-verdant.ts [--viewer] --from DIR   a checkout of Verdant with its module built
 *                                                          (cpp/build/), e.g. ../Verdant: for what no
 *                                                          release holds yet
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const GameFiles = ['VerdantWorker.js', 'verdant-core.wasm', 'Verdant.d.ts', 'PlantParams.d.ts', 'VerdantConstants.d.ts', 'LICENSE', 'LICENSE.v8', 'README.md', 'package.json'];
const ViewerFiles = [...GameFiles, 'VerdantFlatParams.d.ts', 'client.mjs', 'client.d.ts', 'core.mjs', 'core.d.ts', 'params.mjs', 'params.d.ts',
  'output.mjs', 'output.d.ts', 'mesh.mjs', 'mesh.d.ts', 'presets.json'];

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

const args = process.argv.slice(2);
const viewer = args.includes('--viewer');
const fromAt = args.indexOf('--from');
const checkout = fromAt >= 0 ? args[fromAt + 1] : undefined;
const tag = args.find((arg, i) => !arg.startsWith('--') && (fromAt < 0 || i !== fromAt + 1));
if (checkout ? tag !== undefined : !tag || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw new Error('Give a release of Verdant, or a checkout of it: node scripts/update-verdant.ts [--viewer] v0.2.0 | --from ../Verdant');

const folder = viewer ? 'src/verdant-viewer/package/' : 'src/verdant/package/';
const Output = new URL(`../${folder}`, import.meta.url);
const Files = viewer ? ViewerFiles : GameFiles;

const work = await mkdtemp(join(tmpdir(), 'verdant-'));
try {
  let from: string;
  let source: string;
  if (checkout) {
    // The checkout's own packaging, at its commit: a version no release has.
    const dir = resolve(checkout);
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim() ? ', with uncommitted changes' : '';
    from = join(work, 'package');
    execFileSync('node', [join(dir, 'tools/BuildPackage.js'), from, `0.0.0-local.${commit}`], { stdio: 'inherit' });
    source = `@helpsl/verdant built from a checkout at commit ${commit}${dirty} (no release)`;
  } else {
    const version = tag!.slice(1);
    const url = `https://github.com/helpsl/verdant/releases/download/${tag}/helpsl-verdant-${version}.tgz`;
    const archive = join(work, 'verdant.tgz');
    execFileSync('curl', ['-fsSL', '-o', archive, url], { stdio: 'inherit' });
    execFileSync('tar', ['-xzf', archive, '-C', work], { stdio: 'inherit' });
    from = join(work, 'package');
    const manifest = JSON.parse(await readFile(join(from, 'package.json'), 'utf8')) as { name: string, version: string };
    if (manifest.name !== '@helpsl/verdant' || manifest.version !== version)
      throw new Error(`${url} holds ${manifest.name} ${manifest.version}, not @helpsl/verdant ${version}`);
    const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex');
    source = `@helpsl/verdant ${version}: ${url}\nsha256 ${sha256}`;
  }

  await rm(Output, { recursive: true, force: true });
  await mkdir(Output, { recursive: true });
  for (const file of Files) {
    await cp(join(from, file), new URL(file, Output));
    console.log(`Wrote ${folder}${file}`);
  }
  if (!viewer) {
    await rm(PlantsOutput, { recursive: true, force: true });
    await mkdir(PlantsOutput, { recursive: true });
    for (const plant of Plants) {
      let file = join(work, `${plant}.json`);
      if (checkout)
        file = join(resolve(checkout), 'presets', `${plant}.json`);
      else
        execFileSync('curl', ['-fsSL', '-o', file, `https://raw.githubusercontent.com/helpsl/verdant/${tag}/presets/${plant}.json`], { stdio: 'inherit' });
      const preset = JSON.parse(await readFile(file, 'utf8')) as { params: Record<string, unknown> };
      await writeFile(new URL(`${plant}.json`, PlantsOutput), JSON.stringify(FromPaths(preset.params), null, 1) + '\n');
      console.log(`Wrote src/verdant/plants/${plant}.json`);
    }
  }
  await writeFile(new URL('RELEASE.txt', Output),
    `${source}\nCopied by scripts/update-verdant.ts${viewer ? ' --viewer' : ''}. Don't edit these files: update Verdant, then rerun the script.\n`);
} finally {
  await rm(work, { recursive: true, force: true });
}
