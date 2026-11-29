import { mat4, vec2, vec3 } from "gl-matrix";
import type InputState from "../../core/InputState";
import type { NetworkGamer } from "../../core/NetworkSession";
import type { OnScreenButton } from "../../core/OnScreenControls";
import type PacketReader from "../../core/PacketReader";
import type Color from "../../types/Color";
import type { ShipInput } from "../Ship";
import { Centre, LandHeightBelow, LocalFrame, Position, Radius, UpAt } from "../Planet";
import { SeaLevel } from "../TerrainNoise";
import { ModeId, type GameMode, type ModeContext } from "./GameMode";
import { HashString, SeededRandom } from "./Random";

const MaxFuel = 100;
/** Fuel per second: idling along, and with the throttle wide open. */
const CruiseBurn = 0.45;
const FullBurn = 1.6;
const RefuelRate = 25;
/** Touching down faster than this (m/s) is a crash. */
const SafeLandingSpeed = 40;
/** Steepest ground (1 - normal.y) a ship can land on. */
const MaxLandingSlope = 0.12;
const CrashRespawnSeconds = 2.5;

/** Pads are looked for once per cell of this grid (a 3D grid through the planet), metres. */
const PadCell = 1100;
const PadHalfSize = 14;
/** Landed within this distance of a pad's centre counts as on it. */
const PadReach = 18;
/** How far round the ship pads are looked for, in cells. */
const PadSearchCells = 3;

const NewPadColor: Color = [1, 0.6, 0.15, 1];
const VisitedPadColor: Color = [0.35, 1, 0.5, 1];

interface Pad {
  Key: string;
  Centre: vec3;
  World: mat4;
  Beacon: mat4;
}

/**
 * Landing and exploring: the ship burns fuel, faster with the throttle
 * open, and runs dry over a few minutes; out of fuel it can only glide
 * down. Landing pads sit on flat ground across the landscape, with
 * beacons; land on one gently (slow, on flat ground) to refuel, and find
 * as many as you can. Touch down too fast, too steep or in the sea and
 * the ship is lost, to start again from the last pad. Open the throttle
 * to take off.
 *
 * Pads come from the session's seed, so everyone sees the same ones.
 */
export default class LandingMode implements GameMode {
  readonly Id = ModeId.Landing;
  readonly HelpText = 'Land gently on pads to refuel    Space: take off';

  private fuel = MaxFuel;
  private myId = 'me';
  private seed = '';
  private readonly pads = new Map<string, Pad | null>();
  private readonly visited = new Set<string>();
  private lastPad: Pad | null = null;
  private crashed = 0;
  private message = '';
  private messageUntil = 0;

  FilterInput(ctx: ModeContext, input: ShipInput): ShipInput {
    if (this.crashed > 0)
      return { Steer: vec2.create(), Throttle: 0 };
    if (ctx.Ship.Landed)
      // No taking off on an empty tank.
      return this.fuel > 0 ? input : { Steer: input.Steer, Throttle: 0 };
    if (this.fuel > 0)
      return input;
    // Out of fuel: no thrust, and the nose sinks into a glide.
    return { Steer: [input.Steer[0], Math.min(input.Steer[1], -0.3)], Throttle: -1 };
  }

  Update(ctx: ModeContext, _input: InputState, dt: number) {
    const ship = ctx.Ship;
    this.myId = ctx.MyId;
    if (ctx.Seed !== this.seed) {
      this.seed = ctx.Seed;
      this.pads.clear();
      this.visited.clear();
      this.lastPad = null;
      this.fuel = MaxFuel;
    }
    this.findPadsAround(ship.Position);

    if (this.crashed > 0) {
      this.crashed -= dt;
      if (this.crashed <= 0)
        this.respawn(ctx);
      return;
    }

    if (ship.Landed) {
      const pad = this.padUnder(ship.Position);
      if (pad) {
        this.fuel = Math.min(MaxFuel, this.fuel + RefuelRate * dt);
        this.lastPad = pad;
        if (!this.visited.has(pad.Key)) {
          this.visited.add(pad.Key);
          this.flash(this.visited.size === 1 ? 'Pad found: refuelling' : `Pad ${this.visited.size} found!`);
        }
      }
      return;
    }

    // Fuel burns with the throttle (a speed above cruise counts as open throttle).
    const throttle = Math.max(0, Math.min(1, (ship.Speed - 60) / 120));
    this.fuel = Math.max(0, this.fuel - (CruiseBurn + (FullBurn - CruiseBurn) * throttle) * dt);
    if (this.fuel === 0 && performance.now() > this.messageUntil)
      this.flash('Out of fuel: glide down and land');

    if (ship.TouchedGround)
      this.touchDown(ctx);
  }

