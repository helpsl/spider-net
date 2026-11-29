import { mat4, vec3, type ReadonlyVec3 } from "gl-matrix";
import type InputState from "../../core/InputState";
import type { NetworkGamer } from "../../core/NetworkSession";
import type { OnScreenButton } from "../../core/OnScreenControls";
import type PacketReader from "../../core/PacketReader";
import type Color from "../../types/Color";
import Ship from "../Ship";
import { GroundHeight } from "../TerrainNoise";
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

/** Builds the course for a seed: rings over the land ahead of the start, turning gently. */
function BuildCourse(seed: string): Ring[] {
  const random = SeededRandom(HashString(seed));
  const start = new Ship();
  start.Reset(0);
  const centres: vec3[] = [];
  let heading = 0;  // the start flies towards -z
  const at = vec3.clone(start.Position);
  for (let i = 0; i < RingCount; i++) {
    const distance = i === 0 ? 320 : 380 + random() * 160;
    heading += i === 0 ? 0 : (random() - 0.5) * 1.3;
    const x = at[0] - Math.sin(heading) * distance, z = at[2] - Math.cos(heading) * distance;
    // Clear of the ground all along the way there, plus a little variety.
    let ground = 0;
    for (let s = 1; s <= 8; s++)
      ground = Math.max(ground, GroundHeight(at[0] + (x - at[0]) * s / 8, at[2] + (z - at[2]) * s / 8));
    vec3.set(at, x, Math.min(ground + 45 + random() * 70, 1700), z);
    centres.push(vec3.clone(at));
  }
  return centres.map((centre, i) => {
    // Facing along the course: from the ring before to the ring after.
    const before = i === 0 ? start.Position : centres[i - 1];
    const after = i === centres.length - 1 ? centre : centres[i + 1];
    const direction = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), after, before));
    // The torus mesh lies around the Y axis: turn Y to face the direction.
    const y = direction;
    const x = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], y));
    const z = vec3.cross(vec3.create(), x, y);
    const s = RingMeshScale;
    const world = mat4.fromValues(
      x[0] * s, x[1] * s, x[2] * s, 0,
      y[0] * s, y[1] * s, y[2] * s, 0,
      z[0] * s, z[1] * s, z[2] * s, 0,
      centre[0], centre[1], centre[2], 1);
    return { Centre: centre, Direction: direction, World: world };
  });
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
  readonly HelpText = 'Fly through the rings    R: restart';

  private seed = '';
  private rings: Ring[] = [];
  private next = 0;
  private startedAt = 0;
  private time = 0;
  private finishedTime: number | null = null;
  private best: number | null = null;
  private readonly lastPosition = vec3.create();
  /** Finishing times in this session, by player name. */
  private readonly results = new Map<string, number>();
  private message = '';
  private messageUntil = 0;

  Update(ctx: ModeContext, _input: InputState, deltaTime: number) {
    if (ctx.Seed !== this.seed)
      this.setCourse(ctx.Seed, ctx);
    const ship = ctx.Ship;
    if (this.next > 0 && this.finishedTime === null)
      this.time = (performance.now() - this.startedAt) / 1000;

    const ring = this.rings[this.next];
    if (ring && this.passedThrough(ring, this.lastPosition, ship.Position)) {
      if (this.next === 0)
        this.startedAt = performance.now();
      this.next++;
      if (this.next === this.rings.length)
        this.finish(ctx);
      else
        this.flash(this.next === 1 ? 'Go!' : `${this.next} / ${this.rings.length}`);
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
    const progress = this.finishedTime !== null ? 'Finished' : `Ring ${Math.min(this.next + 1, this.rings.length)} / ${this.rings.length}`;
    ctx.DrawText(progress, [right, 100], 0.7);
    ctx.DrawText(FormatTime(this.finishedTime ?? this.time), [right, 132], 1.1);
    if (this.best !== null)
      ctx.DrawText(`Best ${FormatTime(this.best)}`, [right, 182], 0.6);
    let y = 214;
    for (const [name, time] of [...this.results].sort((a, b) => a[1] - b[1])) {
      ctx.DrawText(`${FormatTime(time)}  ${name}`, [right, y], 0.5);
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
    // The only message: someone finished, in this many seconds.
    const time = reader.ReadSingle();
    const previous = this.results.get(sender.Gamertag);
    if (previous === undefined || time < previous)
      this.results.set(sender.Gamertag, time);
    this.flash(`${sender.Gamertag}: ${FormatTime(time)}`);
  }

  private setCourse(seed: string, ctx: ModeContext) {
    this.seed = seed;
    this.rings = BuildCourse(seed);
    this.results.clear();
    try {
      const saved = Number(localStorage.getItem(this.bestKey()));
      this.best = saved > 0 ? saved : null;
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
    vec3.copy(this.lastPosition, ctx.Ship.Position);
    this.flash('Fly through the first ring to start');
  }

  private finish(ctx: ModeContext) {
    const time = (performance.now() - this.startedAt) / 1000;
    this.finishedTime = time;
    const record = this.best === null || time < this.best;
    if (record) {
      this.best = time;
      try {
        localStorage.setItem(this.bestKey(), String(time));
      } catch {
        // Private browsing: the best time lasts this visit only.
      }
    }
    this.flash(record ? `New best: ${FormatTime(time)}!` : `Finished: ${FormatTime(time)}`);
    const me = ctx.Session?.LocalGamers[0];
    if (me) {
      const previous = this.results.get(me.Gamertag);
      if (previous === undefined || time < previous)
        this.results.set(me.Gamertag, time);
      ctx.Send((writer) => writer.WriteSingle(time));
    }
  }

  private bestKey() {
    return `space-race-best-${HashString(this.seed)}`;
  }

  private flash(message: string) {
    this.message = message;
    this.messageUntil = performance.now() + 2500;
  }

  /** Whether the ship crossed the ring's plane, going the right way, inside it, between two positions. */
  private passedThrough(ring: Ring, from: ReadonlyVec3, to: ReadonlyVec3) {
    const before = vec3.dot(vec3.sub(vec3.create(), from, ring.Centre), ring.Direction);
    const after = vec3.dot(vec3.sub(vec3.create(), to, ring.Centre), ring.Direction);
    if (!(before < 0 && after >= 0))
      return false;
    const crossing = vec3.lerp(vec3.create(), from, to, before / (before - after));
    return vec3.distance(crossing, ring.Centre) <= RingRadius;
  }
}
