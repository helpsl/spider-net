import { mat3, quat, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import GetUniformLocation from "../utils/GetUniformLocation";
import { AtmosphereGLSL, ToneMapGLSL } from "./Atmosphere";
import type DayNight from "./DayNight";
import { NightGLSL } from "./DayNight";
import { Centre, MoonCentre, MoonRotation, Position } from "./Planet";
import { LogDepthGLSL } from "./TerrainRenderer";
import { LunarRadius } from "./MoonSurface";
import { BuildPatch, Cells, EdgeOrder, FaceDirection, PatchSize, Side, type BuiltPatch } from "./MoonPatches";
import MoonPatchWorkerUrl from "./MoonPatchWorker.ts?worker";

/** Patches split into four as the camera comes within this many of their sizes. */
const SplitDistance = 2.2;
/** The finest patches: about 20 m across, their cells a little over a metre. */
const MaxLevel = 17;
/** The lowest and highest the surface goes (for what the horizon hides), metres from LunarRadius. */
const Lowest = -9000, Highest = 7000;
/** At most this many patches being built on the worker at once (asked for nearest first, so the nearest come soonest). */
const InFlight = 8;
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

/** A patch asked of the worker (MoonPatchWorker), and its reply. */
export interface PatchRequest { key: string, face: number, level: number, x: number, y: number, sun: [number, number, number] }
export interface PatchReply { key: string, sun: [number, number, number], patch: BuiltPatch }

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
 * from MoonSurface (the ground the ship and walker stand on) on a worker
 * (MoonPatches), coarser ones standing in meanwhile. Each patch carries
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
  /** Builds patches off the main thread (MoonPatches). */
  private readonly worker = new Worker(MoonPatchWorkerUrl);
  /** Patches asked of the worker, not back yet. */
  private readonly building = new Set<string>();
  /** Patches back from the worker, to upload. */
  private readonly arrived: PatchReply[] = [];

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
    this.worker.onmessage = (event: MessageEvent<PatchReply>) => this.arrived.push(event.data);
    this.worker.onerror = (event) => console.warn('Moon: building patches:', event.message);
  }

  /** A patch's vertices onto the GPU. */
  private upload({ data, centre }: BuiltPatch, sun: ArrayLike<number>): Patch {
    const { gl } = this;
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
    return { vao, buffer, centre, sun: Float64Array.from(sun), lastUsed: this.frame };
  }

  /** The patches back from the worker, in place of what stood in for them (or their older selves). */
  private takeArrived() {
    for (const reply of this.arrived) {
      this.building.delete(reply.key);
      const old = this.patches.get(reply.key);
      if (old)
        this.free(old);
      this.patches.set(reply.key, this.upload(reply.patch, reply.sun));
    }
    this.arrived.length = 0;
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
    const edge = EdgeOrder();
    const skirt = Side * Side;
    for (let i = 0; i < edge.length; i++) {
      const j = (i + 1) % edge.length;
      const a = edge[i], b = edge[j], c = skirt + j, d = skirt + i;
      list.push(a, b, c, a, c, d, a, c, b, a, d, c);
    }
    return new Uint16Array(list);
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
    this.takeArrived();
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
      const size = PatchSize(level);
      const count = 2 ** level;
      FaceDirection(face, -1 + 2 * (x + 0.5) / count, -1 + 2 * (y + 0.5) / count, dir);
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
      // (The coarsest, once, here: everything else stands on them.)
      if (!this.get(face, 0, 0, 0))
        this.patches.set(`${face}/0/0/0`, this.upload(BuildPatch(face, 0, 0, 0, this.sun), this.sun));
      visit(face, 0, 0, 0);
    }
    // Ask the worker for what's wanted, coarsest and nearest first, a few at a time.
    this.wanted.sort((a, b) => a.level - b.level || a.priority - b.priority);
    for (const want of this.wanted) {
      if (this.building.size >= InFlight)
        break;
      if (this.building.has(want.key) || (this.patches.has(want.key) && !want.again))
        continue;
      this.building.add(want.key);
      const request: PatchRequest = { key: want.key, face: want.face, level: want.level, x: want.x, y: want.y, sun: [sun[0], sun[1], sun[2]] };
      this.worker.postMessage(request);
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
