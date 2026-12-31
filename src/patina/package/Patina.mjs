// Patina in JavaScript: the WebAssembly module, and what it asks of the browser. See Patina.d.ts.

const Images = ['albedo', 'pbr', 'normal', 'masks', 'variantAlbedo', 'variantPbr', 'variantNormal', 'placementMask', 'film', 'variantFilm', 'transmission', 'variantTransmission'];
const Modes = { posed: 0, intrinsic: 1, split: 2 };
const Facings = ['x', 'y', 'z'];
const ErrorSize = 1024;

/** The module's "gl" imports over a WebGL2 context: OpenGL ES's names for things are numbers, WebGL's are objects. */
class Gl {
  constructor(host) {
    this.host = host;
    this.gl = null;
    this.reset();
  }

  reset() {
    this.objects = [null];     // by name
    this.free = [];
    this.locations = [];       // uniforms', by number
    this.numbers = new Map();  // of each program's uniforms: name -> number
    this.extensions = null;
    this.strings = new Map();
  }

  add(object) {
    const name = this.free.pop() ?? this.objects.length;
    this.objects[name] = object;
    return name;
  }

  take(name) {
    const object = this.objects[name];
    if (name && object) {
      this.objects[name] = null;
      this.free.push(name);
    }
    return object;
  }

