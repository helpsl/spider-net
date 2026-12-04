// Verdant's src/VerdantWasm.js, copied from Verdant e854ae1 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// @ts-check
// The C++ core (cpp/, built as cpp/build/verdant-core.wasm) as the worker's generator:
// the flat parameters packed for it (cpp/build/generated/js/ParamsPack.js packParams), the plant grown
// and packed there (cpp/src/Pack.cpp, src/VerdantOutput.js's packPlant in C++), and its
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
  const { TapeOp, BufferType, DecodeError } = VerdantConstants;
  const TYPED_ARRAY_OF_BUFFER_TYPE = {
    [BufferType.F32]: Float32Array, [BufferType.U8]: Uint8Array, [BufferType.U16]: Uint16Array, [BufferType.I16]: Int16Array,
    [BufferType.U32]: Uint32Array, [BufferType.I8]: Int8Array, [BufferType.F64]: Float64Array
  };
  /** @param {number} decodeError */
  function parametersNotReadError(decodeError) {
    const name = Object.entries(DecodeError).find(([, value]) => value === decodeError)?.[0] ?? String(decodeError);
    return new Error('Verdant wasm: the parameters were not read (' + name + ')');
  }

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
      const opsPointer = W.vd_tape_ops(scratch);
      const ops = new Float64Array(W.memory.buffer, opsPointer, u32()[scratch >> 2]).slice();
      const charsPointer = W.vd_tape_chars(scratch);
      const chars = new Uint8Array(W.memory.buffer, charsPointer, u32()[scratch >> 2]).slice();
      /** @type {ArrayBufferView[]} */
      const buffers = [];
      for (let index = 0, bufferCount = W.vd_tape_bufs(); index < bufferCount; index++) {
        const bytesPointer = W.vd_tape_buf(index, scratch, scratch + 4);
        const words = u32(), type = /** @type {import('../cpp/build/generated/api/VerdantConstants').BufferType} */ (words[scratch >> 2]), count = words[(scratch >> 2) + 1];
        const TypedArray = TYPED_ARRAY_OF_BUFFER_TYPE[type];
        buffers.push(new TypedArray(W.memory.buffer.slice(bytesPointer, bytesPointer + count * TypedArray.BYTES_PER_ELEMENT)));
      }
      W.vd_tape_free();

      /** @type {Map<number, string>} */
      const stringsByPlace = new Map();
      const readString = (/** @type {number} */ offset, /** @type {number} */ length) => {
        const place = offset * 4096 + length;
        let text = stringsByPlace.get(place);
        if (text === undefined) {
          text = String.fromCharCode.apply(null, /** @type {any} */ (chars.subarray(offset, offset + length)));
          stringsByPlace.set(place, text);
        }
        return text;
      };
      let cursor = 0;
      const nextOperand = () => ops[cursor++];
      const nextString = () => { const text = readString(ops[cursor], ops[cursor + 1]); cursor += 2; return text; };
      /** @returns {any} */
      const readValue = () => {
        const op = nextOperand();
        switch (op) {
          case TapeOp.Null: return null;
          case TapeOp.False: return false;
          case TapeOp.True: return true;
          case TapeOp.Undefined: return undefined;
          case TapeOp.Number: return nextOperand();
          case TapeOp.String: return nextString();
          case TapeOp.Array: return Array.from({ length: nextOperand() }, readValue);
          case TapeOp.Object: {
            const object = /** @type {Record<string, any>} */ ({});
            for (let remaining = nextOperand(); remaining > 0; remaining--) {
              const key = nextString();
              let value;
              try { value = readValue(); } catch (err) { if (err instanceof Error) err.message += ' < ' + key; throw err; }
              if (value !== undefined) object[key] = value;
            }
            return object;
          }
          case TapeOp.Numbers: { const count = nextOperand(), numbers = Array.from(ops.subarray(cursor, cursor + count)); cursor += count; return numbers; }
          case TapeOp.Buffer: return buffers[nextOperand()];
          case TapeOp.Concat: { let text = ''; for (let remaining = nextOperand(); remaining > 0; remaining--) text += String(readValue()); return text; }
          default: throw new Error('Verdant wasm: bad tape op ' + op + ' at ' + (cursor - 1));
        }
      };
      const result = readValue();
      if (cursor !== ops.length) throw new Error('Verdant wasm: tape not read to its end');
      return result;
    }

    /** @param {unknown} v @param {Set<ArrayBuffer>} out */
    const buffersOf = (v, out) => {
      if (ArrayBuffer.isView(v)) out.add(/** @type {ArrayBuffer} */ (v.buffer));
      else if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') buffersOf(x, out); }
      else if (v && typeof v === 'object') for (const x of Object.values(v)) if (x && typeof x === 'object') buffersOf(x, out);
    };

    /**
     * The plant from the flat parameters, as api/Verdant.d.ts describes it: the plant,
     * the templates `sent` doesn't hold yet (added to it), the buffers to transfer.
     * @param {Record<string, unknown>} flat
     * @param {Set<string>} sent
     * @param {{ onPass?: (pass: string, fraction: number) => void, onClusterPool?: (key: string, pool: ArrayBuffer) => void }} [hooks]
     *   each pass as it starts; each twig-cluster pool baked (adoptPool takes it back)
     * @returns {{ plant: import('../api/Verdant').PlantOutput, templates: import('../api/Verdant').Template[], transfer: ArrayBuffer[] }}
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
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      const out = readTape();
      const ms = Date.now() - t0;
      // each template's id (its content's), then the plant's sets by id
      const ids = out.templates.map((/** @type {any} */ t) => output.templateId(t));
      /** @type {import('../api/Verdant').Template[]} */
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
      /** @type {import('../api/Verdant').PlantOutput} */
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
        /** the rows (ORGAN_STRIDE floats each) of the leaves living at x @param {number} x */
        axisPlace: (x) => {
          const p = W.vd_form_axis_place(h, x, scratch), n = u32()[scratch >> 2];
          return new Float32Array(W.memory.buffer, p, n * VerdantConstants.ORGAN_STRIDE);
        },
        /** its fronds as FrondOrganSets (one per layout), or null when the frond shader can't draw them */
        crown: () => (W.vd_form_crown(h) ? readTape() : null),
        /** group g's fronds' rows at x (CROWN_PLACE_STRIDE floats each) @param {number} g @param {number} x @param {number} count */
        crownPlace: (g, x, count) => new Float32Array(W.memory.buffer, W.vd_form_crown_place(h, g, x), count * VerdantConstants.CROWN_PLACE_STRIDE),
        free: () => { if (!freed) W.vd_form_free(h); freed = true; }
      };
    }
    /** PlantOutput.materials of these flat parameters @param {Record<string, unknown>} flat */
    function materials(flat) {
      const packed = root.packParams(flat), p = put(packed);
      const e = W.vd_materials(p, packed.length);
      W.vd_free(p);
      if (e !== DecodeError.None) throw parametersNotReadError(e);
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
