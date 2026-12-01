import type Color from "../types/Color";

/**
 * The WebGPU device and the canvas it draws to, in the spirit of XNA's
 * GraphicsDevice: everything a game draws goes through here.
 *
 * - Each frame (BeginFrame ... EndFrame) has one command encoder. Work that
 *   must come before the frame's drawing (compute passes, copies, drawing
 *   into textures) is recorded into `Encoder` before the first use of
 *   `Pass`, which begins the frame's render pass on the canvas: 4×
 *   multisampled colour (resolved into the canvas) and depth
 *   (DepthFormat), cleared to ClearColor and the far plane.
 * - Work at any other time (bakes on load, a picture drawn mid-frame) uses
 *   its own encoder: RunNow records and submits one at once, so it's done
 *   before the frame's commands, which are submitted at EndFrame.
 * - Uniforms: per-draw values go into Uniforms, a ring buffer allocated
 *   afresh each frame (UniformRing), bound with a dynamic offset. Its data
 *   is written to the GPU before anything that uses it is submitted.
 *
 * Coordinates are WebGPU's: clip-space depth 0..1 (use mat4.perspectiveZO
 * and orthoZO), and textures drawn into have their first row at the top
 * (clip y = +1), unlike WebGL's.
 */
export default class GraphicsDevice {
  static readonly DepthFormat: GPUTextureFormat = 'depth32float';
  /** Multisampling of the frame's render pass (WebGPU allows 1 or 4). */
  static readonly SampleCount = 4;

  readonly Device: GPUDevice;
  readonly Context: GPUCanvasContext;
  readonly Canvas: HTMLCanvasElement;
  /** The canvas's texture format (the frame pass's colour target). */
  readonly Format: GPUTextureFormat;
  readonly Uniforms: UniformRing;
  /** The frame pass's colour, cleared at the start of each frame. */
  ClearColor: Color = [0, 0, 0, 1];

  private encoder: GPUCommandEncoder | null = null;
  private pass: GPURenderPassEncoder | null = null;
  private msaaTexture: GPUTexture | null = null;
  private depthTexture: GPUTexture | null = null;
  private readonly samplers = new Map<string, GPUSampler>();
  private mipmapper: Mipmapper | null = null;

  private constructor(device: GPUDevice, canvas: HTMLCanvasElement, context: GPUCanvasContext, format: GPUTextureFormat) {
    this.Device = device;
    this.Canvas = canvas;
    this.Context = context;
    this.Format = format;
    this.Uniforms = new UniformRing(device);
    device.lost.then((info) => console.error(`WebGPU device lost (${info.reason}): ${info.message}`));
    device.addEventListener('uncapturederror', (event) => console.error('WebGPU:', (event as GPUUncapturedErrorEvent).error.message));
  }

