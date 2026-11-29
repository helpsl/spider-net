import { vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../../utils/CreateBuffer";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import CreateVertexArray from "../../utils/CreateVertexArray";
import GetUniformLocation from "../../utils/GetUniformLocation";
import type DayNight from "../DayNight";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { SeaLevel, TerrainHeight } from "../TerrainNoise";
import { LogDepthGLSL } from "../TerrainRenderer";
import { FloatsPerVertex, type GrassReply, type GrassRequest, type GrassTussock } from "./GrassTypes";
import GrassWorkerUrl from "./GrassWorker.ts?worker";

/**
 * Grass on the planet's grassy ground: tussocks grown by Verdant's
 * generator (on a worker, see GrassWorker), drawn instanced round the
 * ship in two tiers: close, detailed tussocks; then sparser, simpler
 * ones further out; then just the terrain's grass colour.
 *
 * - Tussocks sit on a fixed grid on the terrain's chart (see
 *   TerrainRenderer), jittered per cell, so they stay put as the camera
 *   moves. Each cell's ground height and whether it's grass (the terrain's
 *   own colour rules: above the beach, below the forest, not steep) is
 *   worked out once on the CPU, a few hundred cells a frame as they come
 *   into range.
 * - They shrink into the ground at each tier's edge, so none pop.
 * - Wind sways them as in Verdant (its per-vertex sway, flutter and phase);
 *   the ship's downdraft flattens them when it flies low.
 * - Nothing is drawn, or worked out, with the player (ship or walker) more than MaxHeight
 *   above the ground.
 */

interface Tier {
  /** Grid spacing on the chart, metres. */
  spacing: number;
  /** Drawn out to this distance from the ship (shrinking in over the last FadeWidth). */
  outer: number;
  /** ...and from this distance (growing in over the first FadeWidth). */
  inner: number;
  /** New cells this tier may work out per frame (each needs three terrain heights: a few microseconds each). */
  budget: number;
  /** Tussock scale range. */
  scale: [number, number];
  /** Verdant settings for this tier's variants (see GrassVariant). */
  density: number;
  lod: number;
  aspect: number;
  arch: number;
}

// Round the ship, which is what the chase camera looks at: close, detailed
// meadow tussocks; then sparser, bigger, simpler ones.
const Tiers: Tier[] = [
  { spacing: 0.9, inner: 0, outer: 12, budget: 60, scale: [1.6, 2.4], density: 0.5, lod: 2, aspect: 0.035, arch: 0.45 },
  // Broad blades: they're 10 m or more away, where thin ones would vanish between pixels.
  { spacing: 1.8, inner: 10, outer: 40, budget: 90, scale: [2.2, 3.2], density: 0.35, lod: 3, aspect: 0.08, arch: 0.45 },
];
/** Blade length, metres: meadow grass, so it reads from the chase camera. */
const BladeLength = 0.55;
const FadeWidth = 2;
const VariantsPerTier = 4;
/** No grass is drawn (or worked out) with the ship higher than this above the ground. */
const MaxHeight = 40;
/** Floats per instance: offset from the anchor (3), up (3), yaw, scale, tint. */
const FloatsPerInstance = 9;

const vertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_normal;
layout (location = 2) in vec3 a_color;
layout (location = 3) in vec3 a_wind;       // sway, flutter, phase
layout (location = 4) in float a_ao;
layout (location = 5) in vec3 a_offset;     // instance: from the anchor's surface point
layout (location = 6) in vec3 a_up;
layout (location = 7) in vec3 a_yawScaleTint;

uniform mat4 u_viewProjection;      // camera-relative
uniform vec3 u_anchorFromCamera;
uniform vec3 u_chartX;              // the chart's X axis (for each tussock's heading)
uniform vec3 u_aroundFromCamera;    // the player (ship or on foot): the grass is round them
uniform vec3 u_shipFromCamera;      // the player's ship: its downdraft flattens the grass...
uniform float u_downdraft;          // ... while it flies (0 or 1)
uniform float u_time;
uniform float u_wind;
uniform vec2 u_fade;                // this tier's inner and outer distances

out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out vec3 v_fromCamera;
out float v_height;   // up the blade: 0 at the root, 1 at a tall blade's tip
out float v_hue;      // this tussock's own: greener (0) to yellower (1)

${LogDepthGLSL}

void main() {
  vec3 up = a_up;
  float yaw = a_yawScaleTint.x;
  float scale = a_yawScaleTint.y;
  vec3 base = u_anchorFromCamera + a_offset;

  // Shrink into the ground near the tier's edges, so tussocks never pop.
  float distance = length(base - u_aroundFromCamera);
  float fade = smoothstep(u_fade.y, u_fade.y - ${FadeWidth.toFixed(1)}, distance);
  if (u_fade.x > 0.0)
    fade *= smoothstep(u_fade.x, u_fade.x + ${FadeWidth.toFixed(1)}, distance);
  scale *= fade;

  // The tussock's frame: up, and the chart's X turned by its yaw about up.
  vec3 x0 = normalize(u_chartX - up * dot(u_chartX, up));
  vec3 z0 = cross(x0, up);
  vec3 tx = x0 * cos(yaw) + z0 * sin(yaw);
  vec3 tz = cross(tx, up);

  // Verdant's wind: sway rises from the root, with each blade's phase.
  vec3 p = a_position;
  float sway = a_wind.x * u_wind, flutter = a_wind.y * u_wind;
  p.x += sin(u_time * 1.7 + a_wind.z + p.y * 0.08) * sway * 0.22 + sin(u_time * 5.2 + a_wind.z * 2.0) * flutter * 0.03;
  p.z += cos(u_time * 1.3 + a_wind.z * 1.4) * sway * 0.16;

  vec3 world = base + (tx * p.x + up * p.y + tz * p.z) * scale;
  vec3 normal = tx * a_normal.x + up * a_normal.y + tz * a_normal.z;

  // The ship's downdraft: flattened and pushed away right below it, when
  // it flies very low (a gentle wash: the grass round it stays standing).
  vec3 fromShip = world - u_shipFromCamera;
  float below = -dot(fromShip, up);
  vec3 across = fromShip + up * below;
  float reach = 7.0;
  float push = clamp(1.0 - length(across) / reach, 0.0, 1.0) * clamp(1.0 - (below - 3.0) / 7.0, 0.0, 1.0) * step(0.0, below) * u_downdraft;
  float height = dot(world - base, up);
  world += normalize(across + 1e-4) * push * height * 1.6 * (0.8 + 0.2 * sin(u_time * 9.0 + a_wind.z));
  world -= up * push * height * 0.6;

  v_normal = normal;
  v_color = a_color * a_yawScaleTint.z;
  v_ao = a_ao;
  v_height = clamp(a_position.y / ${(BladeLength * 0.8).toFixed(3)}, 0.0, 1.0);
  v_hue = fract(a_yawScaleTint.z * 37.0);
  v_fromCamera = world;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec3 v_normal;
in vec3 v_color;
in float v_ao;
in vec3 v_fromCamera;
in float v_height;
in float v_hue;
uniform vec3 u_toSun;
uniform vec3 u_sunColor;     // the sunlight here, after the air (DayNight.SunColor)
uniform vec3 u_ambient;
uniform vec3 u_moonDirection;
uniform vec3 u_moonColor;
out vec4 outColor;
void main() {
  // Blades are thin: lit from either side, and glowing when the sun's behind them.
  vec3 n = normalize(gl_FrontFacing ? v_normal : -v_normal);
  vec3 toEye = normalize(-v_fromCamera);
  float direct = max(dot(n, u_toSun), 0.0);
  float through = pow(max(dot(-toEye, u_toSun), 0.0), 4.0) * 0.6;
  vec3 light = u_ambient * (0.45 + 0.55 * v_ao) + u_sunColor * (0.78 * direct + through) + u_moonColor * max(dot(n, -u_moonDirection), 0.0) * 0.5;
  // Dark, shaded roots; light tips, from fresh green to straw, so tussocks
  // stand out against the ground they grow from.
  vec3 tip = mix(vec3(0.42, 0.62, 0.22), vec3(0.68, 0.66, 0.30), v_hue);
  vec3 color = mix(v_color * 0.55, mix(v_color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, v_height));
  outColor = vec4(color * light, 1.0);
}`;

interface Instance { offset: [number, number, number]; up: [number, number, number]; yaw: number; scale: number; tint: number }

/** A number for cell (i, j): cells on a chart are well within ±KeyRange / 2 of its anchor. */
const KeyRange = 2 ** 24;
const CellKey = (i: number, j: number) => i * KeyRange + j;

/** A hash of two integers and a salt to [0, 1). */
function hash(i: number, j: number, salt: number) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise (0..1) on cells of 1, smoothly interpolated between hashed corners. */
function smoothNoise(x: number, y: number, salt: number) {
  const i = Math.floor(x), j = Math.floor(y);
  let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, salt), b = hash(i + 1, j, salt), c = hash(i, j + 1, salt), d = hash(i + 1, j + 1, salt);
  return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
}

export default class GrassRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation>;
  /** Per tier, per variant: its mesh's vertex array and instance buffer, once the worker has grown it. */
  private readonly meshes: { vao: WebGLVertexArrayObject, instances: WebGLBuffer, indexCount: number, count: number }[][] = [];
  /** Per tier: cell key → instance (null: no grass there), on the current chart. */
  private readonly cells = Tiers.map(() => new Map<number, Instance | null>());
  /** Per tier: the camera's cell when the instances were last gathered. */
  private readonly gatheredAt = Tiers.map(() => NaN);
  /** Per tier, per variant: instance data being gathered, preallocated for every cell in reach. */
  private readonly gathering = Tiers.map((tier) => {
    const reach = Math.ceil(tier.outer / tier.spacing);
    return Array.from({ length: VariantsPerTier }, () => new Float32Array((2 * reach + 1) ** 2 * FloatsPerInstance));
  });
  private chartVersion = -1;
  private worker: Worker | null = null;
  private time = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.uniforms = Object.fromEntries(['u_viewProjection', 'u_anchorFromCamera', 'u_chartX', 'u_aroundFromCamera', 'u_shipFromCamera', 'u_downdraft', 'u_time', 'u_wind', 'u_fade',
      'u_logDepthFar', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonDirection', 'u_moonColor']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));
  }

  /** Starts growing the tussocks on a worker (once), the first time grass could be seen. */
  private startGrowing() {
    if (this.worker)
      return;
    this.worker = new Worker(GrassWorkerUrl);
    const request: GrassRequest = {
      variants: Tiers.flatMap((tier, t) => Array.from({ length: VariantsPerTier }, (_, v) => ({
        seed: 1000 + t * 100 + v * 17, bladeLength: BladeLength, density: tier.density, lod: tier.lod, aspect: tier.aspect, arch: tier.arch,
      }))),
    };
    this.worker.onmessage = (event: MessageEvent<GrassReply>) => {
      const tussocks = event.data.tussocks;
      Tiers.forEach((_, t) => {
        this.meshes[t] = tussocks.slice(t * VariantsPerTier, (t + 1) * VariantsPerTier).map((mesh) => this.upload(mesh));
      });
      this.worker?.terminate();
      this.gatheredAt.fill(NaN);
    };
    this.worker.postMessage(request);
  }

  private upload(tussock: GrassTussock) {
    const { gl } = this;
    const vao = CreateVertexArray(gl);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ARRAY_BUFFER, tussock.Vertices, gl.STATIC_DRAW);
    const stride = FloatsPerVertex * 4;
    [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9], [4, 1, 12]].forEach(([location, size, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
    });
    const instances = CreateBuffer(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    const instanceStride = FloatsPerInstance * 4;
    [[5, 0], [6, 3], [7, 6]].forEach(([location, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, instanceStride, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tussock.Indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, instances, indexCount: tussock.Indices.length, count: 0 };
  }

  /**
   * The tussock (if any) for a tier's cell (i, j) on the chart: a jittered
   * point in the cell, on the ground, if the ground there is grass.
   */
  private cellInstance(tier: Tier, t: number, i: number, j: number, anchor: ReadonlyVec3, axisX: ReadonlyVec3, axisZ: ReadonlyVec3): Instance | null {
    const u = (i + 0.15 + hash(i, j, t * 7 + 1) * 0.7) * tier.spacing;
    const v = (j + 0.15 + hash(i, j, t * 7 + 2) * 0.7) * tier.spacing;
    // The chart point, projected onto the sphere (as the terrain does).
    const height = (du: number, dv: number) => {
      const d = [0, 1, 2].map((k) => anchor[k] * Radius + axisX[k] * (u + du) + axisZ[k] * (v + dv));
      const length = Math.hypot(d[0], d[1], d[2]);
      return { up: d.map((x) => x / length) as [number, number, number], land: TerrainHeight(d[0] / length * Radius, d[1] / length * Radius, d[2] / length * Radius) };
    };
    const here = height(0, 0);
    // The terrain's grass: above the beach, below the forest, not steep; in patches.
    if (here.land < SeaLevel + 2.5 || here.land > 60)
      return null;
    const slope = Math.hypot(height(1, 0).land - here.land, height(0, 1).land - here.land);
    if (slope > 0.35)
      return null;
    // The odd bare patch: rounded (smooth noise, 8 m cells, the same for both tiers).
    if (smoothNoise(u / 8, v / 8, 99) < 0.22)
      return null;
    const r = Radius + here.land;
    const anchorPoint = [0, 1, 2].map((k) => anchor[k] * Radius);
    return {
      offset: [0, 1, 2].map((k) => here.up[k] * r - anchorPoint[k]) as [number, number, number],
      up: here.up,
      yaw: hash(i, j, t * 7 + 3) * Math.PI * 2,
      scale: tier.scale[0] + (tier.scale[1] - tier.scale[0]) * hash(i, j, t * 7 + 4),
      tint: 0.85 + 0.3 * hash(i, j, t * 7 + 5),
    };
  }

  /**
   * Draws the grass round `around` (the player: world position, doubles). Call after the
   * terrain (which keeps the chart up to date), with the depth test on.
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    around: ReadonlyVec3, shipPosition: ReadonlyVec3, downdraft: number, dayNight: DayNight, logDepthFar: number, deltaTime: number) {
    if (HeightAboveGround(around) > MaxHeight)
      return;
    this.startGrowing();
    if (this.meshes.length < Tiers.length)
      return;
    const { gl, uniforms: u } = this;
    this.time += deltaTime;
    if (chart.Version !== this.chartVersion) {
      // The chart moved: everything on it starts again.
      this.chartVersion = chart.Version;
      this.cells.forEach((cells) => cells.clear());
      this.gatheredAt.fill(NaN);
    }

    // The player on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const cameraU = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const cameraV = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;

    Tiers.forEach((tier, t) => {
      let budget = tier.budget;
      const ci = Math.round(cameraU / tier.spacing), cj = Math.round(cameraV / tier.spacing);
      const key = CellKey(ci, cj);
      const reach = Math.ceil(tier.outer / tier.spacing);
      const cells = this.cells[t];
      if (this.gatheredAt[t] === key)
        return;
      // Gather the instances in reach (working out new cells within the budget),
      // and forget cells well out of reach.
      const lists = this.gathering[t];
      const lengths = new Array<number>(VariantsPerTier).fill(0);
      let complete = true;
      for (let j = cj - reach; j <= cj + reach; j++)
        for (let i = ci - reach; i <= ci + reach; i++) {
          const distance = Math.hypot(i - cameraU / tier.spacing, j - cameraV / tier.spacing) * tier.spacing;
          if (distance > tier.outer + tier.spacing || distance < tier.inner - tier.spacing)
            continue;
          const cellKey = CellKey(i, j);
          let instance = cells.get(cellKey);
          if (instance === undefined) {
            if (budget <= 0) { complete = false; continue; }
            budget--;
            instance = this.cellInstance(tier, t, i, j, a, chart.AxisX, chart.AxisZ);
            cells.set(cellKey, instance);
          }
          if (instance) {
            const v = Math.floor(hash(i, j, t * 7 + 6) * VariantsPerTier);
            const list = lists[v];
            let n = lengths[v];
            list[n++] = instance.offset[0]; list[n++] = instance.offset[1]; list[n++] = instance.offset[2];
            list[n++] = instance.up[0]; list[n++] = instance.up[1]; list[n++] = instance.up[2];
            list[n++] = instance.yaw; list[n++] = instance.scale; list[n++] = instance.tint;
            lengths[v] = n;
          }
        }
      if (cells.size > (2 * reach + 3) ** 2 * 2)
        for (const cellKey of cells.keys()) {
          const i = Math.round(cellKey / KeyRange), j = cellKey - i * KeyRange;
          if (Math.abs(i - ci) > reach + 2 || Math.abs(j - cj) > reach + 2)
            cells.delete(cellKey);
        }
      this.meshes[t].forEach((mesh, v) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
        gl.bufferData(gl.ARRAY_BUFFER, lists[v], gl.DYNAMIC_DRAW, 0, lengths[v]);
        mesh.count = lengths[v] / FloatsPerInstance;
      });
      // Finished only once every cell in reach is known; otherwise gather again next frame.
      this.gatheredAt[t] = complete ? key : NaN;
    });

    gl.useProgram(this.program);
    gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    const anchorPoint = [0, 1, 2].map((k) => Centre[k] + a[k] * Radius - eye[k]);
    gl.uniform3f(u.u_anchorFromCamera, anchorPoint[0], anchorPoint[1], anchorPoint[2]);
    gl.uniform3fv(u.u_chartX, chart.AxisX);
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform3f(u.u_shipFromCamera, shipPosition[0] - eye[0], shipPosition[1] - eye[1], shipPosition[2] - eye[2]);
    gl.uniform1f(u.u_downdraft, downdraft);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_wind, 0.6);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.SunColor);
    gl.uniform3fv(u.u_ambient, dayNight.Ambient);
    const moon = dayNight.Daylight < 0.5;
    gl.uniform3fv(u.u_moonDirection, dayNight.LightDirection);
    gl.uniform3fv(u.u_moonColor, moon ? dayNight.LightColor : [0, 0, 0]);
    Tiers.forEach((tier, t) => {
      gl.uniform2f(u.u_fade, tier.inner, tier.outer);
      for (const mesh of this.meshes[t]) {
        if (!mesh.count)
          continue;
        gl.bindVertexArray(mesh.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0, mesh.count);
      }
    });
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}