  /** The ship met the ground: land if slow, level ground and dry, else crash. */
  private touchDown(ctx: ModeContext) {
    const ship = ctx.Ship;
    const inSea = LandHeightBelow(ship.Position) < SeaLevel + 0.5;
    const slope = this.slopeAt(ship.Position);
    const onPad = this.padUnder(ship.Position);
    if (!inSea && ship.Speed <= SafeLandingSpeed && (slope <= MaxLandingSlope || onPad)) {
      ship.Land();
      if (onPad)
        this.flash(`Landed on a pad: refuelling`);
      else
        this.flash('Landed. No fuel here: take off and find a pad');
      return;
    }
    this.crashed = CrashRespawnSeconds;
    // The wreck stays where it hit, hidden (IsShipHidden).
    ship.Land();
    this.flash(inSea ? 'Splashdown! The ship is lost' : ship.Speed > SafeLandingSpeed ? `Crashed at ${Math.round(ship.Speed * 3.6)} km/h: land slower` : 'Crashed: the ground was too steep');
  }

  private respawn(ctx: ModeContext) {
    if (this.lastPad) {
      // Back on the last pad, refuelled.
      ctx.Ship.LandAt(this.lastPad.Centre);
    } else {
      ctx.ResetShip();
    }
    this.fuel = MaxFuel;
  }

  IsShipHidden(id: string) {
    return id === this.myId && this.crashed > 0;
  }

  OnReset(ctx: ModeContext) {
    this.crashed = 0;
    this.respawn(ctx);
  }

  /** How steep the ground is below `p`: 0 flat, 1 a cliff. */
  private slopeAt(p: vec3) {
    const d = 3;
    const { north, east } = LocalFrame(p);
    const height = (de: number, dn: number) => LandHeightBelow(vec3.scaleAndAdd(Position(), vec3.scaleAndAdd(Position(), p, east, de), north, dn));
    const he = height(d, 0) - height(-d, 0), hn = height(0, d) - height(0, -d);
    // The normal in the local frame is (-he, 2d, -hn); one minus its up part, normalised:
    return 1 - 2 * d / Math.hypot(he, 2 * d, hn);
  }

  /** The pad `position` is over (within PadReach along the ground), if any. */
  private padUnder(position: vec3) {
    for (const pad of this.pads.values()) {
      if (!pad)
        continue;
      const offset = vec3.sub(Position(), position, pad.Centre);
      const up = UpAt(pad.Centre);
      vec3.scaleAndAdd(offset, offset, up, -vec3.dot(offset, up));
      if (vec3.length(offset) < PadReach)
        return pad;
    }
    return null;
  }

  /** Works out (once each) whether the grid cells round the ship's point on the surface hold a pad. */
  private findPadsAround(position: vec3) {
    const up = UpAt(position);
    const cell = up.map((u) => Math.floor(u * Radius / PadCell));
    // Forget pads far behind (they're found again, the same, if we come back).
    for (const key of this.pads.keys()) {
      const index = key.split(',').map(Number);
      if (index.some((v, axis) => Math.abs(v - cell[axis]) > PadSearchCells + 1))
        this.pads.delete(key);
    }
    for (let k = cell[2] - PadSearchCells; k <= cell[2] + PadSearchCells; k++)
      for (let j = cell[1] - PadSearchCells; j <= cell[1] + PadSearchCells; j++)
        for (let i = cell[0] - PadSearchCells; i <= cell[0] + PadSearchCells; i++) {
          const key = `${i},${j},${k}`;
          if (this.pads.has(key))
            continue;
          // Only cells the planet's surface passes through can hold a pad.
          const distance = Math.hypot((i + 0.5) * PadCell, (j + 0.5) * PadCell, (k + 0.5) * PadCell);
          this.pads.set(key, Math.abs(distance - Radius) < PadCell ? this.padInCell([i, j, k], key) : null);
        }
  }

