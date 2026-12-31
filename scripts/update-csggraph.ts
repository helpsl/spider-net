/**
 * Copies CsgGraph's package (https://github.com/helpsl/CsgGraph: the library that makes solid
 * parts from graphs, as a WebAssembly module, with the JavaScript that calls it and its types) to
 * src/csggraph/package/, its module compressed (csggraph.wasm.gz: 6 MB, not 22) and its licences
 * in one file for the page to link to (licences.txt). The site imports it by its name, linked from package.json
 * ("@helpsl/csggraph": "file:src/csggraph/package").
 *
 *   node scripts/update-csggraph.ts TAG          TAG: the release, e.g. v0.1.0 (needs curl and tar)
 *   node scripts/update-csggraph.ts --from DIR   a checkout of CsgGraph: for what no release holds yet
 *                                              (needs cmake and ninja, and WASI_SDK_PREFIX naming a wasi-sdk;
 *                                              its first build takes about an hour)
 *   node scripts/update-csggraph.ts --from DIR/package --commit CHECKOUT   one that is built already, and what from
 *
 * node_modules/@helpsl/csggraph links the copy (npm install, once).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const Folder = 'src/csggraph/package/';
const Output = fileURLToPath(new URL(`../${Folder}`, import.meta.url));

const args = process.argv.slice(2);
const fromAt = args.indexOf('--from');
const checkout = fromAt >= 0 ? args[fromAt + 1] : undefined;
const tag = args.find((arg, i) => !arg.startsWith('--') && !['--from', '--commit'].includes(args[i - 1]));
if (checkout ? tag !== undefined : !tag || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw new Error('Give a release of CsgGraph, or a checkout of it: node scripts/update-csggraph.ts v0.1.0 | --from ../CsgGraph');

const work = await mkdtemp(join(tmpdir(), 'csggraph-'));
try {
  let from: string;
  let source: string;
  if (checkout) {
    const dir = resolve(checkout);
    const built = existsSync(join(dir, 'csggraph.wasm')), build = join(work, 'build');
    let sources = 'sources unknown';
    if (!built || args.includes('--commit')) {
      const repository = built ? resolve(args[args.indexOf('--commit') + 1]) : dir;
      const git = (...of: string[]) => execFileSync('git', ['-C', repository, ...of], { encoding: 'utf8' }).trim();
      sources = `a checkout at commit ${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? ', with uncommitted changes' : ''}`;
    }
    if (!built) {
      execFileSync('cmake', ['-S', dir, '-B', build, '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release', `-DCMAKE_TOOLCHAIN_FILE=${join(dir, 'cmake/wasi-sdk.cmake')}`], { stdio: 'inherit' });
      execFileSync('cmake', ['--build', build], { stdio: 'inherit' });
    }
    from = built ? dir : join(build, 'package');
    source = `@helpsl/csggraph built from ${sources} (no release)`;
  } else {
    const version = tag!.slice(1);
    const url = `https://github.com/helpsl/CsgGraph/releases/download/${tag}/helpsl-csggraph-${version}.tgz`;
    const archive = join(work, 'csggraph.tgz');
    execFileSync('curl', ['-fsSL', '-o', archive, url], { stdio: 'inherit' });
    execFileSync('tar', ['-xzf', archive, '-C', work], { stdio: 'inherit' });
    from = join(work, 'package');
    source = `@helpsl/csggraph ${version}: ${url}\nsha256 ${createHash('sha256').update(await readFile(archive)).digest('hex')}`;
  }
  const manifest = JSON.parse(await readFile(join(from, 'package.json'), 'utf8')) as { name: string, version: string };
  if (manifest.name !== '@helpsl/csggraph' || (tag && manifest.version !== tag.slice(1)))
    throw new Error(`The package is ${manifest.name} ${manifest.version}, not @helpsl/csggraph${tag ? ` ${tag.slice(1)}` : ''}`);

  await rm(Output, { recursive: true, force: true });
  await cp(from, Output, { recursive: true });
  await writeFile(join(Output, 'csggraph.wasm.gz'), gzipSync(await readFile(join(from, 'csggraph.wasm')), { level: 9 }));
  await rm(join(Output, 'csggraph.wasm'));
  const licences = (await readdir(join(from, 'licences'), { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => relative(from, join(f.parentPath, f.name))).sort();
  const texts = await Promise.all(['THIRD_PARTY.md', 'LICENSE', ...licences].map(async (name) => `==== ${name}\n\n${await readFile(join(from, name), 'utf8')}`));
  await writeFile(join(Output, 'licences.txt'), texts.join('\n\n'));
  await rm(join(Output, 'licences'), { recursive: true });
  await writeFile(join(Output, 'RELEASE.txt'),
    `${source}\nCopied by scripts/update-csggraph.ts. Don't edit these files: change CsgGraph, then rerun the script.\n`);
  console.log(`Wrote ${Folder}: @helpsl/csggraph ${manifest.version}, ${(await readdir(Output)).length} files`);
} finally {
  await rm(work, { recursive: true, force: true });
}
