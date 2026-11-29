import { vec2, vec4, type ReadonlyMat4, type ReadonlyVec2, type ReadonlyVec3 } from "gl-matrix";
import ScreenLines from "../core/ScreenLines";
import type ContentManager from "../core/ContentManager";
import type SpriteBatch from "../core/SpriteBatch";
import type SpriteFont from "../core/SpriteFont";
import type Color from "../types/Color";

/** Kept clear at the screen's edges, in pixels (more at the bottom, for help text). */
const EdgeInset = 30;
const BottomInset = 84;
const Outline: Color = [0, 0, 0, 0.6];

export interface ScreenPoint {
  position: vec2;
  inFront: boolean;
}

/**
 * Markers for things in the world, on the HUD: a diamond with a label when
 * on screen, an arrow at the screen's edge pointing the way to turn when
 * not. For rings to fly through, landing pads and the like.
 */
export default class HudMarkers {
  readonly Lines: ScreenLines;
  private readonly clip = vec4.create();

  constructor(content: ContentManager, private readonly font: SpriteFont, private readonly width: number, private readonly height: number) {
    this.Lines = new ScreenLines(content);
  }

  /** Where `world` lands on screen, in pixels; behind the camera, mirrored so it points the right way. */
  Project(world: ReadonlyVec3, viewProjection: ReadonlyMat4): ScreenPoint {
    const clip = vec4.transformMat4(this.clip, [world[0], world[1], world[2], 1], viewProjection);
    const w = clip[3];
    const inFront = w > 0.1;
    const sign = inFront ? 1 : -1;
    const safeW = Math.max(Math.abs(w), 0.1);
    return {
      position: vec2.fromValues((sign * clip[0] / safeW + 1) * this.width / 2, (1 - sign * clip[1] / safeW) * this.height / 2),
      inFront,
    };
  }

  IsOnScreen(point: ScreenPoint) {
    const [x, y] = point.position;
    return point.inFront && x >= EdgeInset && x <= this.width - EdgeInset && y >= EdgeInset && y <= this.height - BottomInset;
  }

  /** A diamond and label on screen, or an edge arrow (with the label) off it. */
  DrawMarker(spriteBatch: SpriteBatch, world: ReadonlyVec3, viewProjection: ReadonlyMat4, label: string, color: Color, size = 9) {
    const point = this.Project(world, viewProjection);
    if (this.IsOnScreen(point)) {
      this.stroke((c, t) => this.Lines.DrawDiamond(spriteBatch, point.position, size, c, t), color);
      if (label)
        this.drawText(spriteBatch, label, [point.position[0] + size + 6, point.position[1] - 8], color);
      return;
    }
    const { position, angle } = this.edgeCue(point);
    this.stroke((c, t) => this.Lines.DrawArrowhead(spriteBatch, position, angle, 14, c, t), color);
    if (label) {
      // Inwards from the arrow, so it stays on screen.
      const inward: ReadonlyVec2 = [position[0] - Math.cos(angle) * 30, position[1] - Math.sin(angle) * 30];
      const textWidth = this.font.MeasureString(label)[0] * 0.5;
      this.drawText(spriteBatch, label, [inward[0] - textWidth / 2, inward[1] - 8], color);
    }
  }

  private edgeCue(point: ScreenPoint) {
    const cx = this.width / 2, cy = this.height / 2;
    let dx = point.position[0] - cx, dy = point.position[1] - cy;
    if (!point.inFront) {
      dx = Math.sign(dx) * Math.min(Math.abs(dx), cx);
      dy = cy;
    }
    const limitX = cx - EdgeInset, limitY = dy > 0 ? cy - BottomInset : cy - EdgeInset;
    const scale = Math.min(limitX / Math.max(Math.abs(dx), 1e-6), limitY / Math.max(Math.abs(dy), 1e-6));
    return { position: vec2.fromValues(cx + dx * scale, cy + dy * scale), angle: Math.atan2(dy, dx) };
  }

  private stroke(draw: (color: Color, thickness: number) => void, color: Color) {
    draw(Outline, 4);
    draw(color, 2);
  }

  private drawText(spriteBatch: SpriteBatch, text: string, position: ReadonlyVec2, color: Color) {
    spriteBatch.DrawString(this.font, text, [position[0] + 1, position[1] + 1], Outline, 0, [0, 0], 0.5);
    spriteBatch.DrawString(this.font, text, position, color, 0, [0, 0], 0.5);
  }
}
