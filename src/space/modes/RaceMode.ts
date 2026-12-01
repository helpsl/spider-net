import { mat4, vec3, type ReadonlyVec3 } from "gl-matrix";
import type InputState from "../../core/InputState";
import type { NetworkGamer } from "../../core/NetworkSession";
import type { OnScreenButton } from "../../core/OnScreenControls";
import type PacketReader from "../../core/PacketReader";
import type Color from "../../types/Color";
import Ship from "../Ship";
import { LandHeightBelow, PointOnMap, Position, UpAt } from "../Planet";
import { ModeId, type GameMode, type ModeContext } from "./GameMode";
import { HashString, SeededRandom } from "./Random";

const RingCount = 12;
/** Inner radius you fly through, metres. */
const RingRadius = 16;
const RingThickness = 2.4;
/** The mesh is a unit-diameter torus; this scales it so its tube centres sit at RingRadius + half the thickness. */
const RingMeshScale = (RingRadius + RingThickness / 2) * 2;

const NextColor: Color = [1, 0.85, 0.15, 1];
const LaterColor: Color = [0.95, 0.95, 1, 0.9];
const FinishColor: Color = [0.3, 1, 0.45, 1];

interface Ring {
  Centre: vec3;
  /** Which way to fly through it. */
  Direction: vec3;
  World: mat4;
}

/** A matrix of doubles (world positions are millions of metres: see Planet). */
function WorldMatrix(): mat4 {
  return new Float64Array(16) as unknown as mat4;
}

/**
 * Builds the course for a seed: rings over the land ahead of the start,
 * turning gently. Laid out on the map round the start (Planet.PointOnMap),
 * so it follows the planet's curve.
 */
function BuildCourse(seed: string): Ring[] {
  const random = SeededRandom(HashString(seed));
  const [landX, landZ] = Ship.FindLandNear(0, 0);
  // Where the ship starts (see Ship.Reset), on the map.
  let x = landX, z = landZ + 300;
  const startPoint = PointOnMap(x, z, 70);
  const ground = (mx: number, mz: number) => Math.max(0, LandHeightBelow(PointOnMap(mx, mz, 0)));
  const centres: vec3[] = [];
  let heading = 0;  // the start flies north (towards -z on the map)
  for (let i = 0; i < RingCount; i++) {
    const distance = i === 0 ? 320 : 380 + random() * 160;
    heading += i === 0 ? 0 : (random() - 0.5) * 1.3;
    const nx = x - Math.sin(heading) * distance, nz = z - Math.cos(heading) * distance;
    // Clear of the ground all along the way there, plus a little variety.
    let highest = 0;
    for (let step = 1; step <= 8; step++)
      highest = Math.max(highest, ground(x + (nx - x) * step / 8, z + (nz - z) * step / 8));
    const height = Math.min(highest + 45 + random() * 70, 1700);
    centres.push(PointOnMap(nx, nz, height - ground(nx, nz)));
    x = nx; z = nz;
  }
  return centres.map((centre, i) => {
    // Facing along the course: from the ring before to the ring after.
    const before = i === 0 ? startPoint : centres[i - 1];
    const after = i === centres.length - 1 ? centre : centres[i + 1];
    const direction = vec3.normalize(Position(), vec3.sub(Position(), after, before));
    // The torus mesh lies around the Y axis: turn Y to face the direction.
    const y = direction;
    const up = UpAt(centre);
    const ax = vec3.normalize(Position(), vec3.cross(Position(), Math.abs(vec3.dot(y, up)) > 0.9 ? [1, 0, 0] : up, y));
    const az = vec3.cross(Position(), ax, y);
    const k = RingMeshScale;
    const world = WorldMatrix();
    (world as unknown as Float64Array).set([
      ax[0] * k, ax[1] * k, ax[2] * k, 0,
      y[0] * k, y[1] * k, y[2] * k, 0,
      az[0] * k, az[1] * k, az[2] * k, 0,
      centre[0], centre[1], centre[2], 1]);
    return { Centre: centre, Direction: direction, World: world };
  });
}

interface Result { Score: number; Time: number }

