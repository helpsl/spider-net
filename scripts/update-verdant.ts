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
  const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex');
  await writeFile(new URL('RELEASE.txt', Output),
    `@helpsl/verdant ${version}: ${url}\nsha256 ${sha256}\nCopied by scripts/update-verdant.ts. Don't edit these files: update Verdant, then rerun the script.\n`);
} finally {
  await rm(work, { recursive: true, force: true });
}
