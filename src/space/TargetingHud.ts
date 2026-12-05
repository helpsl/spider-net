import { vec2, vec3, vec4, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import type ContentManager from "../core/ContentManager";
import ScreenLines from "../core/ScreenLines";
import type SpriteBatch from "../core/SpriteBatch";
import type SpriteFont from "../core/SpriteFont";
import type Color from "../types/Color";
import { HeightAboveGround, Position } from "./Planet";
import TargetingSystem, { LockConeRadians, type TargetData } from "./TargetingSystem";

const HudGreen: Color = [0.45, 1, 0.55, 1];
const LockRed: Color = [1, 0.32, 0.25, 1];
/** Drawn under every symbol so it reads against bright sky and dark ground alike. */
const Outline: Color = [0, 0, 0, 0.6];
/** Roughly the ship's radius, metres, for sizing the target box. */
const ShipRadius = 6;
/** How far in from the screen edge off-screen cues sit, pixels. */
const EdgeInset = 46;
/** At the bottom, cues stay above the controls help line. */
const BottomInset = 84;

/** Where a world point lands on screen. */
interface ScreenPoint {
  /** Pixels from the top left. */
  position: vec2;
  /** False if it's behind the camera. */
  inFront: boolean;
  /** Distance along the view direction (clip W), for sizing things by distance. */
  depth: number;
}

function formatRange(metres: number) {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(metres < 10000 ? 2 : 1)} km`;
}

function formatClosure(metresPerSecond: number) {
  const kmh = Math.round(metresPerSecond * 3.6);
  return `${kmh > 0 ? '+' : ''}${kmh} km/h`;
}

function formatDegrees(radians: number) {
  return `${Math.round(radians * 180 / Math.PI)}°`;
}

/**
 * Draws a fighter-style head-up display for the TargetingSystem:
 * - a boresight cross where the nose points;
 * - the target designator box around the target, with a lock box closing in
 *   while it locks, and LOCK once locked;
 * - small diamonds on other contacts;
 * - for contacts off screen, arrows at the screen edge pointing the way to turn,
 *   and for the target a locator line from the boresight;
 * - a data block: target, range, closure, aspect, altitude and lock state.
 */
export default class TargetingHud {
  private readonly lines: ScreenLines;
  private readonly font: SpriteFont;
  private readonly width: number;
  private readonly height: number;
  private readonly clip = vec4.create();

  constructor(content: ContentManager, font: SpriteFont, width: number, height: number) {
    this.lines = new ScreenLines(content);
    this.font = font;
    this.width = width;
    this.height = height;
  }

  /**
   * @param nosePosition,noseForward Where our ship is and where it points, for the boresight.
   * @param projection The camera's projection, for sizing symbols by distance.
   */
  Draw(spriteBatch: SpriteBatch, targeting: TargetingSystem, viewProjection: ReadonlyMat4, projection: ReadonlyMat4,
    nosePosition: ReadonlyVec3, noseForward: ReadonlyVec3) {
    // (In doubles: far out, world positions are too big for floats to hold to the metre, or the kilometre.)
    const boresight = this.project(vec3.scaleAndAdd(Position(), nosePosition, noseForward, 2000), viewProjection);
    this.drawBoresight(spriteBatch, boresight.position);

    for (const data of targeting.Contacts) {
      if (data.contact.Id === targeting.TargetId)
        continue;
      const point = this.project(data.contact.Position, viewProjection);
      if (this.isOnScreen(point)) {
        this.stroke((color, thickness) => this.lines.DrawDiamond(spriteBatch, point.position, 7, color, thickness));
        this.drawText(spriteBatch, data.contact.Name, [point.position[0] + 12, point.position[1] - 8], 0.45);
      } else {
        const { position, angle } = this.edgeCue(point);
        this.stroke((color, thickness) => this.lines.DrawArrowhead(spriteBatch, position, angle, 10, color, thickness));
      }
    }

    const target = targeting.Target;
    if (target) {
      const point = this.project(target.contact.Position, viewProjection);
      if (this.isOnScreen(point))
        this.drawTargetBox(spriteBatch, targeting, target, point, projection);
      else
        this.drawOffscreenTarget(spriteBatch, target, point, boresight.position);
      if (!targeting.IsLocked)
        this.drawLockCone(spriteBatch, boresight.position, projection, targeting.LockProgress);
      this.drawDataBlock(spriteBatch, targeting, target);
    }
  }

  private project(world: ReadonlyVec3, viewProjection: ReadonlyMat4): ScreenPoint {
    const clip = vec4.transformMat4(this.clip, [world[0], world[1], world[2], 1], viewProjection);
    const w = clip[3];
    const inFront = w > 0.1;
    // Behind the camera, the projected direction is mirrored; flip it back
    // so edge cues point the way to turn.
    const sign = inFront ? 1 : -1;
    const safeW = Math.max(Math.abs(w), 0.1);
    return {
      position: vec2.fromValues(
        (sign * clip[0] / safeW + 1) * this.width / 2,
        (1 - sign * clip[1] / safeW) * this.height / 2),
      inFront,
      depth: w,
    };
  }

  private isOnScreen(point: ScreenPoint) {
    const [x, y] = point.position;
    return point.inFront && x >= EdgeInset && x <= this.width - EdgeInset && y >= EdgeInset && y <= this.height - BottomInset;
  }

  /** Where an off-screen point's cue goes on the edge, and the angle pointing at it. */
  private edgeCue(point: ScreenPoint) {
    const cx = this.width / 2, cy = this.height / 2;
    let dx = point.position[0] - cx, dy = point.position[1] - cy;
    // Behind the camera: the cue goes along the bottom edge, on the side
    // the target is, pointing the way to turn round.
    if (!point.inFront) {
      dx = Math.sign(dx) * Math.min(Math.abs(dx), cx);
      dy = cy;
    }
    const limitX = cx - EdgeInset, limitY = dy > 0 ? cy - BottomInset : cy - EdgeInset;
    const scale = Math.min(limitX / Math.max(Math.abs(dx), 1e-6), limitY / Math.max(Math.abs(dy), 1e-6));
    dx *= scale;
    dy *= scale;
    return { position: vec2.fromValues(cx + dx, cy + dy), angle: Math.atan2(dy, dx) };
  }

  /** Draws a symbol twice: a dark outline, then the symbol itself. */
  private stroke(draw: (color: Color, thickness: number) => void, color: Color = HudGreen) {
    draw(Outline, 4);
    draw(color, 2);
  }

  private drawText(spriteBatch: SpriteBatch, text: string, position: vec2 | [number, number], scale: number, color: Color = HudGreen) {
    spriteBatch.DrawString(this.font, text, [position[0] + 1, position[1] + 1], Outline, 0, [0, 0], scale);
    spriteBatch.DrawString(this.font, text, position, color, 0, [0, 0], scale);
  }

  private drawCentredText(spriteBatch: SpriteBatch, text: string, centreX: number, top: number, scale: number, color: Color = HudGreen) {
    const size = this.font.MeasureString(text);
    this.drawText(spriteBatch, text, [centreX - size[0] * scale / 2, top], scale, color);
  }

  /** A cross with a gap in the middle, where the nose points. */
  private drawBoresight(spriteBatch: SpriteBatch, at: vec2) {
    const [x, y] = at, gap = 5, arm = 14;
    this.stroke((color, thickness) => {
      this.lines.DrawLine(spriteBatch, [x - arm, y], [x - gap, y], color, thickness);
      this.lines.DrawLine(spriteBatch, [x + gap, y], [x + arm, y], color, thickness);
      this.lines.DrawLine(spriteBatch, [x, y - arm], [x, y - gap], color, thickness);
      this.lines.DrawLine(spriteBatch, [x, y + gap], [x, y + arm], color, thickness);
    });
  }

  /** The lock cone around the boresight; its arc fills in as the lock builds. */
  private drawLockCone(spriteBatch: SpriteBatch, centre: vec2, projection: ReadonlyMat4, progress: number) {
    const radius = Math.tan(LockConeRadians) * projection[5] * this.height / 2;
    const segments = 48;
    const point = (i: number): [number, number] => {
      const a = -Math.PI / 2 + i / segments * Math.PI * 2;
      return [centre[0] + Math.cos(a) * radius, centre[1] + Math.sin(a) * radius];
    };
    // The full circle, faint and dashed.
    for (let i = 0; i < segments; i += 2)
      this.lines.DrawLine(spriteBatch, point(i), point(i + 1), [HudGreen[0] * 0.5, HudGreen[1] * 0.5, HudGreen[2] * 0.5, 0.5], 1);
    // Progress, clockwise from the top.
    const filled = Math.round(progress * segments);
    if (filled > 0)
      this.stroke((color, thickness) => this.lines.DrawPolyline(spriteBatch, Array.from({ length: filled + 1 }, (_, i) => point(i)), color, thickness));
  }

  /** The target designator box, sized to the ship, with name, range and lock cues. */
  private drawTargetBox(spriteBatch: SpriteBatch, targeting: TargetingSystem, target: TargetData, point: ScreenPoint, projection: ReadonlyMat4) {
    const projected = ShipRadius * projection[5] * (this.height / 2) / point.depth;
    const halfSize = Math.min(90, Math.max(16, projected * 1.4));
    const [x, y] = point.position;
    if (targeting.IsLocked) {
      this.stroke((color, thickness) => this.lines.DrawSquare(spriteBatch, point.position, halfSize, color, thickness), LockRed);
      this.stroke((color, thickness) => this.lines.DrawDiamond(spriteBatch, point.position, 4, color, thickness), LockRed);
      // A slow pulse so the lock reads at a glance.
      if (Math.floor(performance.now() / 400) % 2 === 0)
        this.drawCentredText(spriteBatch, 'LOCK', x, y - halfSize - 44, 0.6, LockRed);
    } else {
      this.stroke((color, thickness) => this.lines.DrawCornerBrackets(spriteBatch, point.position, halfSize, halfSize * 0.5, color, thickness));
      if (targeting.LockProgress > 0) {
        // The lock box closes in from twice the size as the lock builds.
        const closing = halfSize * (2 - targeting.LockProgress);
        this.stroke((color, thickness) => this.lines.DrawSquare(spriteBatch, point.position, closing, color, thickness));
      }
    }
    this.drawCentredText(spriteBatch, target.contact.Name, x, y - halfSize - 24, 0.5);
    this.drawCentredText(spriteBatch, formatRange(target.range), x, y + halfSize + 6, 0.5);
  }

  /**
   * A target off screen: a large arrow at the edge with its name and range,
   * and a locator line from the boresight pointing the way to turn.
   */
  private drawOffscreenTarget(spriteBatch: SpriteBatch, target: TargetData, point: ScreenPoint, boresight: vec2) {
    const { position, angle } = this.edgeCue(point);
    this.stroke((color, thickness) => this.lines.DrawArrowhead(spriteBatch, position, angle, 18, color, thickness));
    const locatorEnd: [number, number] = [boresight[0] + Math.cos(angle) * 60, boresight[1] + Math.sin(angle) * 60];
    this.stroke((color, thickness) => this.lines.DrawLine(spriteBatch, [boresight[0] + Math.cos(angle) * 20, boresight[1] + Math.sin(angle) * 20], locatorEnd, color, thickness));

    // The label sits inside the arrow, on the side away from the edge it
    // points at, so it never covers the arrow or leaves the screen.
    const text = `${target.contact.Name}  ${formatRange(target.range)}  ${formatDegrees(target.angleOff)} off`;
    const scale = 0.5;
    const [w, h] = vec2.scale(vec2.create(), this.font.MeasureString(text), scale);
    const cos = Math.cos(angle), sin = Math.sin(angle), gap = 30;
    const labelX = Math.min(this.width - 12 - w, Math.max(12, position[0] - cos * gap - w * (cos + 1) / 2));
    const labelY = Math.min(this.height - 12 - h, Math.max(12, position[1] - sin * gap - h * (sin + 1) / 2));
    this.drawText(spriteBatch, text, [labelX, labelY], scale);
  }

  /** The target's numbers, in a block at the lower right. */
  private drawDataBlock(spriteBatch: SpriteBatch, targeting: TargetingSystem, target: TargetData) {
    const status = targeting.IsLocked ? 'LOCK'
      : targeting.LockProgress > 0 ? `LOCKING ${Math.round(targeting.LockProgress * 100)}%`
      : 'TRACK';
    const { Position: p } = target.contact;
    const rows: [string, string][] = [
      ['TGT', target.contact.Name],
      ['RNG', formatRange(target.range)],
      ['CLS', formatClosure(target.closureRate)],
      ['ASP', `${formatDegrees(target.aspect)} ${target.aspectSide < 0 ? 'L' : 'R'}`],
      ['ALT', `${Math.round(HeightAboveGround(p))} m`],
    ];
    const scale = 0.5, lineHeight = 22;
    const left = this.width - 250, top = this.height - 64 - (rows.length + 1) * lineHeight;
    rows.forEach(([label, value], i) => {
      this.drawText(spriteBatch, label, [left, top + i * lineHeight], scale);
      this.drawText(spriteBatch, value, [left + 52, top + i * lineHeight], scale);
    });
    this.drawText(spriteBatch, status, [left, top + rows.length * lineHeight], scale, targeting.IsLocked ? LockRed : HudGreen);
  }
}