  imports() {
    const { host } = this;
    const t = (name) => this.objects[name];
    const f32 = (at, n) => new Float32Array(host.buffer, at, n);
    const i32 = (at, n) => new Int32Array(host.buffer, at, n);
    const u32 = (at, n) => new Uint32Array(host.buffer, at, n);
    const make = (n, at, create) => {
      for (let i = 0; i < n; ++i)
        u32(at, n)[i] = this.add(create());
    };
    const drop = (n, at, remove) => {
      for (const name of u32(at, n))
        remove(this.take(name));
    };
    // What a texture is filled from: all that is left of the memory there, of the type's own kind.
    const texels = (type, at) => {
      if (!at)
        return null;
      const Kind = { 0x1401: Uint8Array, 0x1405: Uint32Array, 0x1406: Float32Array, 0x140B: Uint16Array }[type];
      return new Kind(host.buffer, at, Math.floor((host.buffer.byteLength - at) / Kind.BYTES_PER_ELEMENT));
    };
    const log = (text, size, lengthAt, at) => {
      const n = host.write(text ?? '', at, size);
      if (lengthAt)
        i32(lengthAt, 1)[0] = n;
    };
    const uniform = (set) => (location, ...rest) => {
      if (location >= 0)
        set(this.locations[location], ...rest);
    };
    const same = (...names) => Object.fromEntries(names.map((name) => [name, (...args) => this.gl[name[0].toLowerCase() + name.slice(1)](...args)]));
    return {
      ...same('ActiveTexture', 'BlendFunc', 'CheckFramebufferStatus', 'CopyTexSubImage3D', 'DepthFunc', 'Disable', 'DrawArrays', 'DrawArraysInstanced', 'Enable',
        'Flush', 'GetError', 'PixelStorei', 'ReadBuffer', 'Scissor', 'TexParameteri', 'Viewport'),
      DepthMask: (on) => this.gl.depthMask(!!on),
      CreateProgram: () => this.add(this.gl.createProgram()),
      CreateShader: (kind) => this.add(this.gl.createShader(kind)),
      AttachShader: (program, shader) => this.gl.attachShader(t(program), t(shader)),
      CompileShader: (shader) => this.gl.compileShader(t(shader)),
      LinkProgram: (program) => this.gl.linkProgram(t(program)),
      UseProgram: (program) => this.gl.useProgram(t(program)),
      DeleteShader: (shader) => this.gl.deleteShader(this.take(shader)),
      DeleteProgram: (program) => {
        const object = this.take(program);
        for (const number of this.numbers.get(object)?.values() ?? [])
          if (number >= 0)
            this.locations[number] = null;
        this.numbers.delete(object);
        this.gl.deleteProgram(object);
      },
      ShaderSource: (shader, count, at) => this.gl.shaderSource(t(shader), [...u32(at, count)].map((s) => host.read(s)).join('')),
      GetShaderiv: (shader, what, at) => { i32(at, 1)[0] = Number(this.gl.getShaderParameter(t(shader), what)); },
      GetProgramiv: (program, what, at) => { i32(at, 1)[0] = Number(this.gl.getProgramParameter(t(program), what)); },
      GetShaderInfoLog: (shader, size, length, at) => log(this.gl.getShaderInfoLog(t(shader)), size, length, at),
      GetProgramInfoLog: (program, size, length, at) => log(this.gl.getProgramInfoLog(t(program)), size, length, at),
      GetUniformLocation: (program, nameAt) => {
        const object = t(program), name = host.read(nameAt);
        let known = this.numbers.get(object);
        if (!known)
          this.numbers.set(object, known = new Map());
        let number = known.get(name);
        if (number === undefined) {
          const location = this.gl.getUniformLocation(object, name);
          known.set(name, number = location ? this.locations.push(location) - 1 : -1);
        }
        return number;
      },
      Uniform1i: uniform((l, v) => this.gl.uniform1i(l, v)),
      Uniform1ui: uniform((l, v) => this.gl.uniform1ui(l, v >>> 0)),
      Uniform1fv: uniform((l, n, at) => this.gl.uniform1fv(l, f32(at, n))),
      Uniform2iv: uniform((l, n, at) => this.gl.uniform2iv(l, i32(at, 2 * n))),
      Uniform2uiv: uniform((l, n, at) => this.gl.uniform2uiv(l, u32(at, 2 * n))),
      Uniform3fv: uniform((l, n, at) => this.gl.uniform3fv(l, f32(at, 3 * n))),
      Uniform4fv: uniform((l, n, at) => this.gl.uniform4fv(l, f32(at, 4 * n))),
      GenTextures: (n, at) => make(n, at, () => this.gl.createTexture()),
      GenFramebuffers: (n, at) => make(n, at, () => this.gl.createFramebuffer()),
      GenVertexArrays: (n, at) => make(n, at, () => this.gl.createVertexArray()),
      DeleteTextures: (n, at) => drop(n, at, (o) => this.gl.deleteTexture(o)),
      DeleteFramebuffers: (n, at) => drop(n, at, (o) => this.gl.deleteFramebuffer(o)),
      BindTexture: (target, name) => this.gl.bindTexture(target, t(name)),
      BindFramebuffer: (target, name) => this.gl.bindFramebuffer(target, t(name)),
      BindVertexArray: (name) => this.gl.bindVertexArray(t(name)),
      FramebufferTexture2D: (target, attachment, kind, name, level) => this.gl.framebufferTexture2D(target, attachment, kind, t(name), level),
      DrawBuffers: (n, at) => this.gl.drawBuffers([...u32(at, n)]),
      ClearBufferfv: (what, which, at) => this.gl.clearBufferfv(what, which, f32(at, what === 0x1801 ? 1 : 4)),
      TexImage2D: (target, level, internal, w, h, border, format, type, at) =>
        this.gl.texImage2D(target, level, internal, w, h, border, format, type, texels(type, at)),
      TexImage3D: (target, level, internal, w, h, d, border, format, type, at) =>
        this.gl.texImage3D(target, level, internal, w, h, d, border, format, type, texels(type, at)),
      TexSubImage3D: (target, level, x, y, z, w, h, d, format, type, at) =>
        this.gl.texSubImage3D(target, level, x, y, z, w, h, d, format, type, texels(type, at)),
      ReadPixels: (x, y, w, h, format, type, at) => this.gl.readPixels(x, y, w, h, format, type, texels(type, at)),
      GetIntegerv: (what, at) => {
        i32(at, 1)[0] = what === 0x821D ? this.names().length : Number(this.gl.getParameter(what));   // (NUM_EXTENSIONS)
      },
      GetStringi: (what, i) => {
        const name = this.names()[i] ?? '';
        if (!this.strings.has(name))
          this.strings.set(name, host.text(name));
        return this.strings.get(name);
      },
    };
  }

  names() { return this.extensions ??= this.gl.getSupportedExtensions() ?? []; }
}

