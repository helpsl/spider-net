// Verdant's src/verdant-wasm.js, copied from Verdant f8316e5 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// @ts-check
// The C++ core (cpp/, built as cpp/build/verdant-core.wasm) as the worker's generator:
// the flat parameters packed for it (cpp/js/params-pack.js packParams), the plant grown
// and packed there (cpp/src/pack.cpp, src/verdant-output.js's packPlant in C++), and its
// output read back off the module's tape into the API's PlantOutput and Templates. What
// this side adds: each template's content id and the plant's key (VerdantOutput's
// templateId and plantKey: the same strings), the templates the receiver already holds
// left out, and the build's time (stats.ms).
//
//   const gen = await VerdantWasm.load(bytesOrResponse);
//   const { plant, templates, transfer } = gen.generate(flat, sent, { onPass, onClusterPool });
//   gen.adoptPool(key, bytes);   // a pool onClusterPool gave, into this module
'use strict';

((root) => {
  // the tape's ops and typed arrays (cpp/src/tape.hpp)
  const NUL = 0, FALSE_ = 1, TRUE_ = 2, UNDEF = 3, NUM = 4, STR = 5, ARR = 6, OBJ = 7, NUMS = 8, BUF = 9, CAT = 10;
  const TYPES = [Float32Array, Uint8Array, Uint16Array, Int16Array, Uint32Array, Int8Array, Float64Array];

  const hex8 = (/** @type {number} */ v) => (v >>> 0).toString(16).padStart(8, '0');
  /** The module's imports: what it says while it grows, to the hooks of the build running
   * (set by generate) @returns {{ env: Record<string, Function>, bind: (W: any) => void, hooks: { current: any } }} */
  function imports() {
    /** @type {any} */ let W = null;
    const hooks = { current: /** @type {any} */ (null) };
    const env = {
      /** @param {number} p @param {number} n @param {number} f */
      vd_on_pass(p, n, f) {
        const h = hooks.current;
        if (h && h.onPass) h.onPass(String.fromCharCode.apply(null, /** @type {any} */ (new Uint8Array(W.memory.buffer, p, n))), f);
      },
      /** @param {number} lo @param {number} hi @param {number} p @param {number} n */
      vd_on_cluster_pool(lo, hi, p, n) {
        const h = hooks.current;
        if (h && h.onClusterPool) h.onClusterPool('wasm:' + hex8(hi) + hex8(lo), W.memory.buffer.slice(p, p + n));
      }
    };
    return { env, bind: (w) => { W = w; }, hooks };
  }

  /** @param {WebAssembly.Instance} inst @param {ReturnType<typeof imports>} im */
  function wrap(inst, im) {
    const W = /** @type {any} */ (inst.exports);
    im.bind(W);
    if (W._initialize) W._initialize();
    const u32 = () => new Uint32Array(W.memory.buffer);
    const scratch = W.vd_alloc(12);

    /** The tape as values (the module's memory copied out) */
    function readTape() {
      let p = W.vd_tape_ops(scratch);
      const ops = new Float64Array(W.memory.buffer, p, u32()[scratch >> 2]).slice();
      p = W.vd_tape_chars(scratch);
      const chars = new Uint8Array(W.memory.buffer, p, u32()[scratch >> 2]).slice();
      const nb = W.vd_tape_bufs(), bufs = new Array(nb);
      for (let i = 0; i < nb; i++) {
        p = W.vd_tape_buf(i, scratch, scratch + 4);
        const m = u32(), T = TYPES[m[scratch >> 2]], count = m[(scratch >> 2) + 1];
        bufs[i] = new T(W.memory.buffer.slice(p, p + count * T.BYTES_PER_ELEMENT));
      }
      W.vd_tape_free();
      /** @type {Map<number, string>} */
      const strs = new Map();
      const str = (/** @type {number} */ off, /** @type {number} */ len) => {
        const k = off * 4096 + len;
        let s = strs.get(k);
        if (s === undefined) { s = String.fromCharCode.apply(null, /** @type {any} */ (chars.subarray(off, off + len))); strs.set(k, s); }
        return s;
      };
      let i = 0;
      /** @returns {any} */
      const value = () => {
        const op = ops[i++];
        switch (op) {
          case NUL: return null;
          case FALSE_: return false;
          case TRUE_: return true;
          case UNDEF: return undefined;
          case NUM: return ops[i++];
          case STR: { const s = str(ops[i], ops[i + 1]); i += 2; return s; }
          case ARR: { const n = ops[i++], a = new Array(n); for (let k = 0; k < n; k++) a[k] = value(); return a; }
          case OBJ: {
            const n = ops[i++], o = /** @type {Record<string, any>} */ ({});
            for (let k = 0; k < n; k++) {
              const key = str(ops[i], ops[i + 1]); i += 2;
              let v;
              try { v = value(); } catch (err) { if (err instanceof Error) err.message += ' < ' + key; throw err; }
              if (v !== undefined) o[key] = v;
            }
            return o;
          }
          case NUMS: { const n = ops[i++], a = Array.from(ops.subarray(i, i + n)); i += n; return a; }
          case BUF: return bufs[ops[i++]];
          case CAT: { const n = ops[i++]; let s = ''; for (let k = 0; k < n; k++) s += String(value()); return s; }
          default: throw new Error('Verdant wasm: bad tape op ' + op + ' at ' + (i - 1));
        }
      };
      const v = value();
      if (i !== ops.length) throw new Error('Verdant wasm: tape not read to its end');
      return v;
    }

    /** @param {unknown} v @param {Set<ArrayBuffer>} out */
    const buffersOf = (v, out) => {
      if (ArrayBuffer.isView(v)) out.add(/** @type {ArrayBuffer} */ (v.buffer));
      else if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') buffersOf(x, out); }
      else if (v && typeof v === 'object') for (const x of Object.values(v)) if (x && typeof x === 'object') buffersOf(x, out);
    };

    /**
     * The plant from the flat parameters, as api/verdant.d.ts describes it: the plant,
     * the templates `sent` doesn't hold yet (added to it), the buffers to transfer.
     * @param {Record<string, unknown>} flat
     * @param {Set<string>} sent
     * @param {{ onPass?: (pass: string, fraction: number) => void, onClusterPool?: (key: string, pool: ArrayBuffer) => void }} [hooks]
     *   each pass as it starts; each twig-cluster pool baked (adoptPool takes it back)
     * @returns {{ plant: import('../api/verdant').PlantOutput, templates: import('../api/verdant').Template[], transfer: ArrayBuffer[] }}
     */
    function generate(flat, sent, hooks) {
      const output = root.VerdantOutput, packParams = root.packParams;
      const t0 = Date.now();
      const packed = packParams(flat);
      const p = W.vd_alloc(packed.byteLength);
      new Float64Array(W.memory.buffer, p, packed.length).set(packed);
      im.hooks.current = hooks || null;
      let e;
      try { e = W.vd_generate(p, packed.length); } finally { im.hooks.current = null; W.vd_free(p); }
      if (e) throw new Error('Verdant wasm: the parameters were not read (' + e + ')');
      const out = readTape();
      const ms = Date.now() - t0;
      // each template's id (its content's), then the plant's sets by id
      const ids = out.templates.map((/** @type {any} */ t) => output.templateId(t));
      /** @type {import('../api/verdant').Template[]} */
      const templates = [];
      out.templates.forEach((/** @type {any} */ t, /** @type {number} */ k) => {
        const id = ids[k];
        if (sent.has(id)) return;
        sent.add(id);
        templates.push({ id, ...t });
      });
      const plant0 = out.plant;
      for (const s of plant0.instanceSets) s.template = ids[s.template];
      plant0.stats.ms = ms;
      /** @type {import('../api/verdant').PlantOutput} */
      const plant = { key: output.plantKey(flat, root.VerdantParams.VIEW_ONLY, W.vd_build_version()), ...plant0 };
      const transfer = new Set();
      buffersOf(plant, transfer);
      buffersOf(templates, transfer);
      return { plant, templates, transfer: [...transfer] };
    }
    /** A pool onClusterPool gave (this module's or another's), kept for the builds that
     * need it. @param {string} key @param {ArrayBuffer | ArrayBufferView} pool @returns {boolean} taken */
    function adoptPool(key, pool) {
      const m = /^wasm:([0-9a-f]{8})([0-9a-f]{8})$/.exec(key);
      if (!m) return false;
      const b = ArrayBuffer.isView(pool) ? new Uint8Array(pool.buffer, pool.byteOffset, pool.byteLength) : new Uint8Array(pool);
      const p = W.vd_alloc(b.length);
      new Uint8Array(W.memory.buffer, p, b.length).set(b);
      const ok = W.vd_adopt_pool(parseInt(m[2], 16), parseInt(m[1], 16), p, b.length);
      W.vd_free(p);
      return !!ok;
    }
    /** bytes into the module's memory: their address (vd_free it) @param {Uint8Array | Float64Array} b */
    const put = (b) => {
      const p = W.vd_alloc(b.byteLength);
      new Uint8Array(W.memory.buffer, p, b.byteLength).set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      return p;
    };
    /**
     * A RecordedOrganSet's form (its bytes) held by the module, to evaluate at any age
     * fraction x: its mesh (evalOrganSet) and, for what the page's shaders draw, its leaves
     * on axes or crown fronds as BladeOrganSets / FrondOrganSets with their rows at x. The
     * rows a place gives are the module's memory: read them before the next call. Null if
     * the bytes are another build's.
     * @param {Uint8Array} bytes
     */
    function form(bytes) {
      const p = put(bytes);
      const h = W.vd_form_load(p, bytes.byteLength);
      W.vd_free(p);
      if (!h) return null;
      let freed = false;
      return {
        /** its mesh at x, as a MeshStream @param {number} x */
        evaluate: (x) => (W.vd_form_eval(h, x) ? readTape() : null),
        /** its leaves as one BladeOrganSet, or null when the organ shader can't draw them */
        axis: () => (W.vd_form_axis(h) ? readTape() : null),
        /** the rows (44 floats each) of the leaves living at x @param {number} x */
        axisPlace: (x) => {
          const p = W.vd_form_axis_place(h, x, scratch), n = u32()[scratch >> 2];
          return new Float32Array(W.memory.buffer, p, n * 44);
        },
        /** its fronds as FrondOrganSets (one per layout), or null when the frond shader can't draw them */
        crown: () => (W.vd_form_crown(h) ? readTape() : null),
        /** group g's fronds' rows at x (20 floats each) @param {number} g @param {number} x @param {number} count */
        crownPlace: (g, x, count) => new Float32Array(W.memory.buffer, W.vd_form_crown_place(h, g, x), count * 20),
        free: () => { if (!freed) W.vd_form_free(h); freed = true; }
      };
    }
    /** PlantOutput.materials of these flat parameters @param {Record<string, unknown>} flat */
    function materials(flat) {
      const packed = root.packParams(flat), p = put(packed);
      const e = W.vd_materials(p, packed.length);
      W.vd_free(p);
      if (e) throw new Error('Verdant wasm: the parameters were not read (' + e + ')');
      return readTape();
    }
    return { generate, adoptPool, form, materials, exports: W };
  }

  /** The module from its bytes (or a fetch Response of them).
   * @param {BufferSource | Response | Promise<Response>} src */
  async function load(src) {
    const s = await src;
    const mod = typeof Response !== 'undefined' && s instanceof Response ? await WebAssembly.compile(await s.arrayBuffer()) : await WebAssembly.compile(/** @type {BufferSource} */ (s));
    const im = imports();
    return wrap(await WebAssembly.instantiate(mod, { env: im.env }), im);
  }
  /** The module, synchronously, from its bytes @param {BufferSource} bytes */
  const loadSync = (bytes) => { const im = imports(); return wrap(new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: im.env }), im); };

  root.VerdantWasm = { load, loadSync };
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this));
