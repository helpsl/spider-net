/**
 * Builds the site into dist/: static HTML pages, their stylesheets, media,
 * and the module scripts for the canvas pages. No framework: TypeScript
 * checks the code (npm run check), esbuild compiles and bundles it, Sass
 * compiles the stylesheets, and the site's own JSX runtime
 * (pages/jsx/jsx-runtime.ts) renders each page's TSX to HTML.
 *
 *   node scripts/build.ts            build once
 *   node scripts/build.ts --dev      build, serve on http://localhost:5173, rebuild on changes
 *   node scripts/build.ts --preview  serve the last build
 *
 * Pages live in pages/<name>/page.tsx and are written to <name>/index.html
 * (pages/index is the home page, pages/404 is 404.html). A page module
 * exports Page(), and optionally title and description. A canvas page also
 * has pages/<name>/client.ts, bundled and loaded as its only script.
 *
 * Set BASE_PATH (e.g. /spider-net/) to build for a sub-path; it defaults to /.
 */
import * as esbuild from 'esbuild';
import * as sass from 'sass';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const outDir = join(root, 'dist');
/** Where the page modules are bundled to for rendering; never published. */
const renderDir = join(root, 'node_modules', '.cache', 'site-render');
const devPort = 5173;
/** Browsers whose CSS needs are covered (e.g. -webkit- prefixes for Safari 14). */
const cssTargets = ['edge88', 'firefox78', 'chrome87', 'safari14'];