export class Patina {
  /** `source`: the module's bytes, a response with them, or the module compiled. */
  static async load(source, { log = (line) => console.warn(line), env = {} } = {}) {
    const from = await source;
    if (from.ok === false)
      throw new Error(`${from.url}: ${from.status} ${from.statusText}`);
    const module = from instanceof WebAssembly.Module ? from
      : await WebAssembly.compile(from instanceof ArrayBuffer || ArrayBuffer.isView(from) ? from : await from.arrayBuffer());
    const patina = new Patina();
    patina.gl = new Gl(patina);
    const instance = await WebAssembly.instantiate(module, { gl: patina.gl.imports(), wasi_snapshot_preview1: patina.system(log, env) });
    patina.exports = instance.exports;
    patina.exports._initialize();
    return patina;
  }

  // ---- memory

  get buffer() { return this.exports.memory.buffer; }
  read(at) {
    const bytes = new Uint8Array(this.buffer);
    return new TextDecoder().decode(bytes.subarray(at, bytes.indexOf(0, at)));
  }
  /** As much of a text as `size` bytes hold, and its end. How many bytes of it that was. */
  write(text, at, size) {
    if (size <= 0)
      return 0;
    const bytes = new TextEncoder().encode(text).subarray(0, size - 1);
    new Uint8Array(this.buffer).set(bytes, at);
    new Uint8Array(this.buffer)[at + bytes.length] = 0;
    return bytes.length;
  }
  allocate(size) {
    const at = this.exports.malloc(Math.max(1, size)) >>> 0;
    if (!at)
      throw new Error('Patina: out of memory');
    return at;
  }
  text(s) {
    const size = 3 * s.length + 1, at = this.allocate(size);
    this.write(s, at, size);
    return at;
  }
  /** Calls f with a function that copies a text or numbers in (0 for none), all given back afterwards. */
  using(f) {
    const held = [];
    const keep = (at) => (held.push(at), at);
    const put = (what) => {
      if (what == null)
        return 0;
      if (typeof what === 'string')
        return keep(this.text(what));
      const at = keep(this.allocate(what.byteLength));
      new Uint8Array(this.buffer).set(new Uint8Array(what.buffer, what.byteOffset, what.byteLength), at);
      return at;
    };
    const error = keep(this.allocate(ErrorSize));
    new Uint8Array(this.buffer)[error] = 0;
    try {
      return f(put, error);
    } finally {
      for (const at of held)
        this.exports.free(at);
    }
  }
  /** The host's images by name, as the module takes them: each its name, width, height and pixels. */
  inputImages(images, put) {
    const list = Object.entries(images);
    return [put(Uint32Array.from(list.flatMap(([name, { width, height, rgba }]) => {
      if (rgba?.length !== 4 * width * height)
        throw new Error(`Patina: the image "${name}" is not width x height x 4 bytes`);
      return [put(name), width, height, put(rgba)];
    }))), list.length];
  }
  /** JSON that a function of the module's makes. */
  json(make) {
    return this.using((put, error) => {
      const at = make(put, error);
      if (!at)
        throw new Error(this.read(error) || 'Patina: no answer');
      const text = this.read(at);
      this.exports.patina_free(at);
      return JSON.parse(text);
    });
  }

  // ---- Patina

  builtins() { return Array.from({ length: this.exports.patina_builtin_count() }, (_, i) => this.read(this.exports.patina_builtin_name(i))); }
  stageTypes() { return this.json(() => this.exports.patina_stage_types()); }
  materialStages(material) { return this.json((put, error) => this.exports.patina_material_stages(put(asText(material)), 0, error, ErrorSize)); }
  materialGraph(material) { return this.json((put, error) => this.exports.patina_material_graph(put(asText(material)), 0, error, ErrorSize)); }

  catalogue() { return JSON.parse(this.read(this.exports.patina_catalogue())); }
  subflows(material = '') { return this.json((put, error) => this.exports.patina_subflows(put(asText(material)), error, ErrorSize)); }
  /** Three numbers that a function of the module's gives of a smart block. */
  numbers(smart, of) {
    return this.using((put, out) => of(put(asText(smart)), 0, out) ? [...new Float64Array(this.buffer, out, 3)] : null);
  }
  filmLook(smart) {
    const found = this.numbers(smart, this.exports.patina_film_look);
    return found && { index: found[0], least: found[1], most: found[2] };
  }
  growthLook(smart) {
    const found = this.numbers(smart, this.exports.patina_growth_look);
    return found && { amount: found[0], soft: found[1], thickest: found[2] };
  }