  /** A pad where the surface crosses the cell, if a few tries find flat dry land. */
  private padInCell(index: number[], key: string): Pad | null {
    const random = SeededRandom(HashString(`${this.seed}:${key}`));
    for (let attempt = 0; attempt < 8; attempt++) {
      // A random point in the cell, taken to the surface; it must still be in the cell.
      const point = index.map((v) => (v + 0.1 + random() * 0.8) * PadCell);
      const length = Math.hypot(point[0], point[1], point[2]);
      const surface = point.map((v) => v / length * Radius);
      if (surface.some((v, axis) => Math.floor(v / PadCell) !== index[axis]))
        continue;
      const world = Position(Centre[0] + surface[0], Centre[1] + surface[1], Centre[2] + surface[2]);
      const { up, north, east } = LocalFrame(world);
      const heights = [[0, 0], [PadHalfSize, 0], [-PadHalfSize, 0], [0, PadHalfSize], [0, -PadHalfSize]]
        .map(([de, dn]) => LandHeightBelow(vec3.scaleAndAdd(Position(), vec3.scaleAndAdd(Position(), world, east, de), north, dn)));
      const low = Math.min(...heights), high = Math.max(...heights);
      if (low < SeaLevel + 2 || high - low > 2.5 || high > 260)
        continue;
      const centre = vec3.scaleAndAdd(Position(), world, up, high);
      // Lying flat on the planet: x east, y up, z south.
      const south = vec3.negate(Position(), north);
      const matrix = (position: vec3, size: [number, number, number]) => {
        const m = new Float64Array(16);
        m.set([
          east[0] * size[0], east[1] * size[0], east[2] * size[0], 0,
          up[0] * size[1], up[1] * size[1], up[2] * size[1], 0,
          south[0] * size[2], south[1] * size[2], south[2] * size[2], 0,
          position[0], position[1], position[2], 1]);
        return m as unknown as mat4;
      };
      const padTop = vec3.scaleAndAdd(Position(), centre, up, 0.2);
      const beaconAt = vec3.scaleAndAdd(Position(), centre, up, 20);
      vec3.scaleAndAdd(beaconAt, beaconAt, east, PadHalfSize);
      vec3.scaleAndAdd(beaconAt, beaconAt, south, PadHalfSize);
      return {
        Key: key, Centre: centre,
        World: matrix(padTop, [PadHalfSize * 2, 1, PadHalfSize * 2]),
        Beacon: matrix(beaconAt, [1.2, 40, 1.2]),
      };
    }
    return null;
  }

  private flash(text: string) {
    this.message = text;
    this.messageUntil = performance.now() + 3000;
  }

  Draw3D(ctx: ModeContext) {
    const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 300);
    for (const pad of this.pads.values()) {
      if (!pad)
        continue;
      const color = this.visited.has(pad.Key) ? VisitedPadColor : NewPadColor;
      ctx.DrawMesh(ctx.Meshes.Cube, pad.World, [0.45, 0.46, 0.5, 1], false);
      ctx.DrawMesh(ctx.Meshes.Cylinder, pad.Beacon, [color[0] * pulse, color[1] * pulse, color[2] * pulse, 1], true);
    }
  }

  DrawHud(ctx: ModeContext) {
    const ship = ctx.Ship;
    // The nearest pad not yet found, or else the nearest.
    let nearest: Pad | null = null, nearestDistance = Infinity;
    for (const pad of this.pads.values()) {
      if (!pad)
        continue;
      const distance = vec3.distance(pad.Centre, ship.Position) + (this.visited.has(pad.Key) ? 1e6 : 0);
      if (distance < nearestDistance) {
        nearest = pad;
        nearestDistance = distance;
      }
    }
    if (nearest && !(ship.Landed && this.padUnder(ship.Position) === nearest)) {
      const distance = vec3.distance(nearest.Centre, ship.Position);
      ctx.Markers.DrawMarker(ctx.SpriteBatch, nearest.Centre, ctx.ViewProjection,
        `Pad ${distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`}`,
        this.visited.has(nearest.Key) ? VisitedPadColor : NewPadColor);
    }

    const right = ctx.ScreenWidth - 330;
    const bars = Math.ceil(this.fuel / 10);
    const fuelColor: Color = this.fuel > 40 ? [0.4, 1, 0.5, 1] : this.fuel > 15 ? [1, 0.85, 0.2, 1] : [1, 0.3, 0.25, 1];
    ctx.DrawText(`FUEL ${'|'.repeat(bars)}${'.'.repeat(10 - bars)}`, [right, 100], 0.65, fuelColor);
    ctx.DrawText(`Pads found: ${this.visited.size}`, [right, 130], 0.6);
    if (ship.Landed)
      ctx.DrawText(this.padUnder(ship.Position) && this.fuel < MaxFuel ? 'Landed: refuelling' : 'Landed: throttle up to take off', [right, 158], 0.5);
    else if (ship.Altitude < 60)
      ctx.DrawText(`Touchdown below ${Math.round(SafeLandingSpeed * 3.6)} km/h`, [right, 158], 0.5, ship.Speed <= SafeLandingSpeed ? [0.4, 1, 0.5, 1] : [1, 0.5, 0.3, 1]);

    if (performance.now() < this.messageUntil) {
      const width = ctx.Font.MeasureString(this.message)[0] * 0.9;
      ctx.DrawText(this.message, [(ctx.ScreenWidth - width) / 2, ctx.ScreenHeight * 0.3], 0.9);
    }
  }

  Buttons(ctx: ModeContext, hint: (key: string) => string): OnScreenButton[] {
    void ctx;
    void hint;
    return [];
  }

  OnMessage(_ctx: ModeContext, _reader: PacketReader, _sender: NetworkGamer) {}
}
