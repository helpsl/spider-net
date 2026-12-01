import CreateFontAtlas from './FontAtlas';

/** Where a pass's input channel reads from. */
export type ChannelSource =
  /** Another pass's output, by its name ('Buffer A' to 'Buffer D'): last frame's for itself or later passes. */
  | { buffer: string; filter: 'nearest' | 'linear' }
  /** Shadertoy's keyboard texture: 256 × 3, key down / pressed this frame / toggled, by keyCode. */
  | { keyboard: true }
  /** A font atlas in the layout of Shadertoy's "Font 1": a distance field in alpha. */
  | { font: true };

export interface ShaderPass {
  /** 'Buffer A' to 'Buffer D', or 'Image' for the pass drawn to the screen. */
  name: string;
  /** WGSL, defining `fn mainImage(fragColor: ptr<function, vec4f>, fragCoord: vec2f)`. */
  code: string;
  /** Inputs by channel number, iChannel0 to iChannel3. */
  inputs: Partial<Record<0 | 1 | 2 | 3, ChannelSource>>;
}

export interface ShaderProject {
  /** Code shared by every pass (Shadertoy's Common tab). */
  common: string;
  /** In drawing order, the Image pass last. */
  passes: ShaderPass[];
}

export interface PlayerOptions {
  /** Most pixels to draw, width × height; the canvas is scaled down to fit. */
  maxPixels?: number;
  /** Narrowest the buffers may be, in pixels (a state row in a buffer needs its width). */
  minWidth?: number;
}

/**
 * What every pass sees before the common code: Shadertoy's uniforms, as
 * module-scope values of the same names, and its four channels, each a
 * texture with a sampler beside it (iChannel0 and iChannel0Sampler).
 */
const header = `
struct ShadertoyUniforms {
  iResolution: vec3f, iTime: f32,
  iTimeDelta: f32, iFrameRate: f32, iFrame: i32, iSampleRate: f32,
  iMouse: vec4f,
  iDate: vec4f,
  iChannelResolution: array<vec4f, 4>,
}
@group(0) @binding(0) var<uniform> shadertoy: ShadertoyUniforms;
@group(0) @binding(1) var iChannel0: texture_2d<f32>;
@group(0) @binding(2) var iChannel1: texture_2d<f32>;
@group(0) @binding(3) var iChannel2: texture_2d<f32>;
@group(0) @binding(4) var iChannel3: texture_2d<f32>;
@group(0) @binding(5) var iChannel0Sampler: sampler;
@group(0) @binding(6) var iChannel1Sampler: sampler;
@group(0) @binding(7) var iChannel2Sampler: sampler;
@group(0) @binding(8) var iChannel3Sampler: sampler;
var<private> iResolution: vec3f;
var<private> iTime: f32;
var<private> iTimeDelta: f32;
var<private> iFrameRate: f32;
var<private> iFrame: i32;
var<private> iSampleRate: f32;
var<private> iMouse: vec4f;
var<private> iDate: vec4f;
var<private> iChannelResolution: array<vec3f, 4>;
`;
const headerLines = header.split('\n').length - 1;

/**
 * Draws one triangle over the target and calls mainImage. fragCoord is in
 * pixels with its y counted from the bottom on the screen, as in Shadertoy.
 * Buffers keep WebGPU's rows unflipped instead: a texel written at fragCoord
 * (x, y) is row y of the texture, the row textureLoad(ch, vec2i(x, y), 0) and
 * uv y / height read, so a buffer's layout matches the WebGL version texel
 * for texel. Only the screen's rows run the other way.
 */
const footer = (flipY: boolean) => `
@vertex fn shadertoyVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn shadertoyFragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
  iResolution = shadertoy.iResolution;
  iTime = shadertoy.iTime;
  iTimeDelta = shadertoy.iTimeDelta;
  iFrameRate = shadertoy.iFrameRate;
  iFrame = shadertoy.iFrame;
  iSampleRate = shadertoy.iSampleRate;
  iMouse = shadertoy.iMouse;
  iDate = shadertoy.iDate;
  for (var c = 0; c < 4; c++) { iChannelResolution[c] = shadertoy.iChannelResolution[c].xyz; }
  var color = vec4f(0.0, 0.0, 0.0, 1.0);
  mainImage(&color, vec2f(position.x, ${flipY ? 'iResolution.y - position.y' : 'position.y'}));
  return color;
}
`;