  useWebGL2(gl) {
    this.exports.use_webgl2(0, 0, 0);
    this.gl.reset();
    this.gl.gl = gl;
    if (!gl)
      return;
    gl.getExtension('EXT_color_buffer_float');
    this.using((_, error) => {
      if (!this.exports.use_webgl2(1, error, ErrorSize)) {
        const why = this.read(error);
        this.gl.gl = null;
        throw new Error(`Patina can't bake in this WebGL2 context: ${why}`);
      }
    });
  }

  bake(mesh, smart, { name = '', mode = 'posed', pose = {}, weathering = {}, contacts = [], images = {} } = {}) {
    const { exports } = this;
    const { rotation = [1, 0, 0, 0, 1, 0, 0, 0, 1], scale = 1, translation = [0, 0, 0] } = pose;
    const { up = [0, 1, 0], rain = [0, 1, 0], sun = [0, 1, 0] } = weathering;
    if (!(mode in Modes))
      throw new Error(`Patina: no mode "${mode}"`);
    const before = exports.webgl2_bakes();
    const baked = this.using((put, error) => {
      const at = exports.bake(put(name), put(Float32Array.from(mesh.positions)), put(mesh.normals && Float32Array.from(mesh.normals)), put(mesh.uvs && Float32Array.from(mesh.uvs)),
        mesh.positions.length / 3, put(Uint32Array.from(mesh.indices)), mesh.indices.length, put(Uint32Array.from(mesh.faces)), mesh.faces.length / 2,
        put(Float64Array.from([...rotation, scale, ...translation, ...up, ...rain, ...sun])),
        put(Float64Array.from(contacts.flatMap((c) => [...c.centre, c.radius, c.strength ?? 1]))), contacts.length,
        put(asText(smart)), Modes[mode], ...this.inputImages(images, put), error, ErrorSize);
      if (!at)
        throw new Error(this.read(error) || 'Patina: the bake failed');
      return at;
    });
    return this.baked(baked, smart, before);
  }
  bakeRepeating(smart, { metres = 1, pixels = 1024, facing = 'y', up, images = {} } = {}) {
    const { exports } = this, before = exports.webgl2_bakes();
    const baked = this.using((put, error) => {
      const at = exports.bake_repeating(put(asText(smart)), metres, pixels, Facings.indexOf(facing), up ? put(Float64Array.from(up)) : 0, ...this.inputImages(images, put), error, ErrorSize);
      if (!at)
        throw new Error(this.read(error) || 'Patina: the bake failed');
      return at;
    });
    const tile = this.baked(baked, smart, before);
    return { images: tile.images, ...(tile.height && { height: tile.height }), mmPerTexel: tile.mmPerTexel, webgl2: tile.webgl2, fallbackReason: tile.fallbackReason };
  }
  /** What a bake made, taken out of the module's memory; `before`: how many WebGL2 had done. */
  baked(baked, smart, before) {
    const { exports } = this;
    try {
      return this.using((_, out) => {
        const count = () => new Uint32Array(this.buffer, out, 3);
        const copy = (Kind, at, n) => new Kind(this.buffer, at, n).slice();
        const images = {};
        Images.forEach((image, kind) => {
          exports.baked_image(baked, kind, out);
          const [width, height, at] = count();
          if (at)
            images[image] = { width, height, rgba: copy(Uint8Array, at, 4 * width * height) };
        });
        const heights = {};
        ['height', 'variantHeight'].forEach((image, variant) => {
          exports.baked_height(baked, variant, out, out + 16);
          const [width, height, at] = count();
          if (at) {
            const [least, most] = copy(Float64Array, out + 16, 2);
            heights[image] = { width, height, values: copy(Uint16Array, at, width * height), least, most };
          }
        });
        if (typeof smart !== 'string' && smart.growth && images.film) {   // (the same place in the library)
          images.growth = images.film;
          delete images.film;
        }
        const uvs = copy(Float32Array, exports.patina_baked_uvs(baked), 2 * exports.patina_baked_vertex_count(baked));
        const from = exports.patina_baked_copied_from(baked, out), copiedFrom = copy(Uint32Array, from, count()[0]);
        const list = exports.patina_baked_indices(baked, out), indices = copy(Uint32Array, list, count()[0]);
        return { images, ...heights, uvs, copiedFrom, indices, mmPerTexel: exports.patina_baked_mm_per_texel(baked), webgl2: exports.webgl2_bakes() > before, fallbackReason: this.read(exports.patina_baked_fallback_reason(baked)) };
      });
    } finally {
      exports.patina_baked_free(baked);
    }
  }