/** Higher score wins; on equal scores, the faster time. */
function IsBetter(a: Result, b: Result) {
  return a.Score > b.Score || (a.Score === b.Score && a.Time < b.Time);
}

/** Points for passing a ring this far from its centre: 100 dead centre, 50 at the rim, none outside. */
function RingPoints(distance: number) {
  return distance > RingRadius ? 0 : Math.round(100 - 50 * distance / RingRadius);
}

function FormatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/**
 * Fly through a course of rings against the clock. The clock starts at
 * the first ring; R starts again. Best times are kept on this device, per
 * course. In a session everyone races the same course (seeded from the
 * session) and sees each other's finishing times.
 */
export default class RaceMode implements GameMode {
  readonly Id = ModeId.Race;
  readonly HelpText = 'Fly through the rings: the closer to the middle, the more points    R: restart';

  private seed = '';
  private rings: Ring[] = [];
  private next = 0;
  private startedAt = 0;
  private time = 0;
  private finishedTime: number | null = null;
  /** Points from the rings so far, and the whole result once finished. */
  private ringPoints = 0;
  private score = 0;
  private best: Result | null = null;
  private readonly lastPosition = Position();
  /** Results in this session, by player name. */
  private readonly results = new Map<string, Result>();
  private message = '';
  private messageUntil = 0;

  Update(ctx: ModeContext, _input: InputState, deltaTime: number) {
    if (ctx.Seed !== this.seed)
      this.setCourse(ctx.Seed, ctx);
    const ship = ctx.Ship;
    if (this.next > 0 && this.finishedTime === null)
      this.time = (performance.now() - this.startedAt) / 1000;

    // Crossing the next ring's plane anywhere moves on to the ring after:
    // through the middle earns the most, a miss earns nothing.
    const ring = this.rings[this.next];
    const miss = ring ? this.crossing(ring, this.lastPosition, ship.Position) : null;
    if (ring && miss !== null) {
      if (this.next === 0)
        this.startedAt = performance.now();
      const points = RingPoints(miss);
      this.ringPoints += points;
      this.next++;
      if (this.next === this.rings.length)
        this.finish(ctx);
      else
        this.flash(points === 0 ? 'Missed' : points >= 95 ? `Perfect +${points}` : `+${points}`);
    }
    vec3.copy(this.lastPosition, ship.Position);
    void deltaTime;
  }

  OnReset(ctx: ModeContext) {
    this.restart(ctx);
  }

  Draw3D(ctx: ModeContext) {
    const { gl } = ctx;
    // Rings show from both sides.
    gl.disable(gl.CULL_FACE);
    for (let i = this.next; i < this.rings.length; i++) {
      const last = i === this.rings.length - 1;
      const color = i === this.next ? (last ? FinishColor : NextColor) : LaterColor;
      // Further rings fainter, so the next one stands out.
      const fade = i === this.next ? 1 : Math.max(0.25, 0.7 - (i - this.next) * 0.1);
      ctx.DrawMesh(ctx.Meshes.Torus, this.rings[i].World, [color[0] * fade, color[1] * fade, color[2] * fade, 1], true);
    }
    gl.enable(gl.CULL_FACE);
  }

  DrawHud(ctx: ModeContext) {
    const ring = this.rings[this.next];
    if (ring) {
      const last = this.next === this.rings.length - 1;
      ctx.Markers.DrawMarker(ctx.SpriteBatch, ring.Centre, ctx.ViewProjection,
        `${Math.round(vec3.distance(ring.Centre, ctx.Ship.Position))} m`, last ? FinishColor : NextColor);
    }
    const right = ctx.ScreenWidth - 330;
    const progress = this.finishedTime !== null ? `Finished: ${this.score} points` : `Ring ${Math.min(this.next + 1, this.rings.length)} / ${this.rings.length}    ${this.ringPoints} pts`;
    ctx.DrawText(progress, [right, 100], 0.7);
    ctx.DrawText(FormatTime(this.finishedTime ?? this.time), [right, 132], 1.1);
    if (this.best !== null)
      ctx.DrawText(`Best ${this.best.Score} pts, ${FormatTime(this.best.Time)}`, [right, 182], 0.6);
    let y = 214;
    for (const [name, result] of [...this.results].sort((a, b) => b[1].Score - a[1].Score)) {
      ctx.DrawText(`${result.Score}  ${FormatTime(result.Time)}  ${name}`, [right, y], 0.5);
      y += 24;
    }
    if (performance.now() < this.messageUntil) {
      const size = ctx.Font.MeasureString(this.message);
      ctx.DrawText(this.message, [(ctx.ScreenWidth - size[0] * 1.2) / 2, ctx.ScreenHeight * 0.3], 1.2);
    }
  }