/** Bytes in ShadertoyUniforms. */
const uniformSize = 128;

interface Buffer { read: GPUTexture; write: GPUTexture; format: GPUTextureFormat; }
interface CompiledPass {
  pass: ShaderPass;
  pipeline: GPURenderPipeline;
  layout: GPUBindGroupLayout;
  uniforms: GPUBuffer;
  /** Bind groups by the textures they bind: one per ping-pong phase, rebuilt after a resize. */
  groups: { textures: GPUTexture[]; group: GPUBindGroup }[];
}

/** A shader the player couldn't run here, with a reason to show people. */
export class UnsupportedError extends Error {}

/**
 * The C preprocessor's conditionals and object-like macros, which WGSL lacks
 * and the shaders use for their quality settings: #define NAME value, #undef,
 * #ifdef, #ifndef, #if, #elif, #else and #endif, with integer expressions
 * and defined(NAME). Lines keep their numbers (directives and skipped lines
 * come out empty), so compiler messages point at the source's lines.
 */
export function Preprocess(source: string): string {
  const macros = new Map<string, string>();
  const expand = (text: string) => {
    for (let i = 0; i < 16; i++) {
      const next = text.replace(/\b[A-Za-z_]\w*\b/g, (name) => macros.get(name) ?? name);
      if (next === text)
        return next;
      text = next;
    }
    return text;
  };
  const evaluate = (expression: string, line: number): boolean => {
    const text = expand(expression.replace(/\bdefined\s*\(?\s*([A-Za-z_]\w*)\s*\)?/g, (_, name: string) => macros.has(name) ? '1' : '0'));
    const tokens = text.match(/0x[0-9a-fA-F]+|\d+|&&|\|\||==|!=|<=|>=|<<|>>|[A-Za-z_]\w*|\S/g) ?? [];
    let at = 0;
    const fail = () => { throw new Error(`line ${line}: cannot evaluate #if ${expression}`); };
    // Binary operators, loosest first.
    const levels = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
    const apply = (op: string, a: number, b: number): number => {
      switch (op) {
        case '||': return +(!!a || !!b);
        case '&&': return +(!!a && !!b);
        case '==': return +(a === b);
        case '!=': return +(a !== b);
        case '<': return +(a < b);
        case '>': return +(a > b);
        case '<=': return +(a <= b);
        case '>=': return +(a >= b);
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return Math.trunc(a / b);
        default: return a % b;
      }
    };
    const unary = (): number => {
      const t = tokens[at++];
      if (t === '!') return +!unary();
      if (t === '-') return -unary();
      if (t === '(') {
        const value = parse(0);
        if (tokens[at++] !== ')') fail();
        return value;
      }
      if (t !== undefined && /^(0x[0-9a-fA-F]+|\d+)$/.test(t)) return Number(t);
      if (t !== undefined && /^[A-Za-z_]/.test(t)) return 0; // undefined names are 0
      return fail();
    };
    const parse = (level: number): number => {
      if (level === levels.length)
        return unary();
      let value = parse(level + 1);
      while (levels[level].includes(tokens[at]))
        value = apply(tokens[at++], value, parse(level + 1));
      return value;
    };
    const value = parse(0);
    if (at !== tokens.length) fail();
    return value !== 0;
  };

  // Per nesting level: whether its lines are kept, and whether a branch was taken.
  const stack: { active: boolean; taken: boolean; outer: boolean }[] = [];
  const active = () => stack.every((s) => s.active);
  return source.split('\n').map((text, i) => {
    const directive = /^\s*#\s*(\w+)\s*(.*?)\s*(\/\/.*)?$/.exec(text);
    if (!directive)
      return active() ? expand(text) : '';
    const [, name, rest] = directive;
    const line = i + 1;
    switch (name) {
      case 'define': {
        if (!active()) break;
        const m = /^([A-Za-z_]\w*)(?:\s+(.*))?$/.exec(rest);
        if (!m) throw new Error(`line ${line}: unsupported #define ${rest}`);
        macros.set(m[1], (m[2] ?? '').trim());
        break;
      }
      case 'undef':
        if (active()) macros.delete(rest);
        break;
      case 'ifdef': case 'ifndef': case 'if': {
        const outer = active();
        const condition = outer && (name === 'if' ? evaluate(rest, line) : macros.has(rest) === (name === 'ifdef'));
        stack.push({ active: condition, taken: condition, outer });
        break;
      }
      case 'elif': case 'else': {
        const top = stack[stack.length - 1];
        if (!top) throw new Error(`line ${line}: #${name} without #if`);
        top.active = top.outer && !top.taken && (name === 'else' || evaluate(rest, line));
        top.taken ||= top.active;
        break;
      }
      case 'endif':
        if (!stack.pop()) throw new Error(`line ${line}: #endif without #if`);
        break;
      default:
        throw new Error(`line ${line}: unsupported directive #${name}`);
    }
    return '';
  }).join('\n');
}

