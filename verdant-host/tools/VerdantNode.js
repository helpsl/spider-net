// Verdant's module and the host scripts in node, for the tools: the module, constants and
// presets of the Verdant page's copy (src/verdant-viewer/package/).
//
//   const V = require('./VerdantNode.js').load();
//   V.flat('oak', { ontogenyAge: 0.5 })   the preset's flat parameters, keys set on top
//   V.build(flat, hooks)                  { plant, templates (a Map by id) }
//   V.params, V.output, V.core            VerdantParams (with PRESET_PARAMS and PRESETS added),
//                                         VerdantOutput, the module (VerdantWasm.js:
//                                         generate, form, materials, packParams)
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

const host = path.join(__dirname, '..');
const packageDir = path.join(host, '..', 'src', 'verdant-viewer', 'package');
const SCRIPTS = ['VerdantParams.js', 'VerdantOutput.js', 'VerdantWasm.js'];

// {'environment.gravityMps2': 0, 'orders[1].leaf.sizeM': 0.2, ...} -> nested structs
function fromPaths(P, paths) {
  const params = {};
  for (const [key, given] of Object.entries(paths)) {
    const value = typeof given === 'string' && /^#[0-9a-fA-F]{6}$/.test(given) ? P.hexToRgb(given) : given;
    const parts = key.split('.');
    let at = params;
    for (let i = 0; i < parts.length - 1; i++) {
      const indexed = /^(\w+)\[(\d+)\]$/.exec(parts[i]);
      if (indexed) {
        const list = at[indexed[1]] || (at[indexed[1]] = []);
        const index = +indexed[2];
        while (list.length < index) list.push(null);
        at = list[index] || (list[index] = {});
      } else at = at[parts[i]] || (at[parts[i]] = {});
    }
    at[parts[parts.length - 1]] = value;
  }
  return params;
}
// Adds the example plants to VerdantParams: PRESET_PARAMS (each a ParamsPatch) and PRESETS (their flat form).
function addPresets(P) {
  const { order, presets } = JSON.parse(fs.readFileSync(path.join(packageDir, 'presets.json'), 'utf8'));
  P.PRESET_PARAMS = Object.fromEntries(order.map((name) => [name, fromPaths(P, presets[name])]));
  P.PRESETS = Object.fromEntries(order.map((name) => [name, P.paramsToFlat(P.PRESET_PARAMS[name])]));
}

function load() {
  const ctx = vm.createContext({ console, Math, Date, performance, WebAssembly, TextEncoder, atob });
  ctx.globalThis = ctx; ctx.self = ctx;
  ctx.VerdantConstants = Object.freeze(JSON.parse(fs.readFileSync(path.join(packageDir, 'VerdantConstants.json'), 'utf8')));
  for (const f of SCRIPTS) vm.runInContext(fs.readFileSync(path.join(host, f), 'utf8'), ctx, { filename: f });
  const bytes = fs.readFileSync(path.join(packageDir, 'verdant-core.wasm'));
  const P = ctx.VerdantParams, core = ctx.VerdantWasm.loadSync(bytes);
  addPresets(P);
  /** the preset's flat parameters with `over` on top @param {string} name @param {Record<string, unknown>} [over] */
  const flat = (name, over) => {
    if (!P.PRESET_PARAMS[name]) throw new Error('no preset ' + name + '; presets: ' + Object.keys(P.PRESET_PARAMS).join(' '));
    return { ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, P.PRESET_PARAMS[name])), ...(over || {}) };
  };
  const build = (f, hooks) => {
    const { plant, templates } = core.generate(f, new Set(), hooks);
    return { plant, templates: new Map(templates.map((t) => [t.id, t])) };
  };
  // (VerdantMesh.js finds it here, as on the page)
  globalThis.VerdantOutput = ctx.VerdantOutput;
  return { params: P, output: ctx.VerdantOutput, core, flat, build, presets: Object.keys(P.PRESET_PARAMS), bytes };
}

// command-line "k=v" pairs as an object; values parsed as JSON where they parse
function overrides(list) {
  const o = {};
  for (const kv of list) {
    const i = kv.indexOf('=');
    const k = kv.slice(0, i), v = kv.slice(i + 1);
    try { o[k] = JSON.parse(v); } catch { o[k] = v; }
  }
  return o;
}

module.exports = { load, overrides, addPresets, packageDir };
