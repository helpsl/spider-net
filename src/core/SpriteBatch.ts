import { mat4, type ReadonlyVec2 } from "gl-matrix";
import type Color from "../types/Color";
import type Texture2D from "../types/Texture2D";
import type GraphicsDevice from "./GraphicsDevice";
import { UniformRing } from "./GraphicsDevice";
import type SpriteFont from "./SpriteFont";
import UniformStruct from "./UniformStruct";

export const enum SpriteEffects {
  None,
}

/** Per-draw transform: where the origin lands, and how the sprite turns and scales about it. */
interface Placement {
  position: ReadonlyVec2;
  rotation: number;
  origin: ReadonlyVec2;
  scale: ReadonlyVec2;
}

function toScaleVector(scale: number | ReadonlyVec2 | undefined): ReadonlyVec2 {
  if (scale === undefined)
    return [1, 1];
  return typeof scale === 'number' ? [scale, scale] : scale;
}

/** Quads per draw: a string's glyphs go in one draw (longer strings in several). */
const QuadsPerDraw = 64;

/**
 * One draw's quads, sharing a transform and tint: each quad's rectangle in
 * sprite space, the part of the texture it shows, and (fonts) its layer.
 */
const Sprites = new UniformStruct(`struct Sprites {
  matrix: mat4x4f,
  color: vec4f,                         // tint, premultiplied by its alpha (textures are premultiplied too)
  rects: array<vec4f, ${QuadsPerDraw}>,  // x, y, width, height in sprite space
  texRects: array<vec4f, ${QuadsPerDraw}>,  // the part of the texture: offset and scale of 0..1
  layers: array<vec4f, ${QuadsPerDraw / 4}>,  // the texture array's layer (fonts), four to a vec4
}`);
const RectsAt = Sprites.OffsetOf('rects'), TexRectsAt = Sprites.OffsetOf('texRects'), LayersAt = Sprites.OffsetOf('layers');

function shader(array: boolean) {
  return `
${Sprites.WGSL}
@group(0) @binding(0) var<uniform> sprites: Sprites;
@group(1) @binding(0) var picture: ${array ? 'texture_2d_array<f32>' : 'texture_2d<f32>'};
@group(1) @binding(1) var pictureSampler: sampler;

struct Out { @builtin(position) position: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) layer: i32 };

@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) quad: u32) -> Out {
  // A unit quad, (0,0) to (1,1), as a strip; placed as this quad's rectangle.
  let corner = vec2f(f32(i >> 1u), f32(i & 1u));
  let rect = sprites.rects[quad];
  let tex = sprites.texRects[quad];
  var out: Out;
  out.position = sprites.matrix * vec4f(rect.xy + corner * rect.zw, 0.0, 1.0);
  out.uv = tex.xy + tex.zw * corner;
  out.layer = i32(sprites.layers[quad / 4u][quad % 4u]);
  return out;
}

@fragment fn fs(in: Out) -> @location(0) vec4f {
  return ${array ? 'textureSample(picture, pictureSampler, in.uv, in.layer)' : 'textureSample(picture, pictureSampler, in.uv)'} * sprites.color;
}`;
}

/**
 * Draws textured and text sprites in screen pixels, (0,0) at the top left,
 * into the frame pass (GraphicsDevice.Pass), over whatever's there.
 *
 * Coordinates follow XNA's SpriteBatch: `origin` is a point in the sprite's
 * own pixels that is placed at `position`; rotation (radians, clockwise on
 * screen) and scale are applied around it.
 */
export default class SpriteBatch {
  private readonly pipeline;
  private readonly fontPipeline;
  private readonly uniformsGroup;
  private readonly pictures = new WeakMap<GPUTextureView, GPUBindGroup>();
  private readonly projection = mat4.create();
  private readonly matrix = mat4.create();