/** BASE_PATH with exactly one slash at each end. */
const basePath = `/${(process.env.BASE_PATH ?? '/').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');

interface SitePage {
  name: string;
  source: string;
  /** pages/<name>/client.ts, if the page has a canvas to drive. */
  client?: string;
  /** Output path under dist/, e.g. about/index.html. */
  output: string;
}

function findPages(): SitePage[] {
  const pagesDir = join(root, 'pages');
  return readdirSync(pagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(pagesDir, entry.name, 'page.tsx')))
    .map(({ name }) => {
      const client = join(pagesDir, name, 'client.ts');
      return {
        name,
        source: join(pagesDir, name, 'page.tsx'),
        client: existsSync(client) ? client : undefined,
        output: name === 'index' ? 'index.html' : name === '404' ? '404.html' : `${name}/index.html`,
      };
    });
}

/** Short content hash for cache-busting file names. */
function contentHash(content: string | Uint8Array) {
  return createHash('sha256').update(content).digest('hex').slice(0, 8);
}

/** The metafile of a build (always requested, via sharedOptions). */
function metafileOf(result: esbuild.BuildResult): esbuild.Metafile {
  if (!result.metafile)
    throw new Error('esbuild returned no metafile');
  return result.metafile;
}

/** Path from the project root with forward slashes, as esbuild's metafile writes them. */
function projectPath(file: string) {
  return relative(root, file).split(sep).join('/');
}

const sharedOptions: esbuild.BuildOptions = {
  absWorkingDir: root,
  bundle: true,
  format: 'esm',
  splitting: true,
  metafile: true,
  logLevel: 'warning',
  // CHECK_SHADERS: whether shaders' compile and link are checked (asking WebGL waits
  // for the driver to finish them): only while developing (--dev).
  define: { SITE_BASE_PATH: JSON.stringify(basePath), CHECK_SHADERS: JSON.stringify(process.argv[2] === '--dev') },
  // Media imported by pages: copied with a hashed name; the import is its URL.
  loader: { '.jpg': 'file', '.png': 'file', '.webp': 'file', '.mp4': 'file' },
  assetNames: 'assets/static/[name].[hash]',
  publicPath: basePath,
  // (.mjs: Verdant's package ships its modules so, each beside its .d.ts)
  resolveExtensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.css', '.json'],
};

/** `import text from './x.glsl?raw'`: the file's text. */
const rawTextPlugin: esbuild.Plugin = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.slice(0, -'?raw'.length)),
      namespace: 'raw-text',
    }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, (args) => ({
      contents: readFileSync(args.path, 'utf8'),
      loader: 'text',
      watchFiles: [args.path],
    }));
  },
};

/**
 * `import url from './x.wasm?url'`: the file copied as it is, under a hashed
 * name (assets/static/); the import is its URL (e.g. a worker's WebAssembly
 * module, which the worker fetches).
 */
const fileUrlPlugin: esbuild.Plugin = {
  name: 'file-url',
  setup(build) {
    build.onResolve({ filter: /\?url$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.slice(0, -'?url'.length)),
      namespace: 'file-url',
    }));
    build.onLoad({ filter: /.*/, namespace: 'file-url' }, (args) => {
      const bytes = readFileSync(args.path);
      const name = `assets/static/${basename(args.path, extname(args.path))}.${contentHash(bytes)}${extname(args.path)}`;
      mkdirSync(join(outDir, 'assets/static'), { recursive: true });
      writeFileSync(join(outDir, name), bytes);
      return { contents: `export default ${JSON.stringify(basePath + name)};`, loader: 'js', watchFiles: [args.path] };
    });
  },
};

/**
 * `import url from './x.ts?worker'`: x.ts bundled on its own (with what it
 * imports) as a classic worker script (`?moduleworker`: as an ES module, for
 * `new Worker(url, { type: 'module' })`), written to assets/workers/ under a
 * hashed name; the import is its URL, for `new Worker(url)`. A separate file,
 * so a big worker (e.g. Verdant's plant generator) only downloads when it's
 * started, not with the page's script.
 */
const workerPlugin: esbuild.Plugin = {
  name: 'worker',
  setup(build) {
    build.onResolve({ filter: /\?(module)?worker$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.replace(/\?(module)?worker$/, '')),
      namespace: 'worker',
      pluginData: { module: args.path.endsWith('?moduleworker') },
    }));
    build.onLoad({ filter: /.*/, namespace: 'worker' }, async (args) => {
      const result = await esbuild.build({
        entryPoints: [args.path],
        bundle: true,
        format: (args.pluginData as { module: boolean }).module ? 'esm' : 'iife',
        platform: 'browser',
        target: 'es2020',
        minify: true,
        write: false,
        metafile: true,
        logLevel: 'warning',
        resolveExtensions: sharedOptions.resolveExtensions,
        plugins: [rawTextPlugin, fileUrlPlugin],
      });
      const code = result.outputFiles[0].contents;
      const name = `assets/workers/${basename(args.path, extname(args.path))}.${contentHash(code)}.js`;
      mkdirSync(join(outDir, 'assets/workers'), { recursive: true });
      writeFileSync(join(outDir, name), code);
      return {
        contents: `export default ${JSON.stringify(basePath + name)};`,
        loader: 'js',
        watchFiles: Object.keys(result.metafile.inputs).map((input) => resolve(root, input)),
      };
    });
  },
};

/**
 * Stylesheet imports (`import './style.scss'`) in pages: kept in the build's
 * import graph as empty modules, so each page's stylesheets can be found
 * from the metafile and linked from its HTML.
 */
const stylesheetMarkerPlugin: esbuild.Plugin = {
  name: 'stylesheet-markers',
  setup(build) {
    build.onResolve({ filter: /\.s?css$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path),
      namespace: 'stylesheet',
    }));
    build.onLoad({ filter: /.*/, namespace: 'stylesheet' }, (args) => ({
      contents: '',
      loader: 'js',
      watchFiles: [args.path],
    }));
  },
};

/**
 * The stylesheets `entry` imports, directly or through other modules, in
 * the order they apply (each module's imports before the module itself).
 */
function stylesheetsImportedBy(metafile: esbuild.Metafile, entry: string): string[] {
  const found: string[] = [];
  const visited = new Set<string>();
  const visit = (input: string) => {
    if (visited.has(input))
      return;
    visited.add(input);
    if (input.startsWith('stylesheet:')) {
      found.push(input.slice('stylesheet:'.length));
      return;
    }
    for (const imported of metafile.inputs[input]?.imports ?? [])
      if (!imported.external)
        visit(imported.path);
  };
  visit(entry);
  return found;
}

/** Compiles each stylesheet once (Sass for .scss), minified, with a hashed name. Returns its URL. */
function createStylesheetWriter() {
  const urls = new Map<string, string>();
  return async (file: string) => {
    const existing = urls.get(file);
    if (existing)
      return existing;
    const source = extname(file) === '.scss' ? sass.compile(file).css : readFileSync(file, 'utf8');
    const { code } = await esbuild.transform(source, { loader: 'css', minify: true, target: cssTargets });
    const name = `assets/static/${basename(file, extname(file))}.${contentHash(code)}.css`;
    mkdirSync(join(outDir, 'assets/static'), { recursive: true });
    writeFileSync(join(outDir, name), code);
    const url = basePath + name;
    urls.set(file, url);
    return url;
  };
}

/**
 * licenses.txt: the licence of every npm package whose code is in the
 * browser scripts (e.g. gl-matrix, which is MIT and requires its notice to
 * travel with every copy), then the files in LICENSES/ for third-party code
 * and assets kept in this repo.
 */
function writeLicenses(clientMetafile: esbuild.Metafile | undefined) {
  const packageDirs = new Set<string>();
  for (const input of Object.keys(clientMetafile?.inputs ?? {})) {
    // (a package linked from a copy in src/, e.g. src/flowgraph/package, is bundled from there)
    const match = /^(.*?node_modules\/(?:@[^/]+\/)?[^/]+|src\/[^/]+\/package)\//.exec(input);
    if (match)
      packageDirs.add(join(root, match[1]));
  }
  // Each package once, by name and version (the site has two copies of Verdant's, which may be one release).
  const byPackage = new Map<string, string>();
  for (const dir of [...packageDirs].sort()) {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name: string, version: string, license?: string };
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `License: ${pkg.license ?? 'unknown'}`;
    byPackage.set(`${pkg.name}@${pkg.version}`, `${pkg.name}@${pkg.version}\n${'-'.repeat(40)}\n${text}\n`);
  }
  const sections = [...byPackage.values()];
  for (const file of readdirSync(join(root, 'LICENSES')).sort())
    sections.push(`${'-'.repeat(40)}\n${readFileSync(join(root, 'LICENSES', file), 'utf8').trim()}\n`);
  writeFileSync(join(outDir, 'licenses.txt'), `Third-party code included in this site's scripts.\n\n${sections.join('\n')}`);
}

