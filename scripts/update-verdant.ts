/**
 * Builds this site's copies of Verdant's plant generator
 * (https://github.com/helpsl/verdant) from two halves:
 *
 *   Verdant's package (@helpsl/verdant, published with each release): the generator as a
 *   WebAssembly module, its types (Verdant.d.ts, PlantParams.d.ts, VerdantConstants.d.ts), its
 *   constants (VerdantConstants.json) and the example plants (presets/).
 *
 *   verdant-host/ in this repository: the JavaScript around the module (the worker and its
 *   client, the parameters' flat form, the output's decoders, the meshers).
 *
 * Verdant builds plants in a worker, through a typed message API (Verdant.d.ts): the page or
 * game sends parameters and options and gets back a PlantOutput (typed-array meshes, instance
 * sets, organ sets, tubes). The site holds two copies, since each is tied to the code that
 * draws its plants:
 *
 *   src/verdant/package/          the game's: the worker, the module and the API's types
 *   src/verdant-viewer/package/   the Verdant page's (--viewer): those, and what a page of
 *                                 controls and a viewer need (the worker's client, the generator
 *                                 on the page's thread, the parameters' flat form, the output's
 *                                 decoders, the meshers, the example plants)
 *
 * Each copy's worker entry (VerdantWorker.ts beside it) bundles the worker with where the site
 * serves the module (WasmUrl.ts). verdant-host/ must speak the API version of the Verdant it is
 * paired with (the module refuses another's packed parameters).
 *
 *   node scripts/update-verdant.ts [--viewer] TAG          TAG: the release, e.g. v0.2.0 (needs curl and tar)
 *   node scripts/update-verdant.ts [--viewer] --from DIR   a checkout of Verdant with its module configured
 *                                                          (cmake --preset wasm in cpp/), e.g. ../Verdant:
 *                                                          for what no release holds yet (needs cmake)
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const Host = fileURLToPath(new URL('../verdant-host/', import.meta.url));
/** Copied from Verdant's package as they are, beside the module. */
const GameCopied = ['Verdant.d.ts', 'PlantParams.d.ts', 'VerdantConstants.d.ts', 'LICENSE', 'LICENSE.v8'];
/** Copied from verdant-host/ as they are. */
const ViewerHostCopied = ['VerdantFlatParams.d.ts', 'client.d.ts', 'core.d.ts', 'params.d.ts', 'output.d.ts', 'mesh.d.ts'];

const args = process.argv.slice(2);
const viewer = args.includes('--viewer');
const fromAt = args.indexOf('--from');
const checkout = fromAt >= 0 ? args[fromAt + 1] : undefined;
const tag = args.find((arg, i) => !arg.startsWith('--') && i !== fromAt + 1);
if (checkout ? tag !== undefined : !tag || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw new Error('Give a release of Verdant, or a checkout of it: node scripts/update-verdant.ts [--viewer] v0.2.0 | --from ../Verdant');

const folder = viewer ? 'src/verdant-viewer/package/' : 'src/verdant/package/';
const Output = new URL(`../${folder}`, import.meta.url);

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

  const constants = (await readFile(join(from, 'VerdantConstants.json'), 'utf8')).replace(/\r\n/g, '\n');
  const files: Record<string, string> = {
    'VerdantWorker.js': [
      '// verdant-host/VerdantWorker.js with the scripts it needs.',
      "self.VERDANT_WASM_URL ??= new URL('verdant-core.wasm', self.location.href).href;",
      await scriptsText(constants, ['VerdantParams.js', 'VerdantOutput.js', 'VerdantWasm.js', 'VerdantWorker.js']),
    ].join('\n'),
  };
  if (viewer) {
    files['params.mjs'] = await moduleOf(constants, ['VerdantParams.js'], 'VerdantParams',
      ['DEFAULTS', 'DEFAULT_PARAMS', 'VIEW_ONLY', 'PARAM_ENUMS', 'paramsToFlat', 'flatToParams', 'mergeParams', 'orderSettings', 'hexToRgb', 'rgbToHex']);
    files['output.mjs'] = await moduleOf(constants, ['VerdantOutput.js'], 'VerdantOutput',
      ['ORGAN_STRIDE', 'FROND_STRIDE', 'cropWeightAt', 'lifeYears', 'decodeInstance', 'decodeTube', 'decodeTubePoint', 'decodeTubeGrowthPoint', 'tubeRadius', 'tubesAt'])
      + 'export const YEARS_NEVER = globalThis.VerdantConstants.YEARS_NEVER;\n';
    files['mesh.mjs'] = await moduleOf(constants, ['VerdantOutput.js', 'tubes-to-mesh.js', 'VerdantMesh.js'], 'VerdantMesh', ['supportMesh', 'plantGlb']);
    files['client.mjs'] = await moduleOf(constants, ['VerdantClient.js'], '', ['VerdantClient', 'VerdantCancelled']);
    files['core.mjs'] = await moduleOf(constants, ['VerdantParams.js', 'VerdantOutput.js', 'VerdantWasm.js'], 'VerdantWasm', ['load', 'loadSync']);
    files['VerdantConstants.json'] = constants;
    const order = JSON.parse(await readFile(join(from, 'presets/index.json'), 'utf8')) as string[];
    const presets: Record<string, unknown> = {};
    for (const name of order)
      presets[name] = (JSON.parse(await readFile(join(from, `presets/${name}.json`), 'utf8')) as { params: unknown }).params;
    files['presets.json'] = JSON.stringify({ order, presets }) + '\n';
  }

  await rm(Output, { recursive: true, force: true });
  await mkdir(Output, { recursive: true });
  await cp(join(from, 'verdant-core.wasm'), new URL('verdant-core.wasm', Output));
  for (const file of GameCopied)
    await writeFile(new URL(file, Output), (await readFile(join(from, file), 'utf8')).replace(/\r\n/g, '\n'));
  for (const file of viewer ? ViewerHostCopied : [])
    await writeFile(new URL(file, Output), await host(file));
  for (const [file, text] of Object.entries(files))
    await writeFile(new URL(file, Output), text);
  console.log(`Wrote ${folder}: ${['verdant-core.wasm', ...GameCopied, ...(viewer ? ViewerHostCopied : []), ...Object.keys(files)].join(', ')}`);
  await writeFile(new URL('RELEASE.txt', Output),
    `${source}\nBuilt by scripts/update-verdant.ts${viewer ? ' --viewer' : ''}. Don't edit these files: change Verdant or verdant-host/, then rerun the script.\n`);
} finally {
  await rm(work, { recursive: true, force: true });
}
