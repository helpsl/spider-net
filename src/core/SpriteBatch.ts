import { mat4, type ReadonlyVec2 } from "gl-matrix";
import type Color from "../types/Color";
import type Texture2D from "../types/Texture2D";
import CreateBuffer from "../utils/CreateBuffer";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import CreateVertexArray from "../utils/CreateVertexArray";
import GetUniformLocation from "../utils/GetUniformLocation";
import type SpriteFont from "./SpriteFont";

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

/**
 * Quads per draw: a string's glyphs go in one draw (longer strings in
 * several). They're passed as uniform arrays, not a buffer: updating a
 * buffer the frame has already drawn from can make the GPU process end and
 * restart its render pass (costly on phones' tiled GPUs); uniforms don't.
 * 64 quads is 144 vectors, within the 256 every WebGL2 vertex shader has.
 */
const QuadsPerDraw = 64;

function shaders(array: boolean) {
  const vertex = `#version 300 es
layout(location = 0) in vec2 a_corner;   // a unit quad, (0,0) to (1,1)
uniform mat4 u_matrix;
// Per quad (the instance): its rectangle in sprite space (x, y, width,
// height); the part of the texture it shows (offset and scale of 0..1); its
// layer in a texture array (fonts), four to a vector.
uniform vec4 u_rects[${QuadsPerDraw}];
uniform vec4 u_texRects[${QuadsPerDraw}];
uniform vec4 u_layers[${QuadsPerDraw / 4}];
out vec2 v_texcoord;
flat out float v_layer;
void main() {
  vec4 rect = u_rects[gl_InstanceID], tex = u_texRects[gl_InstanceID];
  gl_Position = u_matrix * vec4(rect.xy + a_corner * rect.zw, 0.0, 1.0);
  v_texcoord = tex.xy + tex.zw * a_corner;
  v_layer = u_layers[gl_InstanceID / 4][gl_InstanceID % 4];
}`;
  const fragment = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 v_texcoord;
flat in float v_layer;
uniform ${array ? 'sampler2DArray' : 'sampler2D'} u_texture;
// Tint, premultiplied by its alpha. Textures are premultiplied too.
uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = texture(u_texture, ${array ? 'vec3(v_texcoord, v_layer)' : 'v_texcoord'}) * u_color;
}`;
  return [vertex, fragment] as const;
}

/**
 * Draws textured and text sprites in screen pixels, (0,0) at the top left.
 * A string's glyphs are drawn together: one instanced draw (the glyphs in
 * uniforms), the transform worked out once.
 *
 * Coordinates follow XNA's SpriteBatch: `origin` is a point in the sprite's
 * own pixels that is placed at `position`; rotation (radians, clockwise on
 * screen) and scale are applied around it.
 */
export default class SpriteBatch {
  private readonly gl;
  private readonly vao;
  /** This draw's quads: rectangles, texture rectangles, layers (see the vertex shader). */
  private readonly rects = new Float32Array(QuadsPerDraw * 4);
  private readonly texRects = new Float32Array(QuadsPerDraw * 4);
  private readonly layers = new Float32Array(QuadsPerDraw);
  private quadCount = 0;
  private program: typeof this.programs.sprite | null = null;
  private readonly programs;
  private readonly projection = mat4.create();
  private readonly matrix = mat4.create();
  private cullFaceWasEnabled = false;

  /**
   * @param width,height The screen coordinates sprites are drawn in
   * (Game.BackBufferWidth/Height); they're scaled to the drawing buffer.
   * Without them, drawing-buffer pixels.
   */
  constructor(gl: WebGL2RenderingContext, private readonly width?: number, private readonly height?: number) {
    this.gl = gl;
    const make = (array: boolean) => {
      const program = CreateShaderProgram(gl, ...shaders(array));
      const u = (name: string) => GetUniformLocation(gl, program, name);
      return { program, matrix: u('u_matrix'), color: u('u_color'), texture: u('u_texture'), rects: u('u_rects'), texRects: u('u_texRects'),
        // (Only fonts use the layer: elsewhere the compiler may drop it.)
        layers: gl.getUniformLocation(program, 'u_layers') };
    };
    this.programs = { sprite: make(false), font: make(true) };

    this.vao = CreateVertexArray(gl);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ARRAY_BUFFER, new Int8Array([0, 0, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.BYTE, false, 2, 0);
    gl.enableVertexAttribArray(0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  Begin() {
    const { gl } = this;
    mat4.ortho(this.projection, 0, this.width ?? gl.drawingBufferWidth, this.height ?? gl.drawingBufferHeight, 0, -1, 1);
    // Flipping Y for screen space reverses triangle winding, so sprites
    // would be culled; turn culling off for the batch.
    this.cullFaceWasEnabled = gl.isEnabled(gl.CULL_FACE);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
  }

  End() {
    const { gl } = this;
    gl.disable(gl.BLEND);
    if (this.cullFaceWasEnabled)
      gl.enable(gl.CULL_FACE);
  }

  /** Sets up a draw with `placement` and `color` in `program` (sprite or font), its texture bound. */
  private beginQuads(program: typeof this.programs.sprite, placement: Placement, color: Color) {
    const { gl } = this;
    gl.useProgram(program.program);
    gl.uniform1i(program.texture, 0);
    const m = this.matrix;
    mat4.translate(m, this.projection, [placement.position[0], placement.position[1], 0]);
    mat4.rotateZ(m, m, placement.rotation);
    mat4.scale(m, m, [placement.scale[0], placement.scale[1], 1]);
    mat4.translate(m, m, [-placement.origin[0], -placement.origin[1], 0]);
    gl.uniformMatrix4fv(program.matrix, false, m);
    const [r, g, b, a] = color;
    gl.uniform4f(program.color, r * a, g * a, b * a, a);
    this.program = program;
    this.quadCount = 0;
  }

  /** One quad: `width` x `height` pixels at (x, y) in sprite space, showing part of the texture (offset and scale of 0..1). */
  private addQuad(x: number, y: number, width: number, height: number, u: number, v: number, uScale: number, vScale: number, layer: number) {
    const o = this.quadCount * 4, r = this.rects, t = this.texRects;
    r[o] = x; r[o + 1] = y; r[o + 2] = width; r[o + 3] = height;
    t[o] = u; t[o + 1] = v; t[o + 2] = uScale; t[o + 3] = vScale;
    this.layers[this.quadCount] = layer;
    this.quadCount++;
  }

  private drawQuads() {
    const { gl, program } = this;
    if (!this.quadCount || !program)
      return;
    const n = this.quadCount;
    gl.uniform4fv(program.rects, this.rects, 0, n * 4);
    gl.uniform4fv(program.texRects, this.texRects, 0, n * 4);
    if (program.layers)
      gl.uniform4fv(program.layers, this.layers, 0, Math.ceil(n / 4) * 4);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.quadCount);
    gl.bindVertexArray(null);
    this.quadCount = 0;
  }

  Draw(texture: Texture2D, position: ReadonlyVec2, _sourceRectangle: null, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture.obj);
    this.beginQuads(this.programs.sprite, { position, rotation, origin, scale: toScaleVector(scale) }, color);
    this.addQuad(0, 0, texture.Width, texture.Height, 0, 0, 1, 1, 0);
    this.drawQuads();
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  DrawString(spriteFont: SpriteFont, text: string, position: ReadonlyVec2, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const { gl } = this;
    const { Texture } = spriteFont;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, Texture.obj);
    this.beginQuads(this.programs.font, { position, rotation, origin, scale: toScaleVector(scale) }, color);
    for (const { glyph, x, y } of spriteFont.LayoutGlyphs(text)) {
      const { BoundsInTexture: bounds } = glyph;
      if (bounds.Width === 0 || bounds.Height === 0)
        continue;
      this.addQuad(x, y, bounds.Width, bounds.Height,
        bounds.X * Texture.TexelWidth, bounds.Y * Texture.TexelHeight, bounds.Width * Texture.TexelWidth, bounds.Height * Texture.TexelHeight, glyph.Index);
      if (this.quadCount === QuadsPerDraw)
        this.drawQuads();
    }
    this.drawQuads();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }
}
