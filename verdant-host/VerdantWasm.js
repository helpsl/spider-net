// @ts-check
// The worker's generator: Verdant's module (verdant-core.wasm, the C++ core), given the flat
// parameters under their documented names as JSON, its output read off the module's tape
// into PlantOutput and Templates. Adds each template's content id and the plant key
// (VerdantOutput.js), drops templates the receiver already holds, and times the build.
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
  /** Forwards the module's progress calls to the running build's hooks @returns {{ env: Record<string, Function>, bind: (W: any) => void, hooks: { current: any } }} */
  function imports() {
    /** @type {any} */ let W = null;
    const hooks = { current: /** @type {any} */ (null) };
    const env = {
      /** @param {number} p @param {number} n @param {number} f */
      VerdantOnPass(p, n, f) {
        const h = hooks.current;
        if (h && h.onPass) h.onPass(String.fromCharCode.apply(null, /** @type {any} */ (new Uint8Array(W.memory.buffer, p >>> 0, n))), f);
      },
      /** @param {number} lo @param {number} hi @param {number} p @param {number} n */
      VerdantOnClusterPool(lo, hi, p, n) {
        const h = hooks.current;
        if (h && h.onClusterPool) h.onClusterPool('wasm:' + hex8(hi) + hex8(lo), W.memory.buffer.slice(p >>> 0, (p >>> 0) + n));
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
    // wasm returns i32: a pointer past 2 GB arrives negative
    const scratch = W.VerdantAlloc(12) >>> 0;

    /** Copies the tape out of module memory and decodes it */
    function readTape() {
      const opsPointer = W.VerdantTapeOps(scratch) >>> 0;
      const ops = new Float64Array(W.memory.buffer, opsPointer, u32()[scratch >> 2]).slice();
      const charsPointer = W.VerdantTapeChars(scratch) >>> 0;
      const chars = new Uint8Array(W.memory.buffer, charsPointer, u32()[scratch >> 2]).slice();
      /** @type {ArrayBufferView[]} */
      const buffers = [];
      for (let index = 0, bufferCount = W.VerdantTapeBufferCount(); index < bufferCount; index++) {
        const bytesPointer = W.VerdantTapeBuffer(index, scratch, scratch + 4) >>> 0;
        const words = u32(), type = /** @type {import('../src/verdant-viewer/package/VerdantConstants').BufferType} */ (words[scratch >> 2]), count = words[(scratch >> 2) + 1];
        const TypedArray = TYPED_ARRAY_OF_BUFFER_TYPE[type];
        buffers.push(new TypedArray(W.memory.buffer.slice(bytesPointer, bytesPointer + count * TypedArray.BYTES_PER_ELEMENT)));
      }
      W.VerdantTapeFree();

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

    /** A value as JSON, as JSON.stringify writes it but for -0, which keeps its sign. @param {unknown} value @returns {string} */
    function jsonOf(value) {
      if (typeof value === 'number') return Object.is(value, -0) ? '-0' : Number.isFinite(value) ? String(value) : 'null';
      if (Array.isArray(value)) return '[' + value.map((item) => jsonOf(item === undefined ? null : item)).join(',') + ']';
      if (value !== null && typeof value === 'object') {
        return '{' + Object.entries(value).filter(([, member]) => member !== undefined).map(([name, member]) => JSON.stringify(name) + ':' + jsonOf(member)).join(',') + '}';
      }
      return JSON.stringify(value === undefined ? null : value);
    }
    /**
     * The module's packed parameters of the flat form: the module reads them by their
     * documented names (VerdantParams.flatToParams gives those), with a host's options beside.
     * @param {Record<string, unknown>} flat @returns {Float64Array}
     */
    function packParams(flat) {
      const { organsAsMesh, bladeLod, ...plantKeys } = flat;
      const params = root.VerdantParams.flatToParams(plantKeys);
      if (organsAsMesh !== undefined) params.organsAsMesh = organsAsMesh;
      if (bladeLod !== undefined) params.bladeLod = bladeLod;
      const json = new TextEncoder().encode(jsonOf(params));
      const p = put(json);
      const packedPointer = W.VerdantParamsFromJson(p, json.length, scratch) >>> 0;
      W.VerdantFree(p);
      if (!packedPointer) {
        const messagePointer = W.VerdantParamsError(scratch) >>> 0;
        throw new Error('Verdant wasm: ' + String.fromCharCode.apply(null, /** @type {any} */ (new Uint8Array(W.memory.buffer, messagePointer, u32()[scratch >> 2]))));
      }
      return new Float64Array(W.memory.buffer, packedPointer, u32()[scratch >> 2]).slice();
    }

    /**
     * The plant from the flat parameters, as Verdant.d.ts describes it: the plant,
     * the templates `sent` doesn't hold yet (added to it), the buffers to transfer.
     * `select` leaves parts out (VerdantOutput.selectOutput; GenerateOptions).
     * @param {Record<string, unknown>} flat
     * @param {Set<string>} sent
     * @param {{ onPass?: (pass: string, fraction: number) => void, onClusterPool?: (key: string, pool: ArrayBuffer) => void }} [hooks]
     *   each pass as it starts; each twig-cluster pool baked (adoptPool takes it back)
     * @param {{ playback?: boolean }} [select]
     * @returns {{ plant: import('../src/verdant-viewer/package/Verdant').PlantOutput, templates: import('../src/verdant-viewer/package/Verdant').Template[], transfer: ArrayBuffer[] }}
     */
    function generate(flat, sent, hooks, select) {
      const output = root.VerdantOutput;
      const t0 = Date.now();
      const packed = packParams(flat);
      const p = W.VerdantAlloc(packed.byteLength) >>> 0;
      new Float64Array(W.memory.buffer, p, packed.length).set(packed);
      im.hooks.current = hooks || null;
      let e;
      try { e = W.VerdantGenerate(p, packed.length); } finally { im.hooks.current = null; W.VerdantFree(p); }
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      const out = readTape();
      const selecting = select && select.playback === false ? select : undefined;
      const used = selecting ? output.selectOutput(out.plant, selecting) : null;
      const ms = Date.now() - t0;
      const ids = out.templates.map((/** @type {any} */ t) => output.templateId(t));
      /** @type {import('../src/verdant-viewer/package/Verdant').Template[]} */
      const templates = [];
      out.templates.forEach((/** @type {any} */ t, /** @type {number} */ k) => {
        const id = ids[k];
        if (sent.has(id) || (used && !used.has(k))) return;
        sent.add(id);
        templates.push({ id, ...t });
      });
      const plant0 = out.plant;
      for (const s of plant0.instanceSets) s.template = ids[s.template];
      plant0.stats.ms = ms;
      /** @type {import('../src/verdant-viewer/package/Verdant').PlantOutput} */
      const plant = { key: output.plantKey(flat, root.VerdantParams.VIEW_ONLY, W.VerdantBuildVersion(), selecting && { playback: false }), ...plant0 };
      const transfer = new Set();
      buffersOf(plant, transfer);
      buffersOf(templates, transfer);
      return { plant, templates, transfer: [...transfer] };
    }
    /** Adopts a pool from onClusterPool (this module's or another's). @param {string} key @param {ArrayBuffer | ArrayBufferView} pool @returns {boolean} taken */
    function adoptPool(key, pool) {
      const m = /^wasm:([0-9a-f]{8})([0-9a-f]{8})$/.exec(key);
      if (!m) return false;
      const b = ArrayBuffer.isView(pool) ? new Uint8Array(pool.buffer, pool.byteOffset, pool.byteLength) : new Uint8Array(pool);
      const p = W.VerdantAlloc(b.length) >>> 0;
      new Uint8Array(W.memory.buffer, p, b.length).set(b);
      const ok = W.VerdantAdoptPool(parseInt(m[2], 16), parseInt(m[1], 16), p, b.length);
      W.VerdantFree(p);
      return !!ok;
    }
    /** Copies into module memory; the caller must VerdantFree the address. @param {Uint8Array | Float64Array} b */
    const put = (b) => {
      const p = W.VerdantAlloc(b.byteLength) >>> 0;
      new Uint8Array(W.memory.buffer, p, b.byteLength).set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      return p;
    };
    /**
     * Loads a RecordedOrganSet's bytes to evaluate at any age fraction x. The *Place rows are
     * views of module memory: read them before the next call. Null if the bytes are another build's.
     * @param {Uint8Array} bytes
     */
    function form(bytes) {
      const p = put(bytes);
      const h = W.VerdantFormLoad(p, bytes.byteLength);
      W.VerdantFree(p);
      if (!h) return null;
      let freed = false;
      return {
        /** MeshStream at x @param {number} x */
        evaluate: (x) => (W.VerdantFormEvaluate(h, x) ? readTape() : null),
        /** one BladeOrganSet, or null when the organ shader can't draw them */
        axis: () => (W.VerdantFormAxis(h) ? readTape() : null),
        /** rows (ORGAN_STRIDE floats each) of the leaves alive at x @param {number} x */
        axisPlace: (x) => {
          const p = W.VerdantFormAxisPlace(h, x, scratch) >>> 0, n = u32()[scratch >> 2];
          return new Float32Array(W.memory.buffer, p, n * VerdantConstants.ORGAN_STRIDE);
        },
        /** FrondOrganSets (one per layout), or null when the frond shader can't draw them */
        crown: () => (W.VerdantFormCrown(h) ? readTape() : null),
        /** group g's frond rows at x (CROWN_PLACE_STRIDE floats each) @param {number} g @param {number} x */
        crownPlace: (g, x) => {
          const p = W.VerdantFormCrownPlace(h, g, x, scratch) >>> 0, n = u32()[scratch >> 2];
          return new Float32Array(W.memory.buffer, p, n * VerdantConstants.CROWN_PLACE_STRIDE);
        },
        free: () => { if (!freed) W.VerdantFormFree(h); freed = true; }
      };
    }
    /** PlantOutput.materials of these flat parameters @param {Record<string, unknown>} flat */
    function materials(flat) {
      const packed = packParams(flat), p = put(packed);
      const e = W.VerdantMaterials(p, packed.length);
      W.VerdantFree(p);
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      return readTape();
    }
    /** PlantOutput.site of these flat parameters, without growing the plant @param {Record<string, unknown>} flat */
    function site(flat) {
      const packed = packParams(flat), p = put(packed);
      const e = W.VerdantSite(p, packed.length);
      W.VerdantFree(p);
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      return readTape();
    }
    return { generate, adoptPool, form, materials, site, packParams, exports: W };
  }

  /** @param {BufferSource | Response | Promise<Response>} src */
  async function load(src) {
    const s = await src;
    const mod = typeof Response !== 'undefined' && s instanceof Response ? await WebAssembly.compile(await s.arrayBuffer()) : await WebAssembly.compile(/** @type {BufferSource} */ (s));
    const im = imports();
    return wrap(await WebAssembly.instantiate(mod, { env: im.env }), im);
  }
  /** @param {BufferSource} bytes */
  const loadSync = (bytes) => { const im = imports(); return wrap(new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: im.env }), im); };

  root.VerdantWasm = { load, loadSync };
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this));
