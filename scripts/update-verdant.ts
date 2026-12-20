/**
 * Builds this site's copies of Verdant's plant generator
 * (https://github.com/helpsl/verdant):
 *
 *   Verdant's package (@helpsl/verdant, published with each release), as it is: the generator
 *   as a WebAssembly module, the JavaScript that runs it on the caller's thread or in a worker
 *   (Verdant.mjs, VerdantWorker.mjs, the output's readers PlantOutput.mjs), their types, its
 *   constants and the example plants (presets/). The site imports it by its name, linked from
 *   package.json ("@helpsl/verdant": "file:src/verdant-viewer/package").
 *
 *   verdant-host/ in this repository (--viewer): what a page of controls and a viewer need
 *   besides (the parameters' flat form, the output's decoders, the meshers, the example
 *   plants in one file), as ES modules in src/verdant-viewer/host/.
 *
 * The site holds two copies of the package, since each is tied to the code that draws its
 * plants:
 *
 *   src/verdant/package/          the game's
 *   src/verdant-viewer/package/   the Verdant page's (--viewer), newer than the game's when
 *                                 the page shows what no release holds yet
 *
 * The plants the game grows (Plants, below) are copied from the same release
 * (or checkout)'s presets/ (one JSON file each, the parameters that differ
 * from the defaults keyed by struct path, colours as sRGB '#rrggbb') to
 * src/verdant/plants/ as the parameters' structs (ParamsPatch, colours
 * linear), which src/verdant/Plants.ts imports.
 *
 *   node scripts/update-verdant.ts [--viewer] TAG          TAG: the release, e.g. v0.2.0 (needs curl and tar)
 *   node scripts/update-verdant.ts [--viewer] --from DIR   a checkout of Verdant with its module configured
 *                                                          (cmake --preset wasm in cpp/), e.g. ../Verdant:
 *                                                          for what no release holds yet (needs cmake)
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const Host = fileURLToPath(new URL('../verdant-host/', import.meta.url));
/** Copied from verdant-host/ as they are. */
const HostCopied = ['VerdantFlatParams.d.ts', 'params.d.ts', 'output.d.ts', 'mesh.d.ts'];
/** Text files of the package, kept with LF line ends. */
const Text = /\.(d\.ts|mjs|json|h|md)$|^LICENSE/;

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
  // The open land's plants (src/space/open/OpenLand.ts): its grasses, sedges and reeds, its heath and its scrub.
  'feathergrass', 'savannagrass', 'cottongrass', 'reed', 'bulrush', 'heather', 'bilberry', 'dwarfbirch', 'dwarfwillow', 'sagebrush', 'creosote',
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
const HostFolder = 'src/verdant-viewer/host/';
const HostOutput = new URL(`../${HostFolder}`, import.meta.url);

const host = async (file: string) => (await readFile(join(Host, file), 'utf8')).replace(/\r\n/g, '\n');

/** The scripts of verdant-host/, each defining a global, behind the constants they read. */
async function scriptsText(constants: string, scripts: string[]) {
  const parts = [`// ---- VerdantConstants.json\nglobalThis.VerdantConstants = Object.freeze(${constants.trim()});`];
  for (const file of scripts)
    parts.push(`// ---- verdant-host/${file}\n${await host(file)}`);
  return parts.join('\n');
}

/** An ES module of such scripts: the scripts, then the global's members exported (no global named: the scripts' own declarations). */
async function moduleOf(constants: string, scripts: string[], global: string, names: string[]) {
  return [
    `// verdant-host/: ${scripts.join(', ')} as an ES module.`,
    "// (the scripts' CommonJS ways out, for Node, find nothing here: a bundler must not follow them)",
    'const module = undefined, require = undefined;',
    await scriptsText(constants, scripts),
    ...(global ? [`const exported = globalThis.${global};`, ...names.map((name) => `export const ${name} = exported.${name};`)] : [`export { ${names.join(', ')} };`]),
  ].join('\n') + '\n';
}

const work = await mkdtemp(join(tmpdir(), 'verdant-'));
try {
  let from: string;
  let source: string;
  if (checkout) {
    // The checkout's own packaging, at its commit: a version no release has.
    const dir = resolve(checkout);
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim() ? ', with uncommitted changes' : '';
    execFileSync('cmake', ['--build', join(dir, 'cpp/build/wasm'), '--target', 'package-files'], { stdio: 'inherit' });
    from = join(dir, 'cpp/build/package');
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

  // the package as it is (its presets/ too)
  await rm(Output, { recursive: true, force: true });
  await mkdir(Output, { recursive: true });
  const copied: string[] = [];
  for (const entry of await readdir(from, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const at = join(entry.parentPath, entry.name), file = at.slice(from.length + 1).replace(/\\/g, '/');
    const to = new URL(file, Output);
    await mkdir(new URL('.', to), { recursive: true });
    if (Text.test(entry.name)) await writeFile(to, (await readFile(at, 'utf8')).replace(/\r\n/g, '\n'));
    else await cp(at, to);
    copied.push(file);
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
    `${source}\nCopied by scripts/update-verdant.ts${viewer ? ' --viewer' : ''}. Don't edit these files: change Verdant, then rerun the script.\n`);
  console.log(`Wrote ${folder}: ${copied.filter((file) => !file.startsWith('presets/')).join(', ')} and presets/`);

  if (viewer) {
    const constants = (await readFile(join(from, 'VerdantConstants.json'), 'utf8')).replace(/\r\n/g, '\n');
    const files: Record<string, string> = {};
    files['params.mjs'] = await moduleOf(constants, ['VerdantParams.js'], 'VerdantParams',
      ['DEFAULTS', 'DEFAULT_PARAMS', 'VIEW_ONLY', 'PARAM_ENUMS', 'paramsToFlat', 'flatToParams', 'mergeParams', 'orderSettings', 'hexToRgb', 'rgbToHex', 'COLOUR_RANGES', 'holdColour']);
    files['output.mjs'] = await moduleOf(constants, ['VerdantOutput.js'], 'VerdantOutput',
      ['ORGAN_STRIDE', 'FROND_STRIDE', 'cropWeightAt', 'lifeYears', 'decodeInstance', 'decodeTemplateMesh', 'decodeTube', 'decodeTubePoint', 'decodeTubeGrowthPoint', 'tubeRadius', 'tubesAt'])
      + 'export const YEARS_NEVER = globalThis.VerdantConstants.YEARS_NEVER;\n';
    files['mesh.mjs'] = await moduleOf(constants, ['VerdantOutput.js', 'tubes-to-mesh.js', 'VerdantMesh.js'], 'VerdantMesh', ['supportMesh', 'plantGlb']);
    const order = JSON.parse(await readFile(join(from, 'presets/index.json'), 'utf8')) as string[];
    const presets: Record<string, unknown> = {};
    for (const name of order)
      presets[name] = (JSON.parse(await readFile(join(from, `presets/${name}.json`), 'utf8')) as { params: unknown }).params;
    files['presets.json'] = JSON.stringify({ order, presets }) + '\n';
    for (const file of HostCopied) files[file] = await host(file);

    await rm(HostOutput, { recursive: true, force: true });
    await mkdir(HostOutput, { recursive: true });
    for (const [file, text] of Object.entries(files))
      await writeFile(new URL(file, HostOutput), text);
    await writeFile(new URL('RELEASE.txt', HostOutput),
      `verdant-host/ over ${source}\nBuilt by scripts/update-verdant.ts --viewer. Don't edit these files: change verdant-host/, then rerun the script.\n`);
    console.log(`Wrote ${HostFolder}: ${Object.keys(files).join(', ')}`);
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