  /**
   * @param width,height The screen coordinates sprites are drawn in
   * (Game.BackBufferWidth/Height); they're scaled to the drawing buffer.
   * Without them, drawing-buffer pixels.
   */
  constructor(private readonly gpu: GraphicsDevice, private readonly width?: number, private readonly height?: number) {
    const device = gpu.Device;
    const uniformsLayout = device.createBindGroupLayout({ entries: [UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT)] });
    const pictureLayout = (array: boolean) => device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: array ? '2d-array' : '2d' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const blend: GPUBlendState = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    };
    const make = (array: boolean) => {
      const module = gpu.CreateShaderModule(shader(array), array ? 'sprite font' : 'sprite');
      const layout = pictureLayout(array);
      return {
        layout,
        pipeline: device.createRenderPipeline({
          label: array ? 'sprite font' : 'sprite',
          layout: device.createPipelineLayout({ bindGroupLayouts: [uniformsLayout, layout] }),
          vertex: { module, entryPoint: 'vs' },
          fragment: { module, entryPoint: 'fs', ...gpu.FrameTargets({ blend }) },
          primitive: { topology: 'triangle-strip' },
          depthStencil: gpu.FrameTargets({ depthWrite: false, depthCompare: 'always' }).depthStencil,
          multisample: gpu.FrameTargets().multisample,
        }),
      };
    };
    this.pipeline = make(false);
    this.fontPipeline = make(true);
    this.uniformsGroup = device.createBindGroup({ layout: uniformsLayout, entries: [gpu.Uniforms.Binding(0, Sprites.Size)] });
  }

  Begin() {
    mat4.orthoZO(this.projection, 0, this.width ?? this.gpu.Width, this.height ?? this.gpu.Height, 0, -1, 1);
  }

  End() { }

  private pictureGroup(texture: Texture2D, font: boolean) {
    let group = this.pictures.get(texture.view);
    if (!group) {
      group = this.gpu.Device.createBindGroup({
        layout: (font ? this.fontPipeline : this.pipeline).layout,
        entries: [
          { binding: 0, resource: texture.view },
          { binding: 1, resource: this.gpu.Sampler(font ? { minFilter: 'linear', magFilter: 'linear' } : { minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' }) },
        ],
      });
      this.pictures.set(texture.view, group);
    }
    return group;
  }

  /**
   * Starts a draw of up to QuadsPerDraw quads with `placement` and `color`:
   * add them with addQuad, then drawQuads.
   */
  private beginQuads(placement: Placement, color: Color) {
    const m = this.matrix;
    mat4.translate(m, this.projection, [placement.position[0], placement.position[1], 0]);
    mat4.rotateZ(m, m, placement.rotation);
    mat4.scale(m, m, [placement.scale[0], placement.scale[1], 1]);
    mat4.translate(m, m, [-placement.origin[0], -placement.origin[1], 0]);
    const [r, g, b, a] = color;
    const { offset, data } = this.gpu.Uniforms.Alloc(Sprites.Size);
    Sprites.Write(data, { matrix: m, color: [r * a, g * a, b * a, a] });
    this.quads = { offset, data, count: 0 };
  }

  /** One quad: `width` x `height` pixels at (x, y) in sprite space, showing part of the texture (offset and scale of 0..1). */
  private addQuad(x: number, y: number, width: number, height: number, u: number, v: number, uScale: number, vScale: number, layer: number) {
    const { data, count } = this.quads!;
    const r = RectsAt + count * 4, t = TexRectsAt + count * 4;
    data[r] = x; data[r + 1] = y; data[r + 2] = width; data[r + 3] = height;
    data[t] = u; data[t + 1] = v; data[t + 2] = uScale; data[t + 3] = vScale;
    data[LayersAt + count] = layer;
    this.quads!.count++;
  }

  private drawQuads() {
    const quads = this.quads;
    this.quads = null;
    if (!quads?.count)
      return;
    const pass = this.gpu.Pass;
    pass.setBindGroup(0, this.uniformsGroup, [quads.offset]);
    pass.draw(4, quads.count);
  }

  private quads: { offset: number, data: Float32Array, count: number } | null = null;

  Draw(texture: Texture2D, position: ReadonlyVec2, _sourceRectangle: null, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const pass = this.gpu.Pass;
    pass.setPipeline(this.pipeline.pipeline);
    pass.setBindGroup(1, this.pictureGroup(texture, false));
    this.beginQuads({ position, rotation, origin, scale: toScaleVector(scale) }, color);
    this.addQuad(0, 0, texture.Width, texture.Height, 0, 0, 1, 1, 0);
    this.drawQuads();
  }

  DrawString(spriteFont: SpriteFont, text: string, position: ReadonlyVec2, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const { Texture } = spriteFont;
    const pass = this.gpu.Pass;
    pass.setPipeline(this.fontPipeline.pipeline);
    pass.setBindGroup(1, this.pictureGroup(Texture, true));
    const placement: Placement = { position, rotation, origin, scale: toScaleVector(scale) };
    // The string's glyphs in as few draws as possible: QuadsPerDraw at a time.
    for (const { glyph, x, y } of spriteFont.LayoutGlyphs(text)) {
      const { BoundsInTexture: bounds } = glyph;
      if (bounds.Width === 0 || bounds.Height === 0)
        continue;
      if (!this.quads)
        this.beginQuads(placement, color);
      this.addQuad(x, y, bounds.Width, bounds.Height,
        bounds.X * Texture.TexelWidth, bounds.Y * Texture.TexelHeight, bounds.Width * Texture.TexelWidth, bounds.Height * Texture.TexelHeight, glyph.Index);
      if (this.quads!.count === QuadsPerDraw)
        this.drawQuads();
    }
    this.drawQuads();
  }
}
