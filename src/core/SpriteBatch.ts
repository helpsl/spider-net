import { mat4, vec2, type ReadonlyVec2 } from "gl-matrix";
import CreateSpriteShader from "../shaders/CreateSpriteShader";
import type Color from "../types/Color";
import type Texture2D from "../types/Texture2D";
import CreateBuffer from "../utils/CreateBuffer";
import CreateVertexArray from "../utils/CreateVertexArray";
import type SpriteFont from "./SpriteFont";

export const enum SpriteEffects {
  None,
}

/** A unit quad, (0,0) to (1,1), with matching texture coordinates. */
class Quad {
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;

  constructor(gl: WebGL2RenderingContext) {
    this.vao = CreateVertexArray(gl);
    this.vbo = CreateBuffer(gl);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Int8Array([
        0, 0, 0, 0,
        0, 1, 0, 1,
        1, 0, 1, 0,
        1, 1, 1, 1,
      ]),
      gl.STATIC_DRAW
    );
    gl.vertexAttribPointer(0, 2, gl.BYTE, false, 4, 0);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(1, 2, gl.BYTE, false, 4, 2);
    gl.enableVertexAttribArray(1);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  drawQuad(gl: WebGL2RenderingContext) {
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }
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
 * Draws textured and text sprites in screen pixels, (0,0) at the top left.
 *
 * Coordinates follow XNA's SpriteBatch: `origin` is a point in the sprite's
 * own pixels that is placed at `position`; rotation (radians, clockwise on
 * screen) and scale are applied around it.
 */
export default class SpriteBatch {
  private readonly gl;
  private readonly quad;
  private readonly shader;
  private readonly fontShader;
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
    this.quad = new Quad(gl);
    this.shader = CreateSpriteShader(gl, {
      ModelMatUniform: true,
      AlbedoTexture: true
    });
    this.fontShader = CreateSpriteShader(gl, {
      ModelMatUniform: true,
      AlbedoTextureArray: true
    });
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

  /** Builds the matrix for a quad covering `size` pixels at `offset` in sprite space. */
  private setSpriteTransform(location: WebGLUniformLocation, placement: Placement, offset: ReadonlyVec2, size: ReadonlyVec2) {
    const m = this.matrix;
    mat4.translate(m, this.projection, [placement.position[0], placement.position[1], 0]);
    mat4.rotateZ(m, m, placement.rotation);
    mat4.scale(m, m, [placement.scale[0], placement.scale[1], 1]);
    mat4.translate(m, m, [offset[0] - placement.origin[0], offset[1] - placement.origin[1], 0]);
    mat4.scale(m, m, [size[0], size[1], 1]);
    this.gl.uniformMatrix4fv(location, false, m);
  }

  private setTintColor(location: WebGLUniformLocation, color: Color) {
    const [r, g, b, a] = color;
    this.gl.uniform4f(location, r * a, g * a, b * a, a);
  }

  Draw(texture: Texture2D, position: ReadonlyVec2, _sourceRectangle: null, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const { gl } = this;
    const { program, uniforms } = this.shader();
    gl.useProgram(program);
    gl.uniform1i(uniforms.AlbedoTexture, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture.obj);

    this.setTintColor(uniforms.Color, color);
    this.setSpriteTransform(uniforms.ModelMat, { position, rotation, origin, scale: toScaleVector(scale) }, [0, 0], [texture.Width, texture.Height]);
    this.quad.drawQuad(gl);

    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  DrawString(spriteFont: SpriteFont, text: string, position: ReadonlyVec2, color: Color, rotation = 0, origin: ReadonlyVec2 = [0, 0], scale?: number | ReadonlyVec2, _effects = SpriteEffects.None, _layerDepth = 0) {
    const { gl } = this;
    const { program, uniforms } = this.fontShader();
    gl.useProgram(program);
    gl.uniform1i(uniforms.AlbedoTextureArray, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, spriteFont.Texture.obj);
    this.setTintColor(uniforms.Color, color);

    const placement: Placement = { position, rotation, origin, scale: toScaleVector(scale) };
    const { Texture } = spriteFont;

    for (const { glyph, x, y } of spriteFont.LayoutGlyphs(text)) {
      const { BoundsInTexture: bounds } = glyph;
      if (bounds.Width === 0 || bounds.Height === 0)
        continue;

      gl.uniform2f(uniforms.AlbedoTextureOffset, bounds.X * Texture.TexelWidth, bounds.Y * Texture.TexelHeight);
      gl.uniform2f(uniforms.AlbedoTextureScale, bounds.Width * Texture.TexelWidth, bounds.Height * Texture.TexelHeight);
      gl.uniform1f(uniforms.AlbedoLayer, glyph.Index);
      this.setSpriteTransform(uniforms.ModelMat, placement, vec2.fromValues(x, y), [bounds.Width, bounds.Height]);
      this.quad.drawQuad(gl);
    }

    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  }
}