/** Bundles the canvas pages' scripts for the browser. Returns each page's script URL. */
async function buildClientScripts(pages: SitePage[]) {
  const entryPoints = Object.fromEntries(pages.filter((p) => p.client).map((p) => [p.name, p.client as string]));
  if (!Object.keys(entryPoints).length)
    return { scripts: new Map<string, string>(), metafile: undefined };
  const result = await esbuild.build({
    ...sharedOptions,
    entryPoints,
    platform: 'browser',
    target: 'es2020',
    minify: true,
    outdir: outDir,
    entryNames: 'assets/entries/[name].[hash]',
    chunkNames: 'assets/chunks/chunk.[hash]',
    plugins: [rawTextPlugin, fileUrlPlugin, workerPlugin],
  });
  const metafile = metafileOf(result);
  const scripts = new Map<string, string>();
  for (const [output, info] of Object.entries(metafile.outputs)) {
    const page = pages.find((p) => p.client && info.entryPoint === projectPath(p.client));
    if (page)
      scripts.set(page.name, basePath + relative(outDir, join(root, output)).split(sep).join('/'));
  }
  return { scripts, metafile };
}

/**
 * The map editor's Roll20 Mod (src/map-editor/runtime/roll20.ts), which its
 * page offers for download as map-editor/LevelRuntime.js: one self-contained
 * script (Roll20's Mods can't import modules), readable rather than minified
 * so a GM can review what they install, headed by its source's own notes and
 * the licence of FlowGraph, whose interpreter it includes.
 */
async function buildRoll20Mod() {
  const source = join(root, 'src', 'map-editor', 'runtime', 'roll20.ts');
  const notes = /^(?:\/\/.*\n)+/.exec(readFileSync(source, 'utf8'))?.[0] ?? '';
  const copyright = /^Copyright .*$/m.exec(readFileSync(join(root, 'src', 'flowgraph', 'package', 'LICENSE'), 'utf8'))?.[0];
  const result = await esbuild.build({
    absWorkingDir: root,
    entryPoints: [source],
    bundle: true,
    format: 'iife',
    platform: 'neutral',
    target: 'es2019',
    minify: false,
    write: false,
    metafile: true,
    logLevel: 'warning',
    resolveExtensions: sharedOptions.resolveExtensions,
    banner: { js: `${notes}//\n// Includes FlowGraph (https://github.com/helpsl/FlowGraph), MIT licence. ${copyright ?? ''}`.trimEnd() },
  });
  // Roll20's sandbox has no DOM and no modules: nothing of the editor's (React) may come in.
  const strays = Object.keys(metafileOf(result).inputs).filter((input) => !input.startsWith('src/map-editor/') && !input.startsWith('src/flowgraph/package/'));
  if (strays.length)
    throw new Error(`The Roll20 Mod would include ${strays.join(', ')}`);
  mkdirSync(join(outDir, 'map-editor'), { recursive: true });
  writeFileSync(join(outDir, 'map-editor', 'LevelRuntime.js'), result.outputFiles[0].contents);
}

/**
 * Bundles the pages and the document template for Node, so they can be
 * rendered here. Media they import is written straight to dist/.
 */
