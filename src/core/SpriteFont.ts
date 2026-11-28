import { vec2 } from "gl-matrix";
import type Texture2D from "../types/Texture2D";
import type Glyph from "../types/Glyph";
import CreateTexture from "../utils/CreateTexture";

/** Printable ASCII, plus £, ° and the replacement glyph used for anything missing. */
const DefaultCharacters = (() => {
  let result = "";
  for (let c = 0x20; c <= 0x7e; ++c)
    result += String.fromCharCode(c);
  return result + "£°\u{FFFD}";
})();

/** Transparent border around each glyph so linear filtering doesn't bleed. */
const Padding = 2;

export interface GlyphPlacement {
  glyph: Glyph;
  /** Top-left of the glyph's texture rectangle, relative to the text's top-left. */
  x: number;
  y: number;
}

/**
 * A bitmap font rasterised from a CSS font at runtime, stored one glyph per
 * layer of a texture array. Text is white so SpriteBatch can tint it.
 */
export default class SpriteFont {
  readonly Texture: Texture2D;

  /** Distance between baselines of consecutive lines, in pixels. */
  readonly LineSpacing: number;
  /** Extra space added between characters, in pixels. */
  Spacing = 0;
  readonly DefaultCharacter = '\u{FFFD}';
  private readonly glyphs = new Map<string, Glyph>();

  constructor(gl: WebGL2RenderingContext, font = '28px system-ui, sans-serif', characters = DefaultCharacters) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx)
      throw new Error("SpriteFont: failed to create a 2D canvas");

    ctx.font = font;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";

    // Font-wide ascent/descent place every glyph on a common baseline.
    const reference = ctx.measureText("Hgjy|");
    const fontAscent = Math.ceil(reference.fontBoundingBoxAscent ?? reference.actualBoundingBoxAscent);
    const fontDescent = Math.ceil(reference.fontBoundingBoxDescent ?? reference.actualBoundingBoxDescent);
    this.LineSpacing = fontAscent + fontDescent;

    let layerWidth = 1;
    let layerHeight = 1;
    let index = 0;
    for (const c of characters) {
      const m = ctx.measureText(c);
      const left = Math.ceil(m.actualBoundingBoxLeft);
      const right = Math.ceil(m.actualBoundingBoxRight);
      const ascent = Math.ceil(m.actualBoundingBoxAscent);
      const descent = Math.ceil(m.actualBoundingBoxDescent);
      const inkWidth = Math.max(left + right, 0);
      const inkHeight = Math.max(ascent + descent, 0);
      const hasInk = inkWidth > 0 && inkHeight > 0;

      const boundsWidth = hasInk ? inkWidth + Padding * 2 : 0;
      const boundsHeight = hasInk ? inkHeight + Padding * 2 : 0;
      layerWidth = Math.max(layerWidth, boundsWidth);
      layerHeight = Math.max(layerHeight, boundsHeight);

      this.glyphs.set(c, {
        Character: c,
        BoundsInTexture: { X: 0, Y: 0, Width: boundsWidth, Height: boundsHeight },
        // Offset of the texture rectangle from the pen position / line top.
        Cropping: { X: -left - Padding, Y: fontAscent - ascent - Padding, Width: boundsWidth, Height: boundsHeight },
        LeftSideBearing: -left,
        Width: inkWidth,
        RightSideBearing: m.width + left - inkWidth,
        WidthIncludingBearings: m.width,
        Index: index++,
      });
    }

    // Rasterise each glyph into its own layer, white on transparent.
    canvas.width = layerWidth;
    canvas.height = layerHeight;
    const texture = CreateTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, layerWidth, layerHeight, index);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const glyph of this.glyphs.values()) {
      if (!glyph.BoundsInTexture.Width)
        continue;
      ctx.clearRect(0, 0, layerWidth, layerHeight);
      ctx.font = font;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "left";
      ctx.fillStyle = "white";
      // Pen position that puts the ink box's top-left at (Padding, Padding).
      ctx.fillText(glyph.Character, -glyph.Cropping.X, fontAscent - glyph.Cropping.Y);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, glyph.Index, layerWidth, layerHeight, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);

    this.Texture = {
      obj: texture,
      TexelWidth: 1 / layerWidth,
      TexelHeight: 1 / layerHeight,
      Width: layerWidth,
      Height: layerHeight,
    };
  }

  private glyphOrDefault(c: string) {
    const glyph = this.glyphs.get(c) ?? this.glyphs.get(this.DefaultCharacter);
    if (!glyph)
      throw new Error(`SpriteFont: no glyph for "${c}" and no default character`);
    return glyph;
  }

  /** Where each visible glyph of `text` goes, relative to the text's top-left. */
  *LayoutGlyphs(text: string): Generator<GlyphPlacement> {
    let penX = 0;
    let lineTop = 0;
    for (const c of text) {
      if (c === '\r')
        continue;
      if (c === '\n') {
        penX = 0;
        lineTop += this.LineSpacing;
        continue;
      }
      const glyph = this.glyphOrDefault(c);
      yield { glyph, x: penX + glyph.Cropping.X, y: lineTop + glyph.Cropping.Y };
      penX += glyph.WidthIncludingBearings + this.Spacing;
    }
  }

  /** Width and height of `text` in pixels. */
  MeasureString(text: string): vec2 {
    if (!text.length)
      return vec2.create();
    let width = 0;
    let lineWidth = 0;
    let lines = 1;
    for (const c of text) {
      if (c === '\r')
        continue;
      if (c === '\n') {
        lineWidth = 0;
        ++lines;
        continue;
      }
      lineWidth += this.glyphOrDefault(c).WidthIncludingBearings + this.Spacing;
      width = Math.max(width, lineWidth);
    }
    return vec2.fromValues(width, lines * this.LineSpacing);
  }
}
