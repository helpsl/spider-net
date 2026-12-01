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

/** Quads per draw: a string's glyphs go in one draw (longer strings in several). */
const QuadsPerDraw = 256;
/** Per quad: its rectangle in sprite space (x, y, width, height), the part of the texture it shows (offset and scale of 0..1), its layer. */
const FloatsPerQuad = 9;

function shaders(array: boolean) {
  const vertex = `#version 300 es
layout(location = 0) in vec2 a_corner;   // a unit quad, (0,0) to (1,1)
layout(location = 1) in vec4 a_rect;     // per quad: x, y, width, height in sprite space
layout(location = 2) in vec4 a_texRect;  // ... the part of the texture: offset and scale of 0..1
layout(location = 3) in float a_layer;   // ... the texture array's layer (fonts)
uniform mat4 u_matrix;
out vec2 v_texcoord;
flat out float v_layer;
void main() {
  gl_Position = u_matrix * vec4(a_rect.xy + a_corner * a_rect.zw, 0.0, 1.0);
  v_texcoord = a_texRect.xy + a_texRect.zw * a_corner;
  v_layer = a_layer;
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
 * A string's glyphs are drawn together: one instanced draw, the transform
 * worked out once.
 *
 * Coordinates follow XNA's SpriteBatch: `origin` is a point in the sprite's
 * own pixels that is placed at `position`; rotation (radians, clockwise on
 * screen) and scale are applied around it.
 */
export default class SpriteBatch {
  private readonly gl;
  private readonly vao;
  private readonly instances;
  private readonly quads = new Float32Array(QuadsPerDraw * FloatsPerQuad);
  private quadCount = 0;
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
      return { program, matrix: GetUniformLocation(gl, program, 'u_matrix'), color: GetUniformLocation(gl, program, 'u_color'), texture: GetUniformLocation(gl, program, 'u_texture') };
    };
    this.programs = { sprite: make(false), font: make(true) };

    this.vao = CreateVertexArray(gl);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ARRAY_BUFFER, new Int8Array([0, 0, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.BYTE, false, 2, 0);
    gl.enableVertexAttribArray(0);
    this.instances = CreateBuffer(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.quads.byteLength, gl.DYNAMIC_DRAW);
    const stride = FloatsPerQuad * 4;
    ([[1, 4, 0], [2, 4, 16], [3, 1, 32]] as const).forEach(([location, size, offset]) => {
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(location, 1);
      gl.enableVertexAttribArray(location);
    });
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
    this.quadCount = 0;
  }

  /** One quad: `width` x `height` pixels at (x, y) in sprite space, showing part of the texture (offset and scale of 0..1). */
  private addQuad(x: number, y: number, width: number, height: number, u: number, v: number, uScale: number, vScale: number, layer: number) {
    const q = this.quads, o = this.quadCount * FloatsPerQuad;
    q[o] = x; q[o + 1] = y; q[o + 2] = width; q[o + 3] = height;
    q[o + 4] = u; q[o + 5] = v; q[o + 6] = uScale; q[o + 7] = vScale;
    q[o + 8] = layer;
    this.quadCount++;
  }

  private drawQuads() {
    const { gl } = this;
    if (!this.quadCount)
      return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.quads, 0, this.quadCount * FloatsPerQuad);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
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
