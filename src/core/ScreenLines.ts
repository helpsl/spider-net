import type { ReadonlyVec2 } from "gl-matrix";
import type Color from "../types/Color";
import type Texture2D from "../types/Texture2D";
import type ContentManager from "./ContentManager";
import type SpriteBatch from "./SpriteBatch";

/**
 * Lines and simple outlines in screen pixels, for HUDs: each line is a
 * one-pixel white texture stretched and turned into place, so they draw
 * inside a SpriteBatch between other sprites and text.
 */
export default class ScreenLines {
  private readonly pixel: Texture2D;

  constructor(content: ContentManager) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx)
      throw new Error('ScreenLines: 2D canvas unavailable');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 1, 1);
    this.pixel = content.CreateFromImage('ScreenLines/pixel', canvas);
  }

  /** A straight line from `from` to `to`, `thickness` pixels wide. */
  DrawLine(spriteBatch: SpriteBatch, from: ReadonlyVec2, to: ReadonlyVec2, color: Color, thickness = 2) {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    const length = Math.hypot(dx, dy);
    if (length < 0.01)
      return;
    // The pixel is stretched along its X axis, centred on its Y axis.
    spriteBatch.Draw(this.pixel, from, null, color, Math.atan2(dy, dx), [0, 0.5], [length, thickness]);
  }

  /** Lines joining `points` in order, optionally back to the first. */
  DrawPolyline(spriteBatch: SpriteBatch, points: ReadonlyVec2[], color: Color, thickness = 2, closed = false) {
    for (let i = 0; i + 1 < points.length; i++)
      this.DrawLine(spriteBatch, points[i], points[i + 1], color, thickness);
    if (closed && points.length > 2)
      this.DrawLine(spriteBatch, points[points.length - 1], points[0], color, thickness);
  }

  /** A square outline of `halfSize` around `centre`. */
  DrawSquare(spriteBatch: SpriteBatch, centre: ReadonlyVec2, halfSize: number, color: Color, thickness = 2) {
    const [x, y] = centre, h = halfSize;
    this.DrawPolyline(spriteBatch, [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]], color, thickness, true);
  }

  /**
   * Only the corners of a square around `centre`: four L-shaped brackets,
   * each arm `cornerLength` pixels long.
   */
  DrawCornerBrackets(spriteBatch: SpriteBatch, centre: ReadonlyVec2, halfSize: number, cornerLength: number, color: Color, thickness = 2) {
    const [x, y] = centre, h = halfSize, c = Math.min(cornerLength, halfSize);
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const corner: ReadonlyVec2 = [x + sx * h, y + sy * h];
      this.DrawLine(spriteBatch, corner, [corner[0] - sx * c, corner[1]], color, thickness);
      this.DrawLine(spriteBatch, corner, [corner[0], corner[1] - sy * c], color, thickness);
    }
  }

  /** A diamond (a square turned 45°) of `radius` around `centre`. */
  DrawDiamond(spriteBatch: SpriteBatch, centre: ReadonlyVec2, radius: number, color: Color, thickness = 2) {
    const [x, y] = centre, r = radius;
    this.DrawPolyline(spriteBatch, [[x, y - r], [x + r, y], [x, y + r], [x - r, y]], color, thickness, true);
  }

  /** An arrowhead at `tip`, pointing along `angle` (radians, clockwise from screen right). */
  DrawArrowhead(spriteBatch: SpriteBatch, tip: ReadonlyVec2, angle: number, size: number, color: Color, thickness = 2) {
    const back = (offset: number): ReadonlyVec2 => [
      tip[0] - Math.cos(angle + offset) * size,
      tip[1] - Math.sin(angle + offset) * size,
    ];
    this.DrawPolyline(spriteBatch, [back(0.5), tip, back(-0.5)], color, thickness);
  }
}
