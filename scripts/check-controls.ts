/**
 * Checks the Verdant page's sliders against the generator's documented ranges: each
 * range control in src/verdant-viewer/Controls.ts that sets a parameter spans exactly the
 * `Range a .. b` its parameter documents (package/VerdantFlatParams.d.ts), so the page can
 * reach every value the generator takes and none it does not.
 *
 *   node scripts/check-controls.ts
 */
import { readFile } from 'node:fs/promises';

const Viewer = 'src/verdant-viewer/';
const Control = /\{ type: 'range', k: '(\w+)', .*?\bmin: (-?\d+(?:\.\d+)?), max: (-?\d+(?:\.\d+)?),/g;
const Documented = /\/\*\*((?:[^*]|\*(?!\/))*?)Range (-?\d+(?:\.\d+)?) \.\. (-?\d+(?:\.\d+)?)\.(?:[^*]|\*(?!\/))*\*\/\s*(\w+)\??:/g;

const controls = await readFile(Viewer + 'Controls.ts', 'utf8');
const declared = await readFile(Viewer + 'package/VerdantFlatParams.d.ts', 'utf8');
const ranges = new Map<string, [number, number]>();
for (const match of declared.matchAll(Documented)) ranges.set(match[4], [Number(match[2]), Number(match[3])]);

let checked = 0;
const faults: string[] = [];
for (const match of controls.matchAll(Control)) {
  const [, key, min, max] = match;
  const range = ranges.get(key);
  if (!range) continue;    // (a control of the page's own, or a parameter with no documented range)
  checked++;
  if (range[0] !== Number(min) || range[1] !== Number(max))
    faults.push(`${key}: its control spans ${min} .. ${max}, its documented Range is ${range[0]} .. ${range[1]}`);
}
for (const fault of faults) console.error(fault);
if (faults.length || !checked) {
  console.error(checked ? `${faults.length} of ${checked} controls differ from their documented ranges` : 'no controls found to check');
  process.exit(1);
}
console.log(`controls OK: ${checked} sliders span their parameters' documented ranges`);
