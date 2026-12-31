// CsgGraph in JavaScript: calls the WebAssembly module. See CsgGraph.d.ts.

const NoSuchFile = 8;   // (WASI's "bad file descriptor", which ends its search for folders)

/** From the vertices: the solid's own bounds can be a good deal wider than it is. */
function extent(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; ++i) {
    min[i % 3] = Math.min(min[i % 3], positions[i]);
    max[i % 3] = Math.max(max[i % 3], positions[i]);
  }
  return { min, max };
}

export class CsgGraph {
  /** `source`: the module's bytes, a response with them, or the module compiled. */
  static async load(source, { log = (line) => console.warn(line) } = {}) {
    const from = await source;
    const module = from instanceof WebAssembly.Module ? from
      : await WebAssembly.compile(from instanceof ArrayBuffer || ArrayBuffer.isView(from) ? from : await from.arrayBuffer());
    const csg = new CsgGraph();
    csg.exports = (await WebAssembly.instantiate(module, { wasi_snapshot_preview1: csg.system(log) })).exports;
    csg.exports._initialize();
    return csg;
  }

  // ---- CsgGraph

  evaluate(graph, { name = 'graph', linear = 0.05, angular = 0.25, minSize = 0, unifyFaces = false } = {}) {
    const { exports } = this;
    const result = this.using((put) => exports.evaluate(put(asText(graph)), put(name), linear, angular, minSize, unifyFaces ? 1 : 0));
    try {
      const info = this.json(exports.result_info(result));
      const [vertices, count, indices, indexCount, lines, lineCount] = this.using((put) => {
        const out = put(new Uint32Array(6));
        exports.result_arrays(result, out);
        return new Uint32Array(this.buffer, out, 6).slice();
      });
      const { messages, ms } = info;
      if (!count || !indexCount)
        return { mesh: null, messages, ms };
      const all = new Float32Array(this.buffer, vertices, 12 * count);
      const column = (from, size) => {
        const values = new Float32Array(size * count);
        for (let i = 0; i < count; ++i)
          for (let k = 0; k < size; ++k)
            values[size * i + k] = all[12 * i + from + k];
        return values;
      };
      const positions = column(0, 3), edgeIndices = new Uint32Array(this.buffer, lines, lineCount);
      return {
        mesh: {
          positions, normals: column(3, 3), uvs: column(6, 2), tangents: column(8, 4),
          indices: new Uint32Array(this.buffer, indices, indexCount).slice(),
          faces: Uint32Array.from(info.faces), faceTags: info.faceTags,
          edges: info.edges.map(({ first, count: n, tags }) => ({ indices: edgeIndices.slice(first, first + n), tags })),
          ...extent(positions),
        },
        messages, ms,
      };
    } finally {
      exports.result_free(result);
    }
  }

  pieces(graph, { name = 'graph' } = {}) {
    return this.using((put) => this.json(this.exports.pieces(put(asText(graph)), put(name))));
  }
  operations() { return this.json(this.exports.operations()); }
  schema() { return this.json(this.exports.schema()); }

  // ---- memory

  get buffer() { return this.exports.memory.buffer; }
  allocate(size) {
    const at = this.exports.malloc(Math.max(1, size)) >>> 0;
    if (!at)
      throw new Error('CsgGraph: out of memory');
    return at;
  }
  /** Calls f with a function that copies a text or numbers in (0 for none), all given back afterwards. */
  using(f) {
    const held = [];
    const put = (what) => {
      if (what == null)
        return 0;
      const bytes = typeof what === 'string' ? new TextEncoder().encode(`${what}\0`) : new Uint8Array(what.buffer, what.byteOffset, what.byteLength);
      const at = this.allocate(bytes.length);
      held.push(at);
      new Uint8Array(this.buffer).set(bytes, at);
      return at;
    };
    try {
      return f(put);
    } finally {
      for (const at of held)
        this.exports.free(at);
    }
  }
  /** What a text of the module's says, which is then given back. */
  json(at) {
    if (!at)
      throw new Error('CsgGraph: out of memory');
    const bytes = new Uint8Array(this.buffer), from = at >>> 0;
    const text = new TextDecoder().decode(bytes.subarray(from, bytes.indexOf(0, from)));
    this.exports.free(at);
    return JSON.parse(text);
  }

  // ---- what the C library asks of the system: a clock, and somewhere for stderr; there are no files

  system(log) {
    const u32 = (at) => new Uint32Array(this.buffer, at, 1);
    const decoder = new TextDecoder();
    let line = '';
    const known = {
      fd_write: (fd, list, count, writtenAt) => {
        let written = 0;
        for (let i = 0; i < count; ++i) {
          const [at, size] = new Uint32Array(this.buffer, list + 8 * i, 2);
          line += decoder.decode(new Uint8Array(this.buffer, at, size), { stream: true });
          written += size;
        }
        const lines = line.split('\n');
        line = lines.pop();
        lines.forEach((l) => log(l));
        u32(writtenAt)[0] = written;
        return 0;
      },
      clock_time_get: (_, __, at) => {
        new BigUint64Array(this.buffer, at, 1)[0] = BigInt(Math.round((performance.timeOrigin + performance.now()) * 1e3)) * 1000n;
        return 0;
      },
      environ_sizes_get: (countAt, sizeAt) => { u32(countAt)[0] = u32(sizeAt)[0] = 0; return 0; },
      environ_get: () => 0,
      random_get: (at, size) => { crypto.getRandomValues(new Uint8Array(this.buffer, at, size)); return 0; },
      proc_exit: (code) => { throw new Error(`CsgGraph stopped (${code})`); },
    };
    return new Proxy(known, { get: (own, name) => own[name] ?? (() => NoSuchFile) });
  }
}

function asText(value) { return typeof value === 'string' ? value : JSON.stringify(value); }