  /** Opens the GPU and sets the canvas up for it. */
  static async Create(canvas: HTMLCanvasElement): Promise<GraphicsDevice> {
    if (!navigator.gpu)
      throw new UnsupportedError('This browser does not support WebGPU.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter)
      throw new UnsupportedError('No WebGPU graphics adapter is available.');
    const wanted: GPUFeatureName[] = ['float32-filterable', 'rg11b10ufloat-renderable'];
    const device = await adapter.requestDevice({
      requiredFeatures: wanted.filter((f) => adapter.features.has(f)),
      requiredLimits: {
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
        maxVertexAttributes: adapter.limits.maxVertexAttributes,
        maxInterStageShaderVariables: adapter.limits.maxInterStageShaderVariables,
        maxColorAttachmentBytesPerSample: adapter.limits.maxColorAttachmentBytesPerSample,
      },
    });
    const context = canvas.getContext('webgpu');
    if (!context)
      throw new UnsupportedError('The canvas could not be set up for WebGPU.');
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });
    return new GraphicsDevice(device, canvas, context, format);
  }

  /** The drawing buffer's size in pixels (the canvas's). */
  get Width() {
    return this.Canvas.width;
  }

  get Height() {
    return this.Canvas.height;
  }

  /** Starts a frame: a fresh encoder and uniform ring. */
  BeginFrame() {
    this.Uniforms.Reset();
    this.encoder = this.Device.createCommandEncoder({ label: 'frame' });
    this.pass = null;
  }

  /**
   * The frame's encoder, for work before its render pass (compute, copies,
   * passes into textures). Once Pass has begun, use RunNow instead.
   */
  get Encoder(): GPUCommandEncoder {
    if (!this.encoder)
      throw new Error('GraphicsDevice: no frame begun');
    if (this.pass)
      throw new Error('GraphicsDevice: the frame pass has begun; record other work with RunNow');
    return this.encoder;
  }

  /** Whether the frame's render pass has begun. */
  get PassBegun() {
    return this.pass !== null;
  }

  /** The frame's render pass on the canvas (begun on first use). */
  get Pass(): GPURenderPassEncoder {
    if (this.pass)
      return this.pass;
    if (!this.encoder)
      throw new Error('GraphicsDevice: no frame begun');
    const { width, height } = this.Canvas;
    if (!this.msaaTexture || this.msaaTexture.width !== width || this.msaaTexture.height !== height) {
      this.msaaTexture?.destroy();
      this.depthTexture?.destroy();
      this.msaaTexture = this.Device.createTexture({ label: 'frame colour', size: [width, height], format: this.Format, sampleCount: GraphicsDevice.SampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      this.depthTexture = this.Device.createTexture({ label: 'frame depth', size: [width, height], format: GraphicsDevice.DepthFormat, sampleCount: GraphicsDevice.SampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    }
    const [r, g, b, a] = this.ClearColor;
    this.pass = this.encoder.beginRenderPass({
      label: 'frame',
      colorAttachments: [{
        view: this.msaaTexture.createView(),
        resolveTarget: this.Context.getCurrentTexture().createView(),
        clearValue: { r, g, b, a },
        loadOp: 'clear',
        storeOp: 'discard',
      }],
      depthStencilAttachment: { view: this.depthTexture!.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    return this.pass;
  }

  /** Ends the frame: finishes its pass and submits it (with the uniforms it used). */
  EndFrame() {
    if (!this.encoder)
      return;
    void this.Pass;   // even an empty frame clears the canvas
    this.pass!.end();
    this.pass = null;
    const commands = this.encoder.finish();
    this.encoder = null;
    this.Uniforms.Flush();
    this.Device.queue.submit([commands]);
  }

  /** Records work with its own encoder and submits it now (before the current frame's). */
  RunNow(record: (encoder: GPUCommandEncoder) => void, label = 'now') {
    const encoder = this.Device.createCommandEncoder({ label });
    record(encoder);
    this.Uniforms.Flush();
    this.Device.queue.submit([encoder.finish()]);
  }

  /** The settings a pipeline needs to draw in the frame pass: its target, depth and multisampling. */
  FrameTargets(options: { blend?: GPUBlendState, writeMask?: number, depthWrite?: boolean, depthCompare?: GPUCompareFunction, alphaToCoverage?: boolean } = {}) {
    return {
      targets: [{ format: this.Format, blend: options.blend, writeMask: options.writeMask }] as GPUColorTargetState[],
      depthStencil: { format: GraphicsDevice.DepthFormat, depthWriteEnabled: options.depthWrite ?? true, depthCompare: options.depthCompare ?? 'less' } as GPUDepthStencilState,
      multisample: { count: GraphicsDevice.SampleCount, alphaToCoverageEnabled: options.alphaToCoverage ?? false } as GPUMultisampleState,
    };
  }

  /** Compiles WGSL, logging any errors with the lines they're on. */
  CreateShaderModule(code: string, label?: string): GPUShaderModule {
    const module = this.Device.createShaderModule({ code, label });
    void module.getCompilationInfo().then((info) => {
      const errors = info.messages.filter((m) => m.type === 'error');
      if (!errors.length)
        return;
      const lines = code.split('\n');
      for (const m of errors)
        console.error(`WGSL ${label ?? ''} ${m.lineNum}:${m.linePos}: ${m.message}\n  ${lines[m.lineNum - 1] ?? ''}`);
    });
    return module;
  }

  /** A GPU buffer holding `data`. */
  CreateBuffer(data: ArrayBufferView | ArrayBuffer, usage: number, label?: string): GPUBuffer {
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const buffer = this.Device.createBuffer({ label, size: Math.max(4, Math.ceil(bytes.byteLength / 4) * 4), usage: usage | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    new Uint8Array(buffer.getMappedRange()).set(bytes);
    buffer.unmap();
    return buffer;
  }

  /** A sampler, shared by everything that asks for the same settings. */
  Sampler(descriptor: GPUSamplerDescriptor = {}): GPUSampler {
    const key = JSON.stringify(descriptor);
    let sampler = this.samplers.get(key);
    if (!sampler) {
      sampler = this.Device.createSampler(descriptor);
      this.samplers.set(key, sampler);
    }
    return sampler;
  }

  /** Mipmap levels for a texture of this size (down to 1×1). */
  static MipLevels(width: number, height: number) {
    return Math.floor(Math.log2(Math.max(width, height))) + 1;
  }

  /**
   * Fills a texture's mipmap levels 1..n from level 0 (each a box filter of
   * the one above), for each of its layers. The texture needs
   * RENDER_ATTACHMENT and TEXTURE_BINDING usage and a filterable format.
   */
  GenerateMipmaps(texture: GPUTexture, encoder?: GPUCommandEncoder) {
    this.mipmapper ??= new Mipmapper(this);
    if (encoder)
      this.mipmapper.Generate(encoder, texture);
    else
      this.RunNow((e) => this.mipmapper!.Generate(e, texture), 'mipmaps');
  }

  /**
   * Copies a texture's level 0 (one layer) back to the CPU: tightly packed
   * rows, top row first. `bytesPerTexel`: 4 for rgba8, 16 for rgba32float...
   */
  async ReadTexture(texture: GPUTexture, bytesPerTexel = 4, layer = 0, mipLevel = 0): Promise<Uint8Array> {
    const width = Math.max(1, texture.width >> mipLevel), height = Math.max(1, texture.height >> mipLevel);
    const rowBytes = width * bytesPerTexel;
    const paddedRow = Math.ceil(rowBytes / 256) * 256;
    const buffer = this.Device.createBuffer({ size: paddedRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    this.RunNow((encoder) => encoder.copyTextureToBuffer({ texture, mipLevel, origin: [0, 0, layer] }, { buffer, bytesPerRow: paddedRow }, [width, height]), 'read texture');
    await buffer.mapAsync(GPUMapMode.READ);
    const mapped = new Uint8Array(buffer.getMappedRange());
    const result = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++)
      result.set(mapped.subarray(y * paddedRow, y * paddedRow + rowBytes), y * rowBytes);
    buffer.unmap();
    buffer.destroy();
    return result;
  }
}

/** Thrown when the browser or machine can't run WebGPU: say so to the player instead of failing quietly. */
export class UnsupportedError extends Error { }

/**
 * Per-draw uniforms for a frame: one buffer, allocated from the start each
 * frame, in steps of the device's offset alignment (256 bytes). Fill the
 * returned view, and bind the buffer with the returned offset as a dynamic
 * offset (a bind group made with Binding, layout from Layout). The data is
 * staged on the CPU and written to the GPU (Flush) before anything that
 * uses it is submitted.
 */
export class UniformRing {
  /** Bytes the ring holds; a frame that needs more stops getting uniforms (and says so). */
  static readonly Size = 8 << 20;
  static readonly Alignment = 256;
  readonly Buffer: GPUBuffer;
  private readonly staging = new ArrayBuffer(UniformRing.Size);
  private used = 0;
  private flushed = 0;
  private warned = false;

  constructor(private readonly device: GPUDevice) {
    this.Buffer = device.createBuffer({ label: 'uniform ring', size: UniformRing.Size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  Reset() {
    this.used = 0;
    this.flushed = 0;
  }

  /** Space for `bytes` of uniforms: a view to fill, and its offset in Buffer. */
  Alloc(bytes: number): { offset: number, data: Float32Array } {
    const size = Math.ceil(bytes / UniformRing.Alignment) * UniformRing.Alignment;
    if (this.used + size > UniformRing.Size) {
      if (!this.warned) {
        console.error('UniformRing: out of space this frame');
        this.warned = true;
      }
      return { offset: 0, data: new Float32Array(bytes / 4) };
    }
    const offset = this.used;
    this.used += size;
    return { offset, data: new Float32Array(this.staging, offset, bytes / 4) };
  }

  /** Writes what's been allocated since the last flush to the GPU. */
  Flush() {
    if (this.used > this.flushed) {
      this.device.queue.writeBuffer(this.Buffer, this.flushed, this.staging, this.flushed, this.used - this.flushed);
      this.flushed = this.used;
    }
  }

  /** A bind group layout entry for a ring-bound uniform struct. */
  static LayoutEntry(binding: number, visibility: number): GPUBindGroupLayoutEntry {
    return { binding, visibility, buffer: { type: 'uniform', hasDynamicOffset: true } };
  }

  /** The bind group entry binding a struct of `bytes` from the ring (with a dynamic offset). */
  Binding(binding: number, bytes: number): GPUBindGroupEntry {
    return { binding, resource: { buffer: this.Buffer, offset: 0, size: bytes } };
  }
}

/** Generates mipmaps by drawing each level from the one above (see GraphicsDevice.GenerateMipmaps). */
class Mipmapper {
  private readonly pipelines = new Map<GPUTextureFormat, GPURenderPipeline>();
  private readonly module: GPUShaderModule;
  private readonly sampler: GPUSampler;

  constructor(private readonly gpu: GraphicsDevice) {
    this.module = gpu.CreateShaderModule(`
struct Out { @builtin(position) position: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let corner = vec2f(f32(i & 1u), f32(i >> 1u));
  var out: Out;
  out.position = vec4f(corner * vec2f(4.0, -4.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.uv = corner * 2.0;
  return out;
}
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var linear: sampler;
@fragment fn fs(in: Out) -> @location(0) vec4f {
  return textureSampleLevel(source, linear, in.uv, 0.0);
}`, 'mipmaps');
    this.sampler = gpu.Sampler({ minFilter: 'linear', magFilter: 'linear' });
  }

  private pipeline(format: GPUTextureFormat) {
    let pipeline = this.pipelines.get(format);
    if (!pipeline) {
      pipeline = this.gpu.Device.createRenderPipeline({
        label: `mipmaps ${format}`,
        layout: 'auto',
        vertex: { module: this.module, entryPoint: 'vs' },
        fragment: { module: this.module, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      });
      this.pipelines.set(format, pipeline);
    }
    return pipeline;
  }

  Generate(encoder: GPUCommandEncoder, texture: GPUTexture) {
    const pipeline = this.pipeline(texture.format);
    for (let layer = 0; layer < texture.depthOrArrayLayers; layer++)
      for (let level = 1; level < texture.mipLevelCount; level++) {
        const bindGroup = this.gpu.Device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: texture.createView({ dimension: '2d', baseMipLevel: level - 1, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }) },
            { binding: 1, resource: this.sampler },
          ],
        });
        const pass = encoder.beginRenderPass({
          colorAttachments: [{
            view: texture.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }),
            loadOp: 'clear', storeOp: 'store',
          }],
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
      }
  }
}