/**
 * Runs a multipass Shadertoy shader, ported to WGSL, on a canvas with
 * WebGPU: the same uniforms, buffers (float, ping-ponged, kept across
 * resizes), keyboard texture and mouse conventions as Shadertoy.
 */
export default class ShadertoyPlayer {
  /** Frames per second, measured every half second or so. */
  FrameRate = 0;
  private rateStart = 0;
  private rateFrames = 0;

  private readonly buffers = new Map<string, Buffer>();
  private readonly samplers: Record<'nearest' | 'linear', GPUSampler>;
  private readonly keyboardTexture: GPUTexture;
  private readonly keyboard = new Uint8Array(256 * 3);
  private readonly fontTexture: GPUTexture | null;
  /** Bound to the channels a pass leaves empty. */
  private readonly emptyTexture: GPUTexture;
  private readonly uniformData = new ArrayBuffer(uniformSize);
  private readonly maxPixels: number;
  private readonly minWidth: number;
  private width = 0;
  private height = 0;
  private frame = 0;
  private time = 0;
  private lastNow: number | null = null;
  private running = false;
  private lost = false;
  private rafId = 0;
  /** Shadertoy's iMouse: xy while pressed; zw the click, z negated on release, w after its first frame. */
  private readonly mouse = [0, 0, 0, 0];
  private pointerId: number | null = null;
  private touchId: number | null = null;
  /** Whether a frame has drawn the current press; a release before then waits for one. */
  private pressDrawn = false;
  private releasePending = false;
  private readonly detach: (() => void)[] = [];