  Buttons(ctx: ModeContext, hint: (key: string) => string): OnScreenButton[] {
    return [{ label: `Restart race${hint('R')}`, onPress: () => this.restart(ctx) }];
  }

  OnMessage(_ctx: ModeContext, reader: PacketReader, sender: NetworkGamer) {
    // The only message: someone finished, with this score and time.
    const result: Result = { Score: reader.ReadSingle(), Time: reader.ReadSingle() };
    const previous = this.results.get(sender.Gamertag);
    if (!previous || IsBetter(result, previous))
      this.results.set(sender.Gamertag, result);
    this.flash(`${sender.Gamertag}: ${result.Score} points`);
  }

  private setCourse(seed: string, ctx: ModeContext) {
    this.seed = seed;
    this.rings = BuildCourse(seed);
    this.results.clear();
    try {
      const saved = JSON.parse(localStorage.getItem(this.bestKey()) ?? 'null') as Result | null;
      this.best = saved && typeof saved.Score === 'number' && typeof saved.Time === 'number' ? saved : null;
    } catch {
      this.best = null;
    }
    this.restart(ctx);
  }

  private restart(ctx: ModeContext) {
    ctx.ResetShip();
    this.next = 0;
    this.time = 0;
    this.finishedTime = null;
    this.ringPoints = 0;
    this.score = 0;
    vec3.copy(this.lastPosition, ctx.Ship.Position);
    this.flash('Fly through the first ring to start');
  }

  private finish(ctx: ModeContext) {
    const time = (performance.now() - this.startedAt) / 1000;
    this.finishedTime = time;
    // A bonus for beating the par time (the course at a brisk 130 m/s).
    const timeBonus = Math.max(0, Math.round((this.parTime() - time) * 20));
    this.score = this.ringPoints + timeBonus;
    const result: Result = { Score: this.score, Time: time };
    const record = !this.best || IsBetter(result, this.best);
    if (record) {
      this.best = result;
      try {
        localStorage.setItem(this.bestKey(), JSON.stringify(result));
      } catch {
        // Private browsing: the best lasts this visit only.
      }
    }
    this.flash(`${record ? 'New best: ' : ''}${this.score} points (time bonus ${timeBonus})`);
    const me = ctx.Session?.LocalGamers[0];
    if (me) {
      const previous = this.results.get(me.Gamertag);
      if (!previous || IsBetter(result, previous))
        this.results.set(me.Gamertag, result);
      ctx.Send((writer) => { writer.WriteSingle(result.Score); writer.WriteSingle(result.Time); });
    }
  }

  private bestKey() {
    return `space-race-best-v2-${HashString(this.seed)}`;
  }

  /** Seconds to fly the course at 130 m/s. */
  private parTime() {
    let length = 0;
    for (let i = 1; i < this.rings.length; i++)
      length += vec3.distance(this.rings[i - 1].Centre, this.rings[i].Centre);
    return length / 130;
  }

  private flash(message: string) {
    this.message = message;
    this.messageUntil = performance.now() + 2500;
  }

  /**
   * If the ship crossed the ring's plane (going the right way) between two
   * positions: how far from the ring's centre, in metres; else null.
   */
  private crossing(ring: Ring, from: ReadonlyVec3, to: ReadonlyVec3) {
    const before = vec3.dot(vec3.sub(Position(), from, ring.Centre), ring.Direction);
    const after = vec3.dot(vec3.sub(Position(), to, ring.Centre), ring.Direction);
    if (!(before < 0 && after >= 0))
      return null;
    return vec3.distance(vec3.lerp(Position(), from, to, before / (before - after)), ring.Centre);
  }
}
