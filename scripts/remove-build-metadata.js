// Runs after `vite build` (npm's postbuild). Removes the files vite-plugin-ssr
// leaves in dist/client for a server to read: the asset manifest, its own
// settings, the router entry scripts, and empty asset-extraction stubs. This
// site has no server and no page loads them, so dist/client is left holding only the static site.
// Fails if any page does refer to one, rather than breaking that page.
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join, relative } from "node:path";

const outputDir = "dist/client";
const isBuildMetadata = (path) =>
  path === "manifest.json" ||
  path === "vite-plugin-ssr.json" ||
  /^assets\/entries\/entry-(client|server)-routing\.[\w-]+\.js$/.test(path) ||
  /^assets\/entries\/[\w-]+\.page\.server\.extractAssets\.[\w-]+\.js$/.test(path);

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]);
}

const files = listFiles(outputDir).map((file) => relative(outputDir, file).replaceAll("\\", "/"));
const metadata = files.filter(isBuildMetadata);
const pageText = files
  .filter((file) => !isBuildMetadata(file) && /\.(html|js|css)$/.test(file))
  .map((file) => readFileSync(join(outputDir, file), "utf8"))
  .join("\n");

for (const file of metadata) {
  const name = file.split("/").pop();
  if (pageText.includes(name))
    throw new Error(`${file} is referenced by the site, so it can't be removed`);
}
for (const file of metadata)
  rmSync(join(outputDir, file));
console.log(`Removed ${metadata.length} build metadata files from ${outputDir}: ${metadata.join(", ")}`);
