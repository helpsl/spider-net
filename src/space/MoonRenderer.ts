import { mat3, quat, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import GetUniformLocation from "../utils/GetUniformLocation";
import { AtmosphereGLSL, ToneMapGLSL } from "./Atmosphere";
import type DayNight from "./DayNight";
import { NightGLSL } from "./DayNight";
import { Centre, MoonCentre, MoonRotation, Position } from "./Planet";
import { LogDepthGLSL } from "./TerrainRenderer";
import { LunarRadius, MoonAlbedo, MoonHeight } from "./MoonSurface";

/** Grid cells along a patch's side. */
const Cells = 16;
/** Vertices along a side, and with the extra ring for normals. */
const Side = Cells + 1;
/** Patches split into four as the camera comes within this many of their sizes. */
const SplitDistance = 2.2;
/** The finest patches: about 20 m across, their cells a little over a metre. */
const MaxLevel = 17;
/** The lowest and highest the surface goes (for what the horizon hides), metres from LunarRadius. */
const Lowest = -9000, Highest = 7000;
/** At most this long building patches each frame, milliseconds. */
const BuildBudget = 4;
/** Patches no longer drawn are kept this many frames, then freed, once there are more than KeepPatches. */
const KeepFrames = 120, KeepPatches = 700;
/** Further than FarTo from the moon's centre, it's drawn twice its size; nearer than FarFrom, its own. */
const FarFrom = 100_000_000, FarTo = 250_000_000;
/** The most sunlit ground is opened up by when you're on the moon in the dark (DayNight.LightScale is about 1.2 by day). */
const SunlitScale = 3;

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * The faces of the cube the sphere is made from: each face's outward
 * axis and the two across it (a × b = normal, so the grid's triangles wind
 * anticlockwise seen from outside).
 */
const Faces: [ReadonlyVec3, ReadonlyVec3, ReadonlyVec3][] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];

const vertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_position;   // relative to the patch's centre, in the moon's frame
layout(location = 1) in vec3 a_normal;
layout(location = 2) in float a_albedo;
layout(location = 3) in float a_sunlit;  // how far the sun stands above the ground round about, as a slope (below it: shadow)
uniform mat4 u_viewProjection;
uniform mat3 u_rotation;    // world from the moon's frame
uniform vec3 u_offset;      // the patch's centre, relative to the camera (world)
uniform float u_scale;      // drawn this much bigger than it is (from afar: see Draw)
out vec3 v_fromCamera;
out vec3 v_normal;
out float v_albedo;
out float v_sunlit;
out vec3 v_inscatter;
out vec3 v_transmittance;
${LogDepthGLSL}
${AtmosphereGLSL}
void main() {
  v_fromCamera = u_offset + u_rotation * a_position * u_scale;
  v_normal = u_rotation * a_normal;
  v_albedo = a_albedo;
  v_sunlit = a_sunlit;
  // Seen from the planet, through its air (nothing, from out in space).
  float distance = length(v_fromCamera);
  v_inscatter = scattering(v_fromCamera / distance, distance, 4, v_transmittance);
  gl_Position = logDepth(u_viewProjection * vec4(v_fromCamera, 1.0));
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec3 v_fromCamera;
in vec3 v_normal;
in float v_albedo;
in float v_sunlit;
in vec3 v_inscatter;
in vec3 v_transmittance;
uniform vec3 u_toSun;
uniform vec3 u_sunLight;     // the sunlight on the moon (white: no air there)
uniform vec3 u_earthLight;   // the planet's light on it (earthshine)
uniform vec3 u_toEarth;      // from the moon towards the planet
uniform vec3 u_ambient;      // light thrown back off the ground round about
uniform float u_lightScale;  // DayNight.LightScale, limited from afar (see MoonRenderer.Draw)
uniform float u_sunScale;    // the same for sunlit ground, limited at night (see MoonRenderer.Draw)
out vec4 outColor;
${ToneMapGLSL}
${NightGLSL}
uniform float u_scotopic;
void main() {
  vec3 n = normalize(v_normal);
  vec3 toEye = normalize(-v_fromCamera);
  // Dust scatters light back the way it came, with no darkening towards
  // the edge of the disc (Lommel-Seeliger, as the real moon), turned
  // towards Lambert's law in part, so slopes away from the sun still darken.
  float mu0 = max(dot(n, u_toSun), 0.0);
  float mu = max(dot(n, toEye), 0.0);
  float dust = 2.0 * mu0 / (mu0 + max(mu, 0.1));
  // In the ground's shadow where the sun's below its horizon; the edge
  // softened by the sun's width (half of it a slope of 0.0047), or by the
  // mesh's coarseness if that's more, so it's smooth, not stepped.
  float shadowEdge = max(0.0094, 1.5 * fwidth(v_sunlit));
  float sun = mix(mu0, dust, 0.6) * clamp(0.5 + v_sunlit / shadowEdge, 0.0, 1.0);
  // Brighter looking straight down the sunlight (the opposition surge).
  sun *= 1.0 + 0.3 * smoothstep(0.97, 1.0, dot(toEye, u_toSun));
  vec3 sunlit = v_albedo * u_sunLight * sun;
  vec3 dim = v_albedo * (u_earthLight * max(dot(n, u_toEarth), 0.0) + u_ambient);
  // Bright as it is, softly limited so the brightest shows detail.
  vec3 x = scotopic(dim, u_scotopic) * u_lightScale + sunlit * u_sunScale;
  vec3 shown = mix(x, 0.7 + 0.3 * (1.0 - exp(-(x - 0.7) / 0.3)), step(0.7, x));
  outColor = vec4(shown * v_transmittance + toneMap(v_inscatter), 1.0);
}`;

/** A built patch: its buffers, its centre (moon frame, doubles) and when it was last drawn. */
interface Patch {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  centre: Float64Array;
  /** The sun's direction (moon frame) its shadows were worked out for. */
  sun: Float64Array;
  lastUsed: number;
}

/**
 * The moon, in 3D, its real size where it really is (Planet.MoonCentre).
 * Its surface is a cube's faces blown out to a sphere, each face a tree of
 * square patches, split into four as the camera nears (each a 16 by 16
 * grid), down to cells a metre across where you stand; patches are built
 * on the CPU from MoonSurface (the ground the ship and walker stand on),
 * a few each frame, coarser ones standing in meanwhile. Each patch carries
 * a skirt hanging below its edges, hiding the cracks where a finer patch
 * meets a coarser one. Positions are relative to each patch's centre, so
 * floats hold them to millimetres.
 *
 * It's lit by the sun (no air: white), the planet's light on it and a
 * little thrown back off the ground; seen from the planet it's through the
 * planet's air, as the land is.
 */
export default class MoonRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null>;
  private readonly indices: WebGLBuffer;
  private readonly indexCount: number;
  private readonly patches = new Map<string, Patch>();
  private frame = 0;
  private readonly rotation = mat3.create();
  private readonly wanted: { key: string, face: number, level: number, x: number, y: number, priority: number, again?: boolean }[] = [];
  /** The sun's direction in the moon's frame, this frame. */
  private readonly sun = new Float64Array([1, 0, 0]);

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.u = Object.fromEntries(['u_viewProjection', 'u_rotation', 'u_offset', 'u_scale', 'u_logDepthFar', 'u_centreFromCamera', 'u_toSun', 'u_haze',
      'u_exposure', 'u_sunLight', 'u_earthLight', 'u_toEarth', 'u_ambient', 'u_lightScale', 'u_sunScale', 'u_scotopic']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));
    const indices = MoonRenderer.buildIndices();
    this.indexCount = indices.length;
    this.indices = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  /** The grid's triangles, then the skirt's (both ways round: they're seen from either side). */
  private static buildIndices() {
    const list: number[] = [];
    const at = (x: number, y: number) => y * Side + x;
    for (let y = 0; y < Cells; y++)
      for (let x = 0; x < Cells; x++) {
        const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
        list.push(a, b, c, a, c, d);
      }
    // The skirt: one vertex below each edge vertex, in order round the edge.
    const edge = MoonRenderer.edgeOrder();
    const skirt = Side * Side;
    for (let i = 0; i < edge.length; i++) {
      const j = (i + 1) % edge.length;
      const a = edge[i], b = edge[j], c = skirt + j, d = skirt + i;
      list.push(a, b, c, a, c, d, a, c, b, a, d, c);
    }
    return new Uint16Array(list);
  }

  /** The grid's edge vertices, in order round it. */
  private static edgeOrder() {
    const order: number[] = [];
    for (let x = 0; x < Cells; x++) order.push(x);
    for (let y = 0; y < Cells; y++) order.push(y * Side + Cells);
    for (let x = Cells; x > 0; x--) order.push(Cells * Side + x);
    for (let y = Cells; y > 0; y--) order.push(y * Side);
    return order;
  }

  /** The unit direction for a point on a face: (u, v) in -1..1, spread so the cells come out about the same size all over. */
  private static direction(face: number, u: number, v: number, out: Float64Array) {
    const [n, a, b] = Faces[face];
    const tu = Math.tan(u * Math.PI / 4), tv = Math.tan(v * Math.PI / 4);
    const x = n[0] + a[0] * tu + b[0] * tv, y = n[1] + a[1] * tu + b[1] * tv, z = n[2] + a[2] * tu + b[2] * tv;
    const l = Math.hypot(x, y, z);
    out[0] = x / l; out[1] = y / l; out[2] = z / l;
    return out;
  }

  /** Size of a patch at `level`, metres across (about). */
  private static size(level: number) {
    return LunarRadius * Math.PI / 2 / 2 ** level;
  }

  /** Builds a patch's mesh from MoonSurface. */
  private build(face: number, level: number, px: number, py: number): Patch {
    const { gl } = this;
    const count = 2 ** level;
    const step = 2 / count / Cells;
    const u0 = -1 + 2 * px / count, v0 = -1 + 2 * py / count;
    const spacing = MoonRenderer.size(level) / Cells;
    // Heights over a grid one wider each side, for the normals at the edges.
    const wide = Side + 2;
    const points = new Float64Array(wide * wide * 3);
    const dir = new Float64Array(3);
    for (let j = 0; j < wide; j++)
      for (let i = 0; i < wide; i++) {
        MoonRenderer.direction(face, u0 + (i - 1) * step, v0 + (j - 1) * step, dir);
        const r = LunarRadius + MoonHeight(dir[0], dir[1], dir[2], spacing);
        const k = (j * wide + i) * 3;
        points[k] = dir[0] * r; points[k + 1] = dir[1] * r; points[k + 2] = dir[2] * r;
      }
    const mid = ((Side >> 1) + 1) * (wide + 1) * 3;
    const centre = new Float64Array([points[mid], points[mid + 1], points[mid + 2]]);
    // Position, normal and albedo per vertex; then the skirt's.
    const edge = MoonRenderer.edgeOrder();
    const data = new Float32Array((Side * Side + edge.length) * 8);
    const sunlit = this.shadows(points, wide, spacing);
    const normal = vec3.create();
    const across = Position(), along = Position();
    for (let y = 0; y < Side; y++)
      for (let x = 0; x < Side; x++) {
        const k = ((y + 1) * wide + x + 1) * 3;
        const left = k - 3, right = k + 3, down = k - wide * 3, up = k + wide * 3;
        for (let c = 0; c < 3; c++) {
          across[c] = points[right + c] - points[left + c];
          along[c] = points[up + c] - points[down + c];
        }
        vec3.cross(normal, across, along);
        vec3.normalize(normal, normal);
        const o = (y * Side + x) * 8;
        const length = Math.hypot(points[k], points[k + 1], points[k + 2]);
        data[o] = points[k] - centre[0];
        data[o + 1] = points[k + 1] - centre[1];
        data[o + 2] = points[k + 2] - centre[2];
        data[o + 3] = normal[0]; data[o + 4] = normal[1]; data[o + 5] = normal[2];
        data[o + 6] = MoonAlbedo(points[k] / length, points[k + 1] / length, points[k + 2] / length);
        data[o + 7] = sunlit[y * Side + x];
      }
    // The skirt hangs straight down from the edge, far enough to cover any crack.
    const drop = spacing * 1.5 + 2;
    for (let i = 0; i < edge.length; i++) {
      const s = edge[i] * 8, o = (Side * Side + i) * 8;
      const x = data[s] + centre[0], y = data[s + 1] + centre[1], z = data[s + 2] + centre[2];
      const l = Math.hypot(x, y, z), down = (l - drop) / l;
      data[o] = x * down - centre[0];
      data[o + 1] = y * down - centre[1];
      data[o + 2] = z * down - centre[2];
      for (let c = 3; c < 8; c++)
        data[o + c] = data[s + c];
    }
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 24);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 32, 28);
    for (let a = 0; a < 4; a++)
      gl.enableVertexAttribArray(a);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bindVertexArray(null);
    return { vao, buffer, centre, sun: Float64Array.from(this.sun), lastUsed: this.frame };
  }

  /**
   * How far the sun stands above the ground round about at each of a
   * patch's vertices, as a slope (below 0, in its shadow; the shader
   * softens the edge): the sun's height there less the highest the ground
   * rises towards it. Near, from the patch's own grid
   * of points (`wide` a side, `spacing` metres apart), for every vertex;
   * further, out to where even the tallest ground couldn't reach the
   * sun's height, from MoonSurface itself, coarser further off, for a few
   * vertices, in between for the rest. The sun barely moves in the moon's
   * sky (a month a turn), so this holds till it has (see Draw).
   */
  private shadows(points: Float64Array, wide: number, spacing: number) {
    const sun = this.sun;
    const lit = new Float32Array(Side * Side);
    const radius = new Float64Array(wide * wide);
    for (let i = 0; i < radius.length; i++)
      radius[i] = Math.hypot(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    // The grid's axes at its middle (metres a cell), and the way to the sun along it, in cells a metre.
    const c = (Side >> 1) + 1, mid = (c * wide + c) * 3;
    const a = [0, 0, 0], b = [0, 0, 0], up = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      a[k] = (points[mid + 3 + k] - points[mid - 3 + k]) / 2;
      b[k] = (points[mid + wide * 3 + k] - points[mid - wide * 3 + k]) / 2;
      up[k] = points[mid + k] / radius[mid / 3];
    }
    const dot = (p: number[], q: ArrayLike<number>) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const level = dot(up, sun);
    const toSun = [sun[0] - up[0] * level, sun[1] - up[1] * level, sun[2] - up[2] * level];
    const aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), as = dot(a, toSun), bs = dot(b, toSun);
    const det = aa * bb - ab * ab;
    let du = (bb * as - ab * bs) / det, dv = (aa * bs - ab * as) / det;
    const metres = Math.hypot(du * a[0] + dv * b[0], du * a[1] + dv * b[1], du * a[2] + dv * b[2]);
    const flat = metres < 1e-9;
    if (!flat) { du /= metres; dv /= metres; }
    // Half the sun's width, as a slope.
    const penumbra = 0.0047;
    // The highest slope up to the ground towards the sun from each vertex (its horizon), and the sun's.
    const horizon = new Float64Array(Side * Side).fill(-1);
    const sunSlope = new Float64Array(Side * Side);
    const step = 0.5 * spacing;
    for (let y = 0; y < Side; y++)
      for (let x = 0; x < Side; x++) {
        const k = (y + 1) * wide + x + 1, v = y * Side + x;
        const sine = (points[k * 3] * sun[0] + points[k * 3 + 1] * sun[1] + points[k * 3 + 2] * sun[2]) / radius[k];
        sunSlope[v] = sine / Math.sqrt(Math.max(1e-6, 1 - sine * sine));
        if (flat || sunSlope[v] < -0.05)
          continue;
        let best = -1;
        for (let n = 1; ; n++) {
          const gx = x + 1 + du * step * n, gy = y + 1 + dv * step * n;
          if (gx < 0 || gy < 0 || gx > wide - 1 || gy > wide - 1)
            break;
          const ix = Math.min(wide - 2, Math.floor(gx)), iy = Math.min(wide - 2, Math.floor(gy));
          const fx = gx - ix, fy = gy - iy, g = iy * wide + ix;
          const h = (radius[g] * (1 - fx) + radius[g + 1] * fx) * (1 - fy) + (radius[g + wide] * (1 - fx) + radius[g + wide + 1] * fx) * fy;
          const d = step * n;
          best = Math.max(best, (h - radius[k] - d * d / (2 * LunarRadius)) / d);
        }
        horizon[v] = best;
      }
    // Further off, from a few vertices (every Far-th), only while the sun's low enough for the ground to hide it.
    const Far = 8, across = Cells / Far + 1;
    const far = new Float64Array(across * across).fill(-1);
    const p = [0, 0, 0], t = [0, 0, 0], q = [0, 0, 0];
    for (let fy = 0; fy < across; fy++)
      for (let fx = 0; fx < across; fx++) {
        const k = ((fy * Far + 1) * wide + fx * Far + 1) * 3;
        const r0 = radius[k / 3];
        for (let i = 0; i < 3; i++) p[i] = points[k + i] / r0;
        const sine = dot(p, sun);
        // (Sun overhead, or down: nothing to find; the sun's slope at most this, past what the tallest ground could rise to.)
        if (sine > 0.8 || sine < -0.05)
          continue;
        const slope = sine / Math.sqrt(1 - sine * sine);
        const reach = Math.min(150_000, 16_000 / Math.max(0.01, slope + penumbra));
        const tl = Math.sqrt(1 - sine * sine);
        for (let i = 0; i < 3; i++) t[i] = (sun[i] - p[i] * sine) / tl;
        let best = -1;
        for (let d = spacing * 2; d < reach; d *= 1.5) {
          const angle = d / LunarRadius;
          for (let i = 0; i < 3; i++) q[i] = p[i] + t[i] * angle;
          const l = Math.hypot(q[0], q[1], q[2]);
          const cos = 1 / l, sin = angle / l;
          const h = LunarRadius + MoonHeight(q[0] / l, q[1] / l, q[2] / l, Math.max(spacing, 0.03 * d));
          best = Math.max(best, (h * cos - r0) / (h * sin));
        }
        far[fy * across + fx] = best;
      }
    for (let y = 0; y < Side; y++)
      for (let x = 0; x < Side; x++) {
        const gx = Math.min(across - 2, Math.floor(x / Far)), gy = Math.min(across - 2, Math.floor(y / Far));
        const fx = x / Far - gx, fy = y / Far - gy, g = gy * across + gx;
        const further = (far[g] * (1 - fx) + far[g + 1] * fx) * (1 - fy) + (far[g + across] * (1 - fx) + far[g + across + 1] * fx) * fy;
        const v = y * Side + x;
        const h = Math.max(horizon[v], further);
        // (Kept within a little either side: only near the edge does the size matter.)
        lit[v] = Math.max(-0.2, Math.min(0.2, sunSlope[v] - h));
      }
    return lit;
  }

  private get(face: number, level: number, x: number, y: number) {
    return this.patches.get(`${face}/${level}/${x}/${y}`);
  }

  /**
   * Draws the moon for a camera at `eye` (world, doubles). Call with the
   * opaque scene, before the sky.
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, onMoon: boolean) {
    const { gl, u } = this;
    this.frame++;
    // The camera in the moon's frame.
    const inverse = quat.conjugate(quat.create(), MoonRotation as unknown as quat);
    const local = Position(eye[0] - MoonCentre[0], eye[1] - MoonCentre[1], eye[2] - MoonCentre[2]);
    vec3.transformQuat(local, local, inverse);
    const distance = Math.hypot(local[0], local[1], local[2]);
    // The sun, in the moon's frame (its shadows are worked out for it).
    const sun = vec3.transformQuat(vec3.create(), dayNight.ToSun, inverse);
    vec3.normalize(sun, sun);
    this.sun.set(sun);
    const eyeDirection = Position(local[0] / distance, local[1] / distance, local[2] / distance);
    // What the horizon hides: past it, even the highest ground is out of sight.
    const low = LunarRadius + Lowest, high = LunarRadius + Highest;
    const horizon = Math.acos(Math.min(1, low / distance)) + Math.acos(low / high);

    // The patches to draw: split where the camera is near, as far as they've been built.
    const draw: Patch[] = [];
    this.wanted.length = 0;
    const dir = new Float64Array(3);
    const near0 = (patch: Patch) => Math.hypot(local[0] - patch.centre[0], local[1] - patch.centre[1], local[2] - patch.centre[2]);
    const visit = (face: number, level: number, x: number, y: number): void => {
      const patch = this.get(face, level, x, y)!;
      patch.lastUsed = this.frame;
      const size = MoonRenderer.size(level);
      const count = 2 ** level;
      MoonRenderer.direction(face, -1 + 2 * (x + 0.5) / count, -1 + 2 * (y + 0.5) / count, dir);
      const angle = Math.acos(Math.max(-1, Math.min(1, dir[0] * eyeDirection[0] + dir[1] * eyeDirection[1] + dir[2] * eyeDirection[2])));
      if (angle - size * 0.8 / LunarRadius > horizon)
        return;
      // Shadows worked out for where the sun was a while ago (it's moved by half its width): again.
      if (patch.sun[0] * sun[0] + patch.sun[1] * sun[1] + patch.sun[2] * sun[2] < 0.99999)
        this.wanted.push({ key: `${face}/${level}/${x}/${y}`, face, level, x, y, priority: near0(patch) / size, again: true });
      const near = near0(patch);
      if (level < MaxLevel && near < size * SplitDistance) {
        let ready = true;
        for (let k = 0; k < 4; k++) {
          const cx = x * 2 + (k & 1), cy = y * 2 + (k >> 1);
          if (!this.get(face, level + 1, cx, cy)) {
            ready = false;
            this.wanted.push({ key: `${face}/${level + 1}/${cx}/${cy}`, face, level: level + 1, x: cx, y: cy, priority: near / size });
          }
        }
        if (ready) {
          for (let k = 0; k < 4; k++)
            visit(face, level + 1, x * 2 + (k & 1), y * 2 + (k >> 1));
          return;
        }
      }
      draw.push(patch);
    };
    for (let face = 0; face < 6; face++) {
      if (!this.get(face, 0, 0, 0))
        this.patches.set(`${face}/0/0/0`, this.build(face, 0, 0, 0));
      visit(face, 0, 0, 0);
    }
    // Build what's wanted, coarsest and nearest first, for a few milliseconds.
    this.wanted.sort((a, b) => a.level - b.level || a.priority - b.priority);
    const start = performance.now();
    for (const want of this.wanted) {
      if (performance.now() - start > BuildBudget)
        break;
      const old = this.patches.get(want.key);
      if (old && !want.again)
        continue;
      if (old)
        this.free(old);
      this.patches.set(want.key, this.build(want.face, want.level, want.x, want.y));
    }
    this.evict();

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    mat3.fromQuat(this.rotation, MoonRotation as unknown as quat);
    gl.uniformMatrix3fv(u.u_rotation, false, this.rotation);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_haze, dayNight.Haze);
    gl.uniform1f(u.u_exposure, dayNight.Exposure);
    gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
    // Sunlight, unfiltered; the planet's light on it, by how much of its face is lit as seen from the moon.
    const toEarth = vec3.normalize(vec3.create(), [Centre[0] - MoonCentre[0], Centre[1] - MoonCentre[1], Centre[2] - MoonCentre[2]]);
    const earthLit = (1 - vec3.dot(toEarth, dayNight.ToSun)) / 2;
    const shine = 1e-4 * earthLit;
    gl.uniform3f(u.u_sunLight, 1.15, 1.15, 1.15);
    gl.uniform3f(u.u_earthLight, shine, shine * 1.1, shine * 1.3);
    gl.uniform3fv(u.u_toEarth, toEarth);
    // Light thrown back off the sunlit ground round about: only worth
    // counting where you are (DayNight's, on the moon), as is the dark it leaves at night.
    const bounce = onMoon ? dayNight.SkyAmount * 0.75 : 0;
    gl.uniform3f(u.u_ambient, bounce, bounce, bounce);
    // From afar, the moon is a small bright thing in a dark sky: the eye
    // takes it in on its own, not opened up as wide as for the dark land.
    const lightScale = onMoon ? dayNight.LightScale : Math.min(dayNight.LightScale, 10);
    gl.uniform1f(u.u_lightScale, lightScale);
    // Standing in the dark after sunset, the eye opens up thousands of
    // times for the ground round about; sunlit ground in sight (far crater
    // walls, peaks) is taken in on its own, as from afar, a little brighter
    // than by day, so it shows its shape and shading instead of flat white.
    gl.uniform1f(u.u_sunScale, onMoon ? Math.min(lightScale, SunlitScale) : lightScale);
    // From the planet it's drawn twice its size, as the sun is (it reads
    // better on a small screen), back to its own size on the way there.
    const scale = 1 + smoothstep(FarFrom, FarTo, distance);
    gl.uniform1f(u.u_scale, scale);
    const offset = Position();
    for (const patch of draw) {
      vec3.transformQuat(offset, patch.centre as unknown as vec3, MoonRotation as unknown as quat);
      gl.uniform3f(u.u_offset, MoonCentre[0] + offset[0] * scale - eye[0], MoonCentre[1] + offset[1] * scale - eye[1], MoonCentre[2] + offset[2] * scale - eye[2]);
      gl.bindVertexArray(patch.vao);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  }

  private free(patch: Patch) {
    this.gl.deleteVertexArray(patch.vao);
    this.gl.deleteBuffer(patch.buffer);
  }

  /** Frees patches not drawn for a while, once there are many. */
  private evict() {
    if (this.patches.size <= KeepPatches)
      return;
    for (const [key, patch] of this.patches) {
      if (this.frame - patch.lastUsed > KeepFrames) {
        this.free(patch);
        this.patches.delete(key);
      }
    }
  }
}
