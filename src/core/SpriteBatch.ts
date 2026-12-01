import { mat4, vec2, type ReadonlyVec2 } from "gl-matrix";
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

const Sprite = new UniformStruct(`struct Sprite {
  matrix: mat4x4f,
  color: vec4f,       // tint, premultiplied by its alpha (textures are premultiplied too)
  texOffset: vec2f,   // the part of the texture: offset and scale of 0..1
  texScale: vec2f,
  layer: f32,         // the texture array's layer (fonts)
}`);

function shader(array: boolean) {
  return `
${Sprite.WGSL}
@group(0) @binding(0) var<uniform> sprite: Sprite;
@group(1) @binding(0) var picture: ${array ? 'texture_2d_array<f32>' : 'texture_2d<f32>'};
@group(1) @binding(1) var pictureSampler: sampler;

struct Out { @builtin(position) position: vec4f, @location(0) uv: vec2f };

@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  // A unit quad, (0,0) to (1,1), as a strip.
  let corner = vec2f(f32(i >> 1u), f32(i & 1u));
  var out: Out;
  out.position = sprite.matrix * vec4f(corner, 0.0, 1.0);
  out.uv = sprite.texOffset + sprite.texScale * corner;
  return out;
}

@fragment fn fs(in: Out) -> @location(0) vec4f {
  return ${array ? 'textureSample(picture, pictureSampler, in.uv, i32(sprite.layer))' : 'textureSample(picture, pictureSampler, in.uv)'} * sprite.color;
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
    this.uniformsGroup = device.createBindGroup({ layout: uniformsLayout, entries: [gpu.Uniforms.Binding(0, Sprite.Size)] });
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

  /** Draws one quad: `size` pixels at `offset` in sprite space, showing `texOffset`/`texScale` of the texture. */
  private drawQuad(placement: Placement, offset: ReadonlyVec2, size: ReadonlyVec2, color: Color, texOffset: ReadonlyVec2, texScale: ReadonlyVec2, layer: number) {
    const m = this.matrix;
    mat4.translate(m, this.projection, [placement.position[0], placement.position[1], 0]);
    mat4.rotateZ(m, m, placement.rotation);
    mat4.scale(m, m, [placement.scale[0], placement.scale[1], 1]);
    mat4.translate(m, m, [offset[0] - placement.origin[0], offset[1] - placement.origin[1], 0]);
    mat4.scale(m, m, [size[0], size[1], 1]);
    const [r, g, b, a] = color;
    const { offset: at, data } = this.gpu.Uniforms.Alloc(Sprite.Size);
    Sprite.Write(data, { matrix: m, color: [r * a, g * a, b * a, a], texOffset, texScale, layer });
    const pass = this.gpu.Pass;
    pass.setBindGroup(0, this.uniformsGroup, [at]);
    pass.draw(4);
  }

  Draw(texture: Texture2D, position: ReadonlyVec2, _sourceRectangle: null, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const pass = this.gpu.Pass;
    pass.setPipeline(this.pipeline.pipeline);
    pass.setBindGroup(1, this.pictureGroup(texture, false));
    this.drawQuad({ position, rotation, origin, scale: toScaleVector(scale) }, [0, 0], [texture.Width, texture.Height], color, [0, 0], [1, 1], 0);
  }

  DrawString(spriteFont: SpriteFont, text: string, position: ReadonlyVec2, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const { Texture } = spriteFont;
    const pass = this.gpu.Pass;
    pass.setPipeline(this.fontPipeline.pipeline);
    pass.setBindGroup(1, this.pictureGroup(Texture, true));
    const placement: Placement = { position, rotation, origin, scale: toScaleVector(scale) };
    for (const { glyph, x, y } of spriteFont.LayoutGlyphs(text)) {
      const { BoundsInTexture: bounds } = glyph;
      if (bounds.Width === 0 || bounds.Height === 0)
        continue;
      this.drawQuad(placement, vec2.fromValues(x, y), [bounds.Width, bounds.Height], color,
        [bounds.X * Texture.TexelWidth, bounds.Y * Texture.TexelHeight], [bounds.Width * Texture.TexelWidth, bounds.Height * Texture.TexelHeight], glyph.Index);
    }
  }
}