  /**
   * Starts WebGPU on the canvas and compiles every pass; rejects with an
   * UnsupportedError, whose message is for people, if it can't run here.
   */
  static async Create(canvas: HTMLCanvasElement, project: ShaderProject, options: PlayerOptions = {}): Promise<ShadertoyPlayer> {
    if (!navigator.gpu)
      throw new UnsupportedError('This browser does not support WebGPU.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
    if (!adapter)
      throw new UnsupportedError('WebGPU is not available on this device.');
    // Full floats filter only with this feature; otherwise buffers sampled
    // linearly drop to half floats.
    const floatLinear = adapter.features.has('float32-filterable');
    let device: GPUDevice;
    try {
      device = await adapter.requestDevice({ requiredFeatures: floatLinear ? ['float32-filterable'] : [] });
    } catch (e) {
      console.error(e);
      throw new UnsupportedError('WebGPU could not start on this device.');
    }
    const context = canvas.getContext('webgpu');
    if (!context) {
      device.destroy();
      throw new UnsupportedError('This browser cannot draw WebGPU on a canvas.');
    }
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    device.addEventListener('uncapturederror', (e) => console.error('WebGPU:', (e as GPUUncapturedErrorEvent).error.message));

    try {
      const player = new ShadertoyPlayer(canvas, device, context, project, options, floatLinear);
      await player.compile(project, format);
      return player;
    } catch (e) {
      context.unconfigure();
      device.destroy();
      throw e;
    }
  }

  private passes: CompiledPass[] = [];

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly device: GPUDevice,
    private readonly context: GPUCanvasContext,
    project: ShaderProject,
    options: PlayerOptions,
    floatLinear: boolean,
  ) {
    this.maxPixels = options.maxPixels ?? Infinity;
    this.minWidth = options.minWidth ?? 1;

    // A buffer sampled linearly anywhere needs a format that filters.
    for (const pass of project.passes) {
      if (pass.name === 'Image')
        continue;
      const linear = project.passes.some((p) =>
        Object.values(p.inputs).some((i) => i && 'buffer' in i && i.buffer === pass.name && i.filter === 'linear'));
      const format: GPUTextureFormat = linear && !floatLinear ? 'rgba16float' : 'rgba32float';
      this.buffers.set(pass.name, { read: this.createTarget(format, 1, 1), write: this.createTarget(format, 1, 1), format });
    }

    const sampler = (filter: GPUFilterMode) => device.createSampler({
      minFilter: filter, magFilter: filter, addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge',
    });
    this.samplers = { nearest: sampler('nearest'), linear: sampler('linear') };

    this.keyboardTexture = device.createTexture({
      size: [256, 3], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.emptyTexture = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING });

    const usesFont = project.passes.some((p) => Object.values(p.inputs).some((i) => i && 'font' in i));
    this.fontTexture = usesFont ? this.createFontTexture() : null;

    device.lost.then((info) => {
      if (info.reason === 'destroyed')
        return;
      console.error('WebGPU device lost:', info.message);
      this.lost = true;
      this.Pause();
    });

    this.listen();
  }

  get IsRunning() { return this.running; }

