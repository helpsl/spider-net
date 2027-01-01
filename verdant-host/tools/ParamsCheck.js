// node verdant-host/tools/ParamsCheck.js: checks the parameters' flat form (VerdantParams.js)
// against Verdant's own (src/verdant-viewer/package: its module, PlantParams.d.ts, presets).
//
// The module: its defaults (Defaults()) are DEFAULTS, key for key, and it reads DEFAULTS as
// it reads no parameters at all; a colour survives the trip through linear RGB.
// The types: DEFAULT_PARAMS complete against PlantParams.d.ts's VerdantPlantParams, every
// preset a VerdantPreset; DEFAULTS complete against VerdantFlatParams.d.ts, and every
// preset's flat form. Every key known, every value of its type (enum names, colours,
// numbers or null where auto is allowed): a throwaway TypeScript file of the values (in the
// OS temp folder), run through tsc.
// The documented ranges: a field's "Range a .. b" holds DEFAULTS and every preset's value,
// each perOrder entry too; the two d.ts files state the same range and the same default,
// DEFAULTS' own.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { load, packageDir } = require('./VerdantNode.js');
const host = path.join(__dirname, '..');
const API_TYPES = path.join(packageDir, 'PlantParams.d.ts'), FLAT_TYPES = path.join(host, 'VerdantFlatParams.d.ts');
load().then((V) => {
const P = V.params;
const { DEFAULTS, PRESETS, DEFAULT_PARAMS, PRESET_PARAMS, VIEW_ONLY: VIEW } = P;
const defaults = { ...DEFAULTS };
for (const k of VIEW) delete defaults[k];

// the module's parameters are the flat form's
const fault = (text) => { console.error(text); process.exitCode = 1; };
try {
  // the module's own defaults (Defaults(): every parameter, nested) in the flat form
  const own = P.paramsToFlat(V.core.defaults()), keys = Object.keys(defaults).filter((k) => k !== 'perOrder');
  const missing = keys.filter((k) => !(k in own)), extra = Object.keys(own).filter((k) => k !== 'perOrder' && !(k in defaults));
  // (a list, environment.lights or the primitives and halfSpaces, by its content)
  const same = (a, b) => Object.is(a, b) || (Array.isArray(a) && JSON.stringify(a) === JSON.stringify(b));
  const differ = keys.filter((k) => k in own && !same(own[k], defaults[k]));
  if (missing.length || extra.length)
    fault('the module has ' + Object.keys(own).filter((k) => k !== 'perOrder').length + ' parameters, VerdantParams.js DEFAULTS ' + keys.length + (missing.length ? '; not the module\'s: ' + missing.join(', ') : '') + (extra.length ? '; not in DEFAULTS: ' + extra.join(', ') : ''));
  else if (differ.length)
    fault("VerdantParams.js DEFAULTS are not the module's defaults (Verdant's api/PlantParams.vdef): " + differ.map((k) => k + ' ' + JSON.stringify(defaults[k]) + ' / ' + JSON.stringify(own[k])).join(', '));
  else console.log("module OK: DEFAULTS' " + keys.length + " keys are the module's parameters, with its defaults");
  // and it reads the flat form's structs: the same plant (its key) from DEFAULTS as from nothing
  const keyOf = (params) => V.core.generate(params, false).plant.key;
  if (keyOf(P.flatToParams(defaults)) !== keyOf({}))
    fault('the module reads DEFAULTS (as structs) otherwise than its own defaults');
} catch (e) { fault('the module does not read the flat form: ' + (e instanceof Error ? e.message : e)); }
for (let level = 0; level < 256; level++) {
  const hex = '#' + level.toString(16).padStart(2, '0').repeat(3);
  if (P.rgbToHex(P.hexToRgb(hex)) !== hex) fault('colour ' + hex + ' does not survive linear RGB');
}

// the converter's enum members (VerdantParams.js) are the d.ts unions
const dts = fs.readFileSync(API_TYPES, 'utf8');
for (const [name, members] of Object.entries(P.PARAM_ENUMS)) {
  const m = new RegExp('export type ' + name + ' = ([^;]+);').exec(dts);
  const want = m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
  if (want.join() !== members.join()) { console.error('VerdantParams.js ENUMS.' + name + ' differs from PlantParams.d.ts: ' + members.join(', ') + ' / ' + want.join(', ')); process.exitCode = 1; }
}

let rangeFaults = 0;
const rangeFault = (text) => { console.error(text); rangeFaults++; process.exitCode = 1; };
// a d.ts file's fields with their doc comments: { interface: { field: { doc, type } } }
function fieldDocs(file) {
  const interfaces = {};
  let fields = null, doc = '', inDoc = false;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const opens = /^export interface (\w+) \{/.exec(line), field = /^  (\w+)\??: ([^;]+);/.exec(line), docStarts = /^\s*\/\*\*/.test(line);
    if (opens) { fields = interfaces[opens[1]] = {}; doc = ''; }
    else if (/^\}/.test(line)) fields = null;
    else if (!fields) continue;
    else if (inDoc || docStarts) {
      doc = (docStarts ? '' : doc + ' ') + line.replace(/^\s*(\/\*\*|\*(?!\/))\s?/, '').replace(/\s*\*\/\s*$/, '');
      inDoc = !line.includes('*/');
    } else if (field) { fields[field[1]] = { doc, type: field[2] }; doc = ''; }
  }
  return interfaces;
}
const apiDocs = fieldDocs(API_TYPES), flatDocs = fieldDocs(FLAT_TYPES).FlatParams;
// the doc of the struct field a flat key maps to
function apiDocOf(key) {
  let node = P.flatToParams({ [key]: DEFAULTS[key] }), fields = apiDocs.VerdantPlantParams, field = null;
  while (node !== null && typeof node === 'object' && !Array.isArray(node)) {
    const name = Object.keys(node)[0];
    if (name === 'orders') { node = node.orders[0]; fields = apiDocs.VerdantOrderParams; continue; }
    field = fields && fields[name];
    if (!field) return '';
    node = node[name]; fields = apiDocs[field.type.replace(' | null', '')];
  }
  return field ? field.doc : '';
}
const RANGE = /Range (-?\d+(?:\.\d+)?) \.\. (-?\d+(?:\.\d+)?)/, DEFAULT = /Default (null|-?\d+(?:\.\d+)?)/;
const rangeIn = (doc) => { const m = RANGE.exec(doc); return m ? [+m[1], +m[2]] : null; };
const ROUNDING = 1e-9;
let rangeCount = 0;
for (const key of Object.keys(defaults)) {
  if (key === 'perOrder') continue;
  const values = [['DEFAULTS', DEFAULTS[key]]];
  for (const [name, preset] of Object.entries(PRESETS)) {
    values.push([name, preset[key]]);
    (preset.perOrder || []).forEach((order, k) => { if (order) values.push([name + ' perOrder[' + k + ']', order[key]]); });
  }
  const outside = (range) => values.filter(([, v]) => typeof v === 'number' && (v < range[0] - ROUNDING || v > range[1] + ROUNDING)).map(([who, v]) => who + ' ' + v).join(', ');
  const docs = [['PlantParams.d.ts', apiDocOf(key)], ['VerdantFlatParams.d.ts', flatDocs[key] ? flatDocs[key].doc : '']];
  const ranges = docs.map(([, doc]) => rangeIn(doc));
  docs.forEach(([file, doc], i) => {
    const stated = DEFAULT.exec(doc);
    if (stated && (stated[1] === 'null' ? null : +stated[1]) !== DEFAULTS[key]) rangeFault(key + ': ' + file + ' says Default ' + stated[1] + ', DEFAULTS has ' + DEFAULTS[key]);
    if (!ranges[i]) return;
    rangeCount++;
    if (outside(ranges[i])) rangeFault(key + ': outside ' + file + "'s Range " + ranges[i].join(' .. ') + ': ' + outside(ranges[i]));
  });
  const chromaStated = /When green is its largest channel: red (\S+) \.\. (\S+) and blue (\S+) \.\. (\S+) of the green\./.exec(docs[0][1]);
  if (P.COLOUR_RANGES[key] && String(P.COLOUR_RANGES[key][2] || '') !== (chromaStated ? chromaStated.slice(1).map(Number).join() : '')) rangeFault(key + ': COLOUR_RANGES chroma ' + (P.COLOUR_RANGES[key][2] || 'none') + ', PlantParams.d.ts ' + (chromaStated ? chromaStated.slice(1).join(', ') : 'none'));
  if (P.COLOUR_RANGES[key] && (!ranges[0] || P.COLOUR_RANGES[key].slice(0, 2).join() !== ranges[0].join())) rangeFault(key + ': COLOUR_RANGES ' + P.COLOUR_RANGES[key].join(' .. ') + ', PlantParams.d.ts ' + (ranges[0] ? ranges[0].join(' .. ') : 'none'));
  if (ranges[0] && ranges[1] && ranges[0].join() !== ranges[1].join()) rangeFault(key + ': Range ' + ranges[0].join(' .. ') + ' in ' + docs[0][0] + ', ' + ranges[1].join(' .. ') + ' in ' + docs[1][0]);
}
if (!rangeFaults) console.log('ranges OK: the defaults and presets lie within the ' + rangeCount + ' documented ranges');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verdant-params-'));
const api = API_TYPES.replace(/\.d\.ts$/, '').replace(/\\/g, '/');
const flat = FLAT_TYPES.replace(/\.d\.ts$/, '').replace(/\\/g, '/');
const J = (v) => JSON.stringify(v, null, 1);
const src = `import type { VerdantPlantParams, VerdantPreset } from '${api}';
import type { FlatParams, FlatPreset } from '${flat}';
export const defaults: VerdantPlantParams = ${J(DEFAULT_PARAMS)};
export const presets: { [name: string]: VerdantPreset } = ${J(PRESET_PARAMS)};
export const flatDefaults: FlatParams = ${J(defaults)};
export const flatPresets: { [name: string]: FlatPreset } = ${J(PRESETS)};
`;
fs.writeFileSync(path.join(dir, 'values.ts'), src);
const tsc = path.join(host, '..', 'node_modules', '.bin', 'tsc');
try {
  fs.writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { noEmit: true, strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', types: [], lib: ['es2022'] },
    files: ['values.ts'],
  }));
  execFileSync(tsc, ['-p', dir], { stdio: 'pipe' });
  console.log('parameters OK: the defaults and ' + Object.keys(PRESET_PARAMS).length + ' presets fit PlantParams.d.ts (and their flat form, '
    + Object.keys(defaults).length + ' keys, VerdantFlatParams.d.ts)');
} catch (e) {
  // map line numbers back to the key they belong to
  const lines = src.split('\n');
  const out = String(e.stdout || '') + String(e.stderr || '');
  for (const l of out.split('\n')) {
    const m = l.match(/values\.ts\((\d+),\d+\): (.*)/);
    if (!m) { if (l.trim()) console.error(l); continue; }
    let i = +m[1] - 1, preset = '';
    for (let j = i; j >= 0; j--) { const p = lines[j].match(/^ "(\w+)": \{/); if (p && !preset) preset = p[1]; const d = lines[j].match(/^export const (\w+)/); if (d) { preset = preset ? d[1] + '.' + preset : d[1]; break; } }
    console.error(preset + ': ' + lines[i].trim() + '  ' + m[2]);
  }
  process.exitCode = 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
});