async function buildPageModules(pages: SitePage[]) {
  const documentSource = join(root, 'pages', 'document.tsx');
  const result = await esbuild.build({
    ...sharedOptions,
    entryPoints: { document: documentSource, ...Object.fromEntries(pages.map((p) => [`page-${p.name}`, p.source])) },
    platform: 'node',
    // One self-contained file per page: with publicPath set for media URLs,
    // esbuild would also put it in front of imports between shared chunks.
    splitting: false,
    outdir: renderDir,
    entryNames: '[name]',
    write: false,
    plugins: [rawTextPlugin, stylesheetMarkerPlugin],
  });
  rmSync(renderDir, { recursive: true, force: true });
  for (const file of result.outputFiles) {
    // Media goes to the site; everything else is code to run for rendering.
    const fromRender = relative(renderDir, file.path);
    const target = fromRender.startsWith(`assets${sep}static${sep}`) ? join(outDir, fromRender) : file.path;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.contents);
  }
  return { metafile: metafileOf(result), documentSource };
}

interface DocumentModule {
  Document: (props: { title?: string, description?: string, stylesheets: string[], script?: string, children?: unknown }) => { text: string };
}
interface PageModule {
  Page: () => unknown;
  title?: string;
  description?: string;
}

async function build() {
  const startedAt = performance.now();
  const pages = findPages();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const [{ metafile, documentSource }, client] = await Promise.all([buildPageModules(pages), buildClientScripts(pages), buildRoll20Mod()]);

  // Modules are re-imported after every rebuild; the query makes Node load the new copy.
  const freshImport = async <Module>(file: string): Promise<Module> =>
    await import(`${pathToFileURL(file).href}?build=${Date.now()}`) as Module;
  const { Document } = await freshImport<DocumentModule>(join(renderDir, 'document.js'));
  const writeStylesheet = createStylesheetWriter();
  // The site-wide stylesheets (header, theme, motion) come after a page's own, as before.
  const sharedStylesheets = stylesheetsImportedBy(metafile, projectPath(documentSource));

  for (const page of pages) {
    const module = await freshImport<PageModule>(join(renderDir, `page-${page.name}.js`));
    const ownStylesheets = stylesheetsImportedBy(metafile, projectPath(page.source)).filter((s) => !sharedStylesheets.includes(s));
    const stylesheets = await Promise.all([...ownStylesheets, ...sharedStylesheets].map(writeStylesheet));
    const html = Document({
      title: module.title,
      description: module.description,
      stylesheets,
      script: client.scripts.get(page.name),
      children: module.Page(),
    }).text;
    mkdirSync(dirname(join(outDir, page.output)), { recursive: true });
    writeFileSync(join(outDir, page.output), html);
  }

  cpSync(join(root, 'public'), outDir, { recursive: true });
  writeLicenses(client.metafile);
  console.log(`Built ${pages.length} pages into dist/ for ${basePath} in ${Math.round(performance.now() - startedAt)} ms`);
}

const MimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp4': 'video/mp4',
};

/** Serves dist/ as GitHub Pages would: folders get index.html, missing files get 404.html. */
function serve() {
  createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    if (!path.startsWith(basePath)) {
      response.writeHead(302, { location: basePath }).end();
      return;
    }
    let file = resolve(outDir, `.${path.slice(basePath.length - 1)}`);
    if (!file.startsWith(outDir)) {
      response.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory())
      file = join(file, 'index.html');
    const found = existsSync(file);
    const served = found ? file : join(outDir, '404.html');
    response.writeHead(found ? 200 : 404, { 'content-type': MimeTypes[extname(served)] ?? 'application/octet-stream' });
    response.end(readFileSync(served));
  }).listen(devPort, () => console.log(`Serving dist/ at http://localhost:${devPort}${basePath}`));
}

/**
 * Rebuilds whenever pages, game code, public files or licences change.
 * Watches every folder rather than files: editors often save by replacing
 * a file, which a watcher on the old file would miss.
 */
function rebuildOnChanges() {
  let timer: NodeJS.Timeout | undefined;
  let building = Promise.resolve();
  const watched = new Map<string, FSWatcher>();
  const rebuildSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      watchAllFolders();
      building = building.then(build).catch((error: unknown) => console.error(error));
    }, 100);
  };
  const watchFolder = (dir: string) => {
    if (watched.has(dir))
      return;
    watched.set(dir, watch(dir, rebuildSoon));
    for (const entry of readdirSync(dir, { withFileTypes: true }))
      if (entry.isDirectory())
        watchFolder(join(dir, entry.name));
  };
  // Also picks up folders created since the last change.
  const watchAllFolders = () => {
    for (const [dir, watcher] of watched)
      if (!existsSync(dir)) {
        watcher.close();
        watched.delete(dir);
      }
    for (const dir of ['pages', 'src', 'public', 'LICENSES'])
      watchFolder(join(root, dir));
  };
  watchAllFolders();
}

const mode = process.argv[2];
if (mode === '--preview') {
  serve();
} else {
  await build();
  if (mode === '--dev') {
    rebuildOnChanges();
    serve();
  }
}
