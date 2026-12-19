/**
 * Copies FlowGraph's package (https://github.com/helpsl/FlowGraph: the flow
 * graphs' model, interpreter, validator and React editor, which the map
 * editor and its Roll20 Mod run on) to src/flowgraph/package/, as it is:
 * built JavaScript, its types and the editor's stylesheet. The site imports
 * it by its name, linked from package.json ("flowgraph": "file:src/flowgraph/package").
 *
 *   node scripts/update-flowgraph.ts TAG          TAG: the release, e.g. v0.1.0 (needs curl and tar)
 *   node scripts/update-flowgraph.ts --from DIR   a checkout of FlowGraph, packed as a release would be
 *                                                 (npm pack, which builds it): for what no release holds yet
 *
 * node_modules/flowgraph links the copy (npm install, once).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const Folder = 'src/flowgraph/package/';
const Output = fileURLToPath(new URL(`../${Folder}`, import.meta.url));

const args = process.argv.slice(2);
const fromAt = args.indexOf('--from');
const checkout = fromAt >= 0 ? args[fromAt + 1] : undefined;
const tag = args.find((arg, i) => !arg.startsWith('--') && (fromAt < 0 || i !== fromAt + 1));
if (checkout ? tag !== undefined : !tag || !/^v\d+\.\d+\.\d+$/.test(tag))
  throw new Error('Give a release of FlowGraph, or a checkout of it: node scripts/update-flowgraph.ts v0.1.0 | --from ../FlowGraph');

const work = await mkdtemp(join(tmpdir(), 'flowgraph-'));
try {
  let archive: string;
  let source: string;
  if (checkout) {
    // The checkout's own packaging, at its commit: a version no release has.
    const dir = resolve(checkout);
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' }).trim() ? ', with uncommitted changes' : '';
    const packed = execFileSync('npm', ['pack', '--silent', '--pack-destination', work], { cwd: dir, encoding: 'utf8' }).trim().split('\n').pop()!;
    archive = join(work, packed);
    source = `flowgraph built from a checkout at commit ${commit}${dirty} (no release)`;
  } else {
    const version = tag!.slice(1);
    const url = `https://github.com/helpsl/FlowGraph/releases/download/${tag}/flowgraph-${version}.tgz`;
    archive = join(work, 'flowgraph.tgz');
    execFileSync('curl', ['-fsSL', '-o', archive, url], { stdio: 'inherit' });
    const sha256 = createHash('sha256').update(await readFile(archive)).digest('hex');
    source = `flowgraph ${version}: ${url}\nsha256 ${sha256}`;
  }
  execFileSync('tar', ['-xzf', archive, '-C', work], { stdio: 'inherit' });
  const from = join(work, 'package');
  const manifest = JSON.parse(await readFile(join(from, 'package.json'), 'utf8')) as { name: string, version: string };
  if (manifest.name !== 'flowgraph' || (tag && manifest.version !== tag.slice(1)))
    throw new Error(`The package is ${manifest.name} ${manifest.version}, not flowgraph${tag ? ` ${tag.slice(1)}` : ''}`);

  await rm(Output, { recursive: true, force: true });
  await cp(from, Output, { recursive: true });
  // Without its dev dependencies (its own build's and tests'): npm installs a linked
  // folder's, as it would a workspace's, and none of them is the site's.
  const packageFile = join(Output, 'package.json');
  const { devDependencies: _, ...installed } = JSON.parse(await readFile(packageFile, 'utf8')) as Record<string, unknown>;
  await writeFile(packageFile, JSON.stringify(installed, null, 2) + '\n');
  await writeFile(join(Output, 'RELEASE.txt'),
    `${source}\nCopied by scripts/update-flowgraph.ts, its package.json without its devDependencies. Don't edit these files: change FlowGraph, then rerun the script.\n`);
  const files = (await readdir(Output, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  console.log(`Wrote ${Folder}: flowgraph ${manifest.version}, ${files.length} files`);
} finally {
  await rm(work, { recursive: true, force: true });
}