  Play() {
    if (this.running || this.lost)
      return;
    this.running = true;
    this.lastNow = null;
    this.rateStart = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  Pause() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** Stops, lets go of the page's events and releases the GPU. */
  Dispose() {
    this.Pause();
    for (const off of this.detach)
      off();
    this.context.unconfigure();
    this.device.destroy();
  }

  private readonly tick = (now: number) => {
    if (!this.running)
      return;
    // Real time between frames, capped so a stall (a background tab) doesn't jump the simulation.
    const dt = this.lastNow === null ? 1 / 60 : Math.min((now - this.lastNow) / 1000, 0.1);
    this.lastNow = now;
    // Frames over the last half second or more.
    this.rateFrames++;
    if (now - this.rateStart >= 500) {
      if (this.rateStart)
        this.FrameRate = this.rateFrames * 1000 / (now - this.rateStart);
      this.rateStart = now;
      this.rateFrames = 0;
    }
    this.resize();
    this.draw(dt);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private draw(dt: number) {
    const device = this.device, W = this.width, H = this.height;
    if (!W || !H)
      return;
    device.queue.writeTexture({ texture: this.keyboardTexture }, this.keyboard, { bytesPerRow: 256 }, [256, 3]);
    const date = new Date();
    const seconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000;

    const f32 = new Float32Array(this.uniformData), i32 = new Int32Array(this.uniformData);
    f32.set([W, H, 1, this.time, dt, this.FrameRate || 60]);
    i32[6] = this.frame;
    f32[7] = 44100;
    f32.set(this.mouse, 8);
    f32.set([date.getFullYear(), date.getMonth(), date.getDate(), seconds], 12);

    const encoder = device.createCommandEncoder();
    for (const compiled of this.passes) {
      const { pass, pipeline, uniforms } = compiled;
      const textures: GPUTexture[] = [], filters: ('nearest' | 'linear')[] = [];
      for (const channel of [0, 1, 2, 3] as const) {
        const input = pass.inputs[channel];
        let texture = this.emptyTexture, filter: 'nearest' | 'linear' = 'nearest', w = 0, h = 0;
        if (input && 'buffer' in input) {
          const buffer = this.buffers.get(input.buffer);
          if (buffer) {
            texture = buffer.read; filter = input.filter; w = W; h = H;
          }
        } else if (input && 'keyboard' in input) {
          texture = this.keyboardTexture; w = 256; h = 3;
        } else if (input && 'font' in input && this.fontTexture) {
          texture = this.fontTexture; filter = 'linear'; w = h = 1024;
        }
        textures.push(texture);
        filters.push(filter);
        f32.set([w, h, 1, 0], 16 + channel * 4);
      }
      device.queue.writeBuffer(uniforms, 0, this.uniformData);

      const buffer = this.buffers.get(pass.name);
      const target = buffer ? buffer.write : this.context.getCurrentTexture();
      const renderPass = encoder.beginRenderPass({
        colorAttachments: [{ view: target.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }],
      });
      renderPass.setPipeline(pipeline);
      renderPass.setBindGroup(0, this.bindGroup(compiled, textures, filters));
      renderPass.draw(3);
      renderPass.end();
      // Later passes, and this one next frame, read what it just drew.
      if (buffer)
        [buffer.read, buffer.write] = [buffer.write, buffer.read];
    }
    device.queue.submit([encoder.finish()]);

    this.frame++;
    this.time += dt;
    // Shadertoy's conventions: a click's w is positive for its first frame
    // only; "pressed this frame" lasts one frame.
    if (this.mouse[3] > 0)
      this.mouse[3] = -this.mouse[3];
    if (this.mouse[2] > 0)
      this.pressDrawn = true;
    if (this.releasePending && this.pressDrawn)
      this.endPress();
    this.keyboard.fill(0, 256, 512);
  }

  /** The pass's bind group for these channel textures, made once per ping-pong phase. */
  private bindGroup(compiled: CompiledPass, textures: GPUTexture[], filters: ('nearest' | 'linear')[]) {
    let cached = compiled.groups.find((g) => g.textures.every((t, i) => t === textures[i]));
    if (!cached) {
      const entries: GPUBindGroupEntry[] = [{ binding: 0, resource: { buffer: compiled.uniforms } }];
      textures.forEach((texture, channel) => {
        entries.push({ binding: 1 + channel, resource: texture.createView() });
        entries.push({ binding: 5 + channel, resource: this.samplers[filters[channel]] });
      });
      cached = { textures, group: this.device.createBindGroup({ label: compiled.pass.name, layout: compiled.layout, entries }) };
      // Two phases at most; older groups hold textures a resize destroyed.
      compiled.groups = [cached, ...compiled.groups].slice(0, 2);
    }
    return cached.group;
  }

  /** Matches the drawing size to the canvas's, within maxPixels; keeps the buffers' contents. */
  private resize() {
    const dpr = window.devicePixelRatio || 1;
    let w = this.canvas.clientWidth * dpr, h = this.canvas.clientHeight * dpr;
    if (w <= 0 || h <= 0)
      return;
    const fit = Math.min(1, Math.sqrt(this.maxPixels / (w * h)));
    const limit = this.device.limits.maxTextureDimension2D;
    w = Math.min(limit, Math.max(this.minWidth, Math.round(w * fit)));
    h = Math.min(limit, Math.max(1, Math.round(h * fit)));
    if (w === this.width && h === this.height)
      return;
    const encoder = this.device.createCommandEncoder();
    const old: GPUTexture[] = [];
    for (const buffer of this.buffers.values()) {
      const read = this.createTarget(buffer.format, w, h);
      // Carry over what fits from row 0 up: state a buffer keeps in its texels survives.
      if (this.width && this.height)
        encoder.copyTextureToTexture({ texture: buffer.read }, { texture: read }, [Math.min(w, this.width), Math.min(h, this.height)]);
      old.push(buffer.read, buffer.write);
      buffer.read = read;
      buffer.write = this.createTarget(buffer.format, w, h);
    }
    this.device.queue.submit([encoder.finish()]);
    for (const texture of old)
      texture.destroy();
    this.canvas.width = this.width = w;
    this.canvas.height = this.height = h;
  }

  /** Builds every pass's pipeline; rejects with an UnsupportedError if one doesn't compile. */
  private async compile(project: ShaderProject, canvasFormat: GPUTextureFormat) {
    const device = this.device;
    const commonLines = project.common.split('\n').length;
    // Where a module line came from, for compiler messages.
    const where = (pass: ShaderPass, line: number) => {
      line -= headerLines;
      if (line < 1) return `player header`;
      if (line <= commonLines) return `Common line ${line}`;
      line -= commonLines;
      return `${pass.name} line ${line}`;
    };

    this.passes = await Promise.all(project.passes.map(async (pass): Promise<CompiledPass> => {
      let code: string;
      try {
        code = Preprocess(header + project.common + '\n' + pass.code + footer(pass.name === 'Image'));
      } catch (e) {
        console.error(`${pass.name}:`, e);
        throw new UnsupportedError(`The shader's ${pass.name} pass did not compile.`);
      }
      const module = device.createShaderModule({ label: pass.name, code });
      const info = await module.getCompilationInfo();
      for (const m of info.messages)
        (m.type === 'error' ? console.error : console.warn)(`${pass.name}, ${where(pass, m.lineNum)}:${m.linePos}: ${m.message}`);
      if (info.messages.some((m) => m.type === 'error'))
        throw new UnsupportedError(`The shader's ${pass.name} pass did not compile on this device.`);

      const layout = device.createBindGroupLayout({
        label: pass.name,
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
          ...([0, 1, 2, 3] as const).flatMap((channel): GPUBindGroupLayoutEntry[] => {
            const filterable = this.filterable(pass.inputs[channel]);
            return [
              { binding: 1 + channel, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: filterable ? 'float' : 'unfilterable-float' } },
              { binding: 5 + channel, visibility: GPUShaderStage.FRAGMENT, sampler: { type: filterable ? 'filtering' : 'non-filtering' } },
            ];
          }),
        ],
      });
      const buffer = this.buffers.get(pass.name);
      let pipeline: GPURenderPipeline;
      try {
        pipeline = await device.createRenderPipelineAsync({
          label: pass.name,
          layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
          vertex: { module, entryPoint: 'shadertoyVertex' },
          fragment: { module, entryPoint: 'shadertoyFragment', targets: [{ format: buffer ? buffer.format : canvasFormat }] },
          primitive: { topology: 'triangle-list' },
        });
      } catch (e) {
        console.error(`${pass.name}:`, e);
        throw new UnsupportedError(`The shader's ${pass.name} pass did not compile on this device.`);
      }
      const uniforms = device.createBuffer({ label: pass.name, size: uniformSize, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      return { pass, pipeline, layout, uniforms, groups: [] };
    }));
  }

  /** Whether a channel's texture can be sampled linearly (full floats can't without float32-filterable). */
  private filterable(input: ChannelSource | undefined) {
    if (input && 'buffer' in input) {
      const buffer = this.buffers.get(input.buffer);
      return !buffer || buffer.format !== 'rgba32float' || this.device.features.has('float32-filterable');
    }
    return true;
  }

  private createTarget(format: GPUTextureFormat, w: number, h: number) {
    // New textures start cleared to zero, as Shadertoy's buffers do.
    return this.device.createTexture({
      size: [w, h], format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    });
  }

  private createFontTexture() {
    const image = CreateFontAtlas();
    const texture = this.device.createTexture({
      size: [image.width, image.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    // Shadertoy flips images vertically: the atlas's top row is at v = 1, the texture's last row.
    const rowBytes = image.width * 4;
    const flipped = new Uint8Array(image.data.length);
    for (let y = 0; y < image.height; y++)
      flipped.set(image.data.subarray(y * rowBytes, (y + 1) * rowBytes), (image.height - 1 - y) * rowBytes);
    this.device.queue.writeTexture({ texture }, flipped, { bytesPerRow: rowBytes }, [image.width, image.height]);
    return texture;
  }

  // Shadertoy's iMouse: a press sets xy and zw to the point; while held, xy
  // follows it; on release z and w go negative.
  private press(x: number, y: number) {
    this.mouse.splice(0, 4, x, y, x, y);
    this.pressDrawn = false;
    this.releasePending = false;
  }

  private move(x: number, y: number) {
    if (this.mouse[2] <= 0)
      return;
    this.mouse[0] = x;
    this.mouse[1] = y;
  }

  /** Ends the press, after at least one frame has seen it, so a quick tap between frames still registers. */
  private release() {
    if (this.pressDrawn)
      this.endPress();
    else
      this.releasePending = true;
  }

  private endPress() {
    this.releasePending = false;
    this.mouse[2] = -Math.abs(this.mouse[2]);
    this.mouse[3] = -Math.abs(this.mouse[3]);
  }

  /** Mouse, touch and keyboard input, in Shadertoy's forms. */
  private listen() {
    const canvas = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Window, type: K, handler: (e: HTMLElementEventMap[K]) => void) => {
      target.addEventListener(type, handler as EventListener);
      this.detach.push(() => target.removeEventListener(type, handler as EventListener));
    };
    // Canvas pixels, from the bottom left.
    const position = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return [
        (clientX - rect.left) / rect.width * this.width,
        (1 - (clientY - rect.top) / rect.height) * this.height,
      ] as const;
    };

    // The mouse, and pens: pointer events.
    on(canvas, 'pointerdown', (e) => {
      // Touches come through the touch events below.
      if (e.pointerType === 'touch' || this.pointerId !== null)
        return;
      this.pointerId = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      canvas.focus();
      this.press(...position(e.clientX, e.clientY));
      e.preventDefault();
    });
    on(canvas, 'pointermove', (e) => {
      if (e.pointerId === this.pointerId)
        this.move(...position(e.clientX, e.clientY));
    });
    const pointerUp = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId)
        return;
      this.pointerId = null;
      this.release();
    };
    on(canvas, 'pointerup', pointerUp);
    on(canvas, 'pointercancel', pointerUp);

    // Touchscreens: the first finger down acts as the mouse, pressed while it
    // touches. Handling the touch events themselves (not passive) keeps the
    // browser from scrolling, zooming or sending its own mouse events.
    const finger = (list: TouchList) => Array.from(list).find((t) => t.identifier === this.touchId);
    const onTouch = (type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', handler: (e: TouchEvent) => void) => {
      const listener = (e: Event) => handler(e as TouchEvent);
      canvas.addEventListener(type, listener, { passive: false });
      this.detach.push(() => canvas.removeEventListener(type, listener));
    };
    onTouch('touchstart', (e) => {
      e.preventDefault();
      if (this.touchId !== null)
        return;
      const touch = e.changedTouches[0];
      this.touchId = touch.identifier;
      canvas.focus();
      this.press(...position(touch.clientX, touch.clientY));
    });
    onTouch('touchmove', (e) => {
      e.preventDefault();
      const touch = finger(e.changedTouches);
      if (touch)
        this.move(...position(touch.clientX, touch.clientY));
    });
    const touchEnd = (e: TouchEvent) => {
      const touch = finger(e.changedTouches);
      if (!touch)
        return;
      e.preventDefault();
      this.touchId = null;
      this.move(...position(touch.clientX, touch.clientY));
      this.release();
    };
    onTouch('touchend', touchEnd);
    onTouch('touchcancel', touchEnd);
    // A long press would otherwise open the browser's menu over the canvas.
    on(canvas, 'contextmenu', (e) => e.preventDefault());

    // Keys reach the shader only while the canvas has focus, so the page's own keys keep working.
    on(canvas, 'keydown', (e) => {
      const code = e.keyCode;
      if (code >= 256 || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab')
        return;
      if (!this.keyboard[code]) {
        this.keyboard[256 + code] = 255;
        this.keyboard[512 + code] ^= 255;
      }
      this.keyboard[code] = 255;
      e.preventDefault();
    });
    on(canvas, 'keyup', (e) => {
      if (e.keyCode < 256)
        this.keyboard[e.keyCode] = 0;
    });
    // Keys held when focus leaves would otherwise stay down.
    on(canvas, 'blur', () => this.keyboard.fill(0, 0, 256));
  }
}
