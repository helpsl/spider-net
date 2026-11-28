interface Rectangle { X: number, Y: number, Width: number; Height: number }

/** Metrics and atlas location of one character in a SpriteFont. */
export default interface Glyph {
  /** The character this glyph draws. */
  Character: string;
  /** Area of the glyph's texture layer that holds its image (empty for blank glyphs like space). */
  BoundsInTexture: Rectangle;
  /** Where that image sits relative to the pen position (X) and the top of the line (Y). */
  Cropping: Rectangle;
  /** Distance from the pen position to the left edge of the ink. */
  LeftSideBearing: number;
  /** Distance from the right edge of the ink to the next pen position. */
  RightSideBearing: number;
  /** Width of the ink. */
  Width: number;
  /** How far the pen moves after this glyph: bearings plus ink width. */
  WidthIncludingBearings: number;
  /** Layer of the font's texture array holding this glyph. */
  Index: number;
}
