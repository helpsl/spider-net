/**
 * Copies Patina's package (https://github.com/helpsl/Patina: the library that bakes parts'
 * textures, as a WebAssembly module, with the JavaScript that calls it and its types) to
 * src/patina/package/, as it is. The site imports it by its name, linked from package.json
 * ("@helpsl/patina": "file:src/patina/package").
 *
 *   node scripts/update-patina.ts TAG          TAG: the release, e.g. v0.1.0 (needs curl and tar)
 *   node scripts/update-patina.ts --from DIR   a checkout of Patina: for what no release holds yet
 *                                              (needs cmake and ninja, and WASI_SDK_PREFIX naming a wasi-sdk)
 *
 * node_modules/@helpsl/patina links the copy (npm install, once).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const Folder = 'src/patina/package/';
const Output = fileURLToPath(new URL(`../${Folder}`, import.meta.url));

const args = process.argv.slice(2);
const fromAt = args.indexOf('--from');
const checkout = fromAt >= 0 ? args[fromAt + 1] : undefined;
const tag = args.find((arg, i) => !arg.startsWith('--') && (fromAt < 0 || i !== fromAt + 1));
if (checkout ? tag !== undefined : !tag || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw new Error('Give a release of Patina, or a checkout of it: node scripts/update-patina.ts v0.1.0 | --from ../Patina');

const work = await mkdtemp(join(tmpdir(), 'patina-'));
try {
  let from: string;
  let source: string;
  if (checkout) {
    const dir = resolve(checkout);
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim() ? ', with uncommitted changes' : '';
    const build = join(work, 'build');
    execFileSync('cmake', ['-S', dir, '-B', build, '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release', `-DCMAKE_TOOLCHAIN_FILE=${join(dir, 'cmake/wasi-sdk.cmake')}`], { stdio: 'inherit' });
    execFileSync('cmake', ['--build', build], { stdio: 'inherit' });
    from = join(build, 'package');
    source = `@helpsl/patina built from a checkout at commit ${commit}${dirty} (no release)`;
  } else {
    const version = tag!.slice(1);
    const url = `https://github.com/helpsl/Patina/releases/download/${tag}/helpsl-patina-${version}.tgz`;
    const archive = join(work, 'patina.tgz');
    execFileSync('curl', ['-fsSL', '-o', archive, url], { stdio: 'inherit' });
    execFileSync('tar', ['-xzf', archive, '-C', work], { stdio: 'inherit' });
    from = join(work, 'package');
    source = `@helpsl/patina ${version}: ${url}\nsha256 ${createHash('sha256').update(await readFile(archive)).digest('hex')}`;
  }
  const manifest = JSON.parse(await readFile(join(from, 'package.json'), 'utf8')) as { name: string, version: string };
  if (manifest.name !== '@helpsl/patina' || (tag && manifest.version !== tag.slice(1)))
    throw new Error(`The package is ${manifest.name} ${manifest.version}, not @helpsl/patina${tag ? ` ${tag.slice(1)}` : ''}`);

  await rm(Output, { recursive: true, force: true });
  await cp(from, Output, { recursive: true });
  await writeFile(join(Output, 'RELEASE.txt'),
    `${source}\nCopied by scripts/update-patina.ts. Don't edit these files: change Patina, then rerun the script.\n`);
  console.log(`Wrote ${Folder}: @helpsl/patina ${manifest.version}, ${(await readdir(Output)).length} files`);
} finally {
  await rm(work, { recursive: true, force: true });
}
