/**
 * Refreshes src/verdant/VerdantCore.js, this site's copy of Verdant's plant
 * generator, from Verdant's published page (https://helpsl.github.io/Verdant/).
 *
 * Verdant is a single HTML page; its script's sections 1-4 are the
 * generator (PRNG, mesh buffer, light field, defaults and presets, and
 * generatePlant), with no page or DOM dependencies. This takes those
 * sections, applies the small patches below, and exports what the site uses.
 *
 *   node scripts/update-verdant.ts              fetch the published page
 *   node scripts/update-verdant.ts page.html    use a saved copy
 */
import { readFile, writeFile } from 'node:fs/promises';

const PageUrl = 'https://helpsl.github.io/Verdant/';
const Output = new URL('../src/verdant/VerdantCore.js', import.meta.url);

const page = process.argv[2] ? await readFile(process.argv[2], 'utf8') : await (await fetch(PageUrl)).text();
// Line endings vary (Verdant's page uses CRLF); work in LF.
const lines = page.split(/\r?\n/);
// A section's title: "// N. ..." just under a "// ====" rule (other comments start "// N. " too).
const sectionStart = (n: number) => lines.findIndex((line, i) =>
  line.trim().startsWith(`// ${n}. `) && (lines[i - 1] ?? '').trim().startsWith('// ===='));
const first = sectionStart(1), afterLast = sectionStart(5);
if (first < 0 || afterLast < 0)
  throw new Error("Couldn't find the generator's sections (1-4) in Verdant's page");
// From the rule above section 1's title to the rule above section 5's.
let core = lines.slice(first - 1, afterLast - 1).join('\n');

/** Patches: each must apply exactly once, or the page has changed and they need a look. */
const patches: [string, string, string][] = [
  [
    'bladeLod for every blade (Verdant only uses it for leaf templates): cfg.bladeLod picks the level',
    '      let bladeLod = 0;\n',
    '      let bladeLod = cfg.bladeLod || 0;   // spider-net: cfg.bladeLod sets every blade\'s level of detail\n',
  ],
  [
    'restore cfg.bladeLod, not 0, after building templates',
    '          bladeLod = 0;\n          ids.push(leafSets.length);',
    '          bladeLod = cfg.bladeLod || 0;\n          ids.push(leafSets.length);',
  ],
];
for (const [what, from, to] of patches) {
  const count = core.split(from).length - 1;
  if (count !== 1)
    throw new Error(`Patch "${what}" matched ${count} times; Verdant's code has changed`);
  core = core.replace(from, to);
}

const header = `// Verdant's plant generator, copied from ${PageUrl}
// (its page script's sections 1-4) by scripts/update-verdant.ts, with small
// patches listed there. Don't edit this file: change Verdant, then rerun the
// script. Fetched ${new Date().toISOString().slice(0, 10)}.
// @ts-nocheck
`;
await writeFile(Output, `${header}\n${core}\n\nexport { generatePlant, expandLeafInstances, DEFAULTS, PRESETS, MeshBuf };\n`);
console.log(`Wrote ${Output.pathname}: ${core.split('\n').length} lines`);