  // ---- what the C library asks of the system: a clock, and somewhere for stderr; there are no files

  system(log, env) {
    const u32 = (at) => new Uint32Array(this.buffer, at, 1);
    const variables = Object.entries(env).map(([key, value]) => new TextEncoder().encode(`${key}=${value}\0`));
    let line = '';
    const known = {
      fd_write: (fd, list, count, writtenAt) => {
        let written = 0;
        for (const [at, size] of Array.from({ length: count }, (_, i) => new Uint32Array(this.buffer, list + 8 * i, 2))) {
          line += new TextDecoder().decode(new Uint8Array(this.buffer, at, size).slice());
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
      environ_sizes_get: (countAt, sizeAt) => {
        u32(countAt)[0] = variables.length;
        u32(sizeAt)[0] = variables.reduce((n, v) => n + v.length, 0);
        return 0;
      },
      environ_get: (list, at) => {
        variables.forEach((v, i) => {
          u32(list + 4 * i)[0] = at;
          new Uint8Array(this.buffer).set(v, at);
          at += v.length;
        });
        return 0;
      },
      random_get: (at, size) => {
        crypto.getRandomValues(new Uint8Array(this.buffer, at, size));
        return 0;
      },
      proc_exit: (code) => { throw new Error(`Patina stopped (${code})`); },
    };
    return new Proxy(known, { get: (own, name) => own[name] ?? (() => 8) });   // (8: no such file)
  }
}

/** The functions that a worker running PatinaWorker.mjs answers. */
export const WorkerFunctions = ['builtins', 'stageTypes', 'catalogue', 'subflows', 'filmLook', 'growthLook', 'materialStages', 'materialGraph', 'bake', 'bakeRepeating'];

export class CancelledError extends Error {}

export class PatinaClient {
  #worker; #calls = new Map(); #ids = new WeakMap(); #next = 1;
  constructor(worker) {
    this.#worker = worker;
    this.ready = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.type === 'ready')
          resolve(data.webgl2);
        else if (data.type === 'loadFailed')
          reject(new Error(`Patina's worker: ${data.message}`));
        else
          this.#answered(data);
      };
      worker.onerror = (event) => {
        const error = new Error(`Patina's worker: ${event.message || 'its script did not load'}`);
        reject(error);
        this.#rejectAll(error);
      };
    });
    this.ready.catch(() => {});   // (each call says so too)
  }
  #answered({ type, id, value, message }) {
    const call = this.#calls.get(id);
    this.#calls.delete(id);
    if (type === 'return')
      call?.resolve(value);
    else
      call?.reject(type === 'cancelled' ? new CancelledError('Patina: cancelled') : new Error(message));
  }
  #rejectAll(error) {
    for (const call of this.#calls.values())
      call.reject(error);
    this.#calls.clear();
  }
  #call(type, args) {
    const id = this.#next++;
    const answer = new Promise((resolve, reject) => {
      this.#worker.postMessage({ type, id, args });
      this.#calls.set(id, { resolve, reject });
    });
    this.#ids.set(answer, id);
    return answer;
  }
  cancel(call) {
    const id = this.#ids.get(call);
    if (this.#calls.has(id))
      this.#worker.postMessage({ type: 'cancel', id });
  }
  terminate() {
    this.#worker.terminate();
    this.#rejectAll(new CancelledError('Patina: its worker was stopped'));
  }

  static {
    for (const name of WorkerFunctions)
      this.prototype[name] = function (...args) { return this.#call(name, args); };
  }
}

function asText(value) { return typeof value === 'string' ? value : JSON.stringify(value); }
