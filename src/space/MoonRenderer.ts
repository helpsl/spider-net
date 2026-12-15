import { mat3, quat, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import GetUniformLocation from "../utils/GetUniformLocation";
import { AirUniforms, AtmosphereGLSL, OpticsOf, BodyAirGLSL } from "./Atmosphere";
import { Display, DisplayGLSL } from "./Display";
import type DayNight from "./DayNight";
import { FullEarth } from "./DayNight";
import { BodyAt, BodyCentre, BodyCentres, BodyRotations, Centre, CrushDepth, HasGround, Position, SunCentre, ToBodyFrame } from "./Planet";
import { LogDepthGLSL } from "./TerrainRenderer";
import { DistanceTo, DrawScale, DrawnAsMesh, MeshPixels, OnScreenRadius } from "./BodySizes";
import { DrawnAlbedo, SurfaceAlbedo, SurfaceBounds } from "./MoonSurface";
import { Bodies, EarthIndex, Ground, GroundColour, MoonIndex } from "./Bodies";
import { BuildPatch, Cells, EdgeOrder, FaceDirection, FinestLevel, PatchSize, Side, VertexFloats, type BuiltPatch } from "./MoonPatches";
import { CreateGroundDetailTexture, GroundDetailGLSL } from "./GroundDetail";
import MoonPatchWorkerUrl from "./MoonPatchWorker.ts?worker";

/** Patches split into four as the camera comes within this many of their sizes. */
const SplitDistance = 2.2;
/** At most this many patches being built on the worker at once, all bodies together (asked for nearest first, so the nearest come soonest). */
const InFlight = 8;
/** Patches no longer drawn are kept this many frames, then freed, once there are more than KeepPatches (all bodies together). */
const KeepFrames = 120, KeepPatches = 700;
/** The planet, seen from far off as a point: its albedo and colour (all its sea, cloud and land together). */
const EarthPoint = { albedo: 0.3, colour: [0.75, 0.85, 1.1] as const };
/** The light the planet throws on its moon from all its face lit, seen from the moon (as a fraction of sunlight): FullEarth, for its size seen from there. */
const EarthFromMoon = (6_371_000 / 384_400_000) ** 2;

const luminance = (c: ReadonlyVec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const vertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_position;   // relative to the patch's centre, in the body's frame
layout(location = 1) in vec3 a_normal;
layout(location = 2) in float a_albedo;
layout(location = 3) in float a_sunlit;  // how far the sun stands above the ground round about, as a slope (below it: shadow)
layout(location = 4) in vec2 a_uv;       // metres across its cube face from the patch's corner (GroundDetail)
uniform mat4 u_viewProjection;
uniform mat3 u_rotation;    // world from the body's frame
uniform vec3 u_offset;      // the patch's centre, relative to the camera (world)
uniform float u_scale;      // drawn this much bigger than it is (the moon, from afar: see Draw)
uniform vec2 u_uvOrigin;    // the patch's corner's texture coordinates (wrapped: GroundDetail.TileWrap)
out vec3 v_fromCamera;
out vec2 v_uv;
out vec3 v_normal;
out float v_albedo;
out float v_sunlit;
out vec3 v_inscatter;
out vec3 v_transmittance;
out vec3 v_sunThrough;
${LogDepthGLSL}
${AtmosphereGLSL}
${BodyAirGLSL('B')}
void main() {
  v_fromCamera = u_offset + u_rotation * a_position * u_scale;
  v_normal = u_rotation * a_normal;
  v_albedo = a_albedo;
  v_sunlit = a_sunlit;
  v_uv = u_uvOrigin + a_uv;
  // Seen from the planet, through its air (nothing, from out in space);
  // and through the body's own, if it has any (beyond the planet's: the
  // camera's only ever in one of them).
  float distance = length(v_fromCamera);
  vec3 dir = v_fromCamera / distance;
  vec3 throughPlanet, throughBody;
  vec3 planetAir = scattering(dir, distance, 4, throughPlanet);
  vec3 bodyAir = scatteringB(dir, distance, 4, throughBody);
  v_inscatter = planetAir + throughPlanet * bodyAir;
  v_transmittance = throughPlanet * throughBody;
  // The sunlight reaching the ground here through the body's air: dimmer, redder, the lower the sun.
  vec3 fromCentre = v_fromCamera - u_centreFromCameraB;
  float r = length(fromCentre);
  v_sunThrough = AtmosphereRadiusB > 0.0 ? sunTransmittanceB(max(r, GroundRadiusB), fromCentre / r) : vec3(1.0);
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
in vec3 v_sunThrough;
in vec2 v_uv;
uniform vec3 u_toSun;
uniform vec3 u_sunLight;     // the sunlight on the body (white: no air drawn there)
uniform vec3 u_earthLight;   // the light of the planet it goes round, on it (earthshine, on the moon)
uniform vec3 u_toEarth;      // from the body towards that planet
uniform vec3 u_ambient;      // the sky's light and the ground's round about (DayNight.Ambient)
uniform vec3 u_tint;         // its colour (Bodies.ts), the albedo's hue
uniform float u_dust;        // how much its ground scatters light back as dust does (0: a giant's clouds, Lambert)
uniform float u_exposure;    // DayNight.Exposure
uniform float u_pixelAngle;  // radians a pixel
uniform float u_detailStrength;  // how rough its fine detail is (GroundDetail; 0: none, a giant's clouds)
out vec4 outColor;
${DisplayGLSL}
${GroundDetailGLSL}
void main() {
  // The ground's fine detail, finer than the mesh: its bumps, their shadows, its shades.
  Detail detail = groundDetail(normalize(v_normal), v_fromCamera, v_uv, length(v_fromCamera), u_pixelAngle, u_toSun, u_detailStrength);
  vec3 n = detail.normal;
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
  float sun = mix(mu0, dust, u_dust) * clamp(0.5 + v_sunlit / shadowEdge, 0.0, 1.0) * detail.lit;
  // Brighter looking straight down the sunlight (the opposition surge).
  sun *= 1.0 + 0.5 * u_dust * smoothstep(0.97, 1.0, dot(toEye, u_toSun));
  // (The lights are irradiances over pi, exposed: times the ground's albedo, what it sends back.)
  vec3 ground = v_albedo * detail.shade * u_tint;
  vec3 lit = ground * (u_sunLight * v_sunThrough * sun + u_earthLight * max(dot(n, u_toEarth), 0.0) + u_ambient);
  outColor = vec4(display(lit * v_transmittance + v_inscatter * u_exposure), 1.0);
}`;

// The bodies too small to draw, as points of light, at the far plane (behind everything drawn).
const pointVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_direction;   // towards the body from the camera (unit)
layout(location = 1) in vec3 a_colour;      // as shown
uniform mat4 u_viewProjection;
uniform float u_size;
out vec3 v_colour;
void main() {
  v_colour = a_colour;
  vec4 clip = u_viewProjection * vec4(a_direction, 0.0);
  gl_Position = clip.xyww;
  gl_PointSize = u_size;
}`;

const pointFragmentShader = `#version 300 es
precision highp float;
in vec3 v_colour;   // its light, exposed
out vec4 outColor;
${DisplayGLSL}
void main() {
  // Round, soft-edged.
  float r = length(gl_PointCoord - 0.5) * 2.0;
  outColor = vec4(display(v_colour * (1.0 - smoothstep(0.5, 1.0, r))), 1.0);
}`;

// A giant's rings: a flat annulus in its equator, lit by the sun, in the giant's shadow behind it.
const ringVertexShader = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_corner;   // -1..1, the square the rings sit in
uniform mat4 u_viewProjection;
uniform vec3 u_centre;      // the giant's centre, relative to the camera
uniform vec3 u_across, u_along;   // its equator's axes, times the rings' outer radius
out vec3 v_fromCamera;
out vec2 v_plane;
out float v_distance;
void main() {
  v_plane = a_corner;
  v_fromCamera = u_centre + u_across * a_corner.x + u_along * a_corner.y;
  vec4 clip = u_viewProjection * vec4(v_fromCamera, 1.0);
  // The square's far bigger than anything else drawn, its corners often
  // behind the camera: its log depth can't be had at them and spread across
  // it (it isn't linear), so each pixel works out its own (below). Clipped
  // only where it passes behind the camera.
  v_distance = clip.w;
  gl_Position = vec4(clip.xy, 0.0, clip.w);
}`;

const ringFragmentShader = `#version 300 es
precision highp float;
in vec3 v_fromCamera;
in vec2 v_plane;
in float v_distance;
uniform float u_logDepthFar;
uniform vec3 u_centre;
uniform float u_outer;       // the rings' outer radius, metres
uniform float u_inner;       // their inner radius, as a fraction of the outer
uniform float u_planet;      // the giant's radius, as a fraction of the outer
uniform vec3 u_toSun;
uniform vec3 u_light;        // sunlight on them, as shown, times their colour
uniform float u_opacity;
out vec4 outColor;
${DisplayGLSL}
void main() {
  float r = length(v_plane);
  if (r > 1.0 || r < u_inner || v_distance <= 0.0)
    discard;
  // Log depth (as LogDepthGLSL's), here: the rings are only a few pixels of
  // the screen, mostly, so the depth test's done after shading only for them.
  gl_FragDepth = log2(1.0 + v_distance) / log2(1.0 + u_logDepthFar);
  // How dense they are across: faint inside (the C ring), dense (B), the
  // Cassini gap, then the A ring a little thinner (common.glsl's radii, as
  // fractions of the A ring's outer edge).
  float t = r * 2.3582;
  float density = 0.15 * smoothstep(1.2872, 1.30, t)
    + 0.85 * smoothstep(1.5862, 1.60, t) * (1.0 - smoothstep(2.015, 2.0272, t))
    + 0.6 * smoothstep(2.1064, 2.12, t);
  density *= 0.85 + 0.15 * sin(t * 180.0) * sin(t * 47.0);
  // In the giant's shadow: the sun's ray from here passes within its radius.
  vec3 p = v_fromCamera - u_centre;
  float along = dot(p, u_toSun);
  float miss = length(p - u_toSun * along);
  float lit = along > 0.0 ? 1.0 : smoothstep(u_planet * u_outer * 0.98, u_planet * u_outer * 1.02, miss);
  float a = density * u_opacity;
  outColor = vec4(display(u_light * (0.15 + 0.85 * lit)) * a, a);
}`;

/** A patch asked of the worker (MoonPatchWorker), and its reply. */
export interface PatchRequest { body: number, key: string, face: number, level: number, x: number, y: number, sun: [number, number, number] }
export interface PatchReply { body: number, key: string, sun: [number, number, number], patch: BuiltPatch }

/** A built patch: its buffers, its centre (body's frame, doubles) and when it was last drawn. */
interface Patch {
  vao: WebGLVertexArrayObject;
  buffer: WebGLBuffer;
  centre: Float64Array;
  /** The sun's direction (body's frame) its shadows were worked out for. */
  sun: Float64Array;
  /** Where its texture coordinates start (BuiltPatch). */
  uvOrigin: [number, number];
  lastUsed: number;
}

/** A body's patches, and what's wanted and being built of them. */
interface BodyState {
  readonly patches: Map<string, Patch>;
  readonly building: Set<string>;
  readonly lowest: number;
  readonly highest: number;
  readonly finest: number;
}

/**
 * The bodies other than the planet (Bodies.ts: its moon, the other planets
 * and theirs), in 3D, their real sizes where they really are
 * (Planet.BodyCentres). Each one's surface is a cube's faces blown out to a
 * sphere, each face a tree of square patches, split into four as the
 * camera nears (each a 16 by 16 grid), down to cells a metre across where
 * you stand; patches are built from MoonSurface (the ground the ship and
 * walker stand on) on a worker (MoonPatches), coarser ones standing in
 * meanwhile. Each patch carries a skirt hanging below its edges, hiding
 * the cracks where a finer patch meets a coarser one. Positions are
 * relative to each patch's centre, so floats hold them to millimetres.
 *
 * They're lit by the sun (no air drawn: white, as bright as it is that far
 * out), the light of the planet they go round and a little thrown back off
 * the ground; seen from the planet, through its air, as the land is. Ones
 * too small to see as more than a point (and the planet itself, from far
 * enough off) are drawn as points of light (DrawPoints); Saturn's rings
 * are drawn after (DrawRings).
 */
export default class MoonRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null>;
  private readonly indices: WebGLBuffer;
  private readonly indexCount: number;
  private readonly bodies: (BodyState | null)[];
  private frame = 0;
  private readonly rotation = mat3.create();
  /** Builds patches off the main thread (MoonPatches), for every body. */
  private readonly worker = new Worker(MoonPatchWorkerUrl);
  /** Patches back from the worker, to upload. */
  private readonly arrived: PatchReply[] = [];
  /** Which bodies were drawn in 3D this frame (the rest as points). */
  private readonly drawn: boolean[] = Bodies.map(() => false);
  private readonly pointProgram: WebGLProgram;
  private readonly pointU: Record<string, WebGLUniformLocation | null>;
  private readonly pointVao: WebGLVertexArrayObject;
  private readonly pointBuffer: WebGLBuffer;
  private readonly pointData = new Float32Array(Bodies.length * 6);
  private readonly ringProgram: WebGLProgram;
  private readonly ringU: Record<string, WebGLUniformLocation | null>;
  private readonly ringVao: WebGLVertexArrayObject;
  /** Each body's own air, in the shader beside the planet's (BodyAirGLSL's 'B'). */
  private readonly air: AirUniforms;
  /** The ground's fine detail (GroundDetail), and the volcanic ground's. */
  private readonly detail: WebGLTexture;
  private readonly volcanicDetail: WebGLTexture;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.u = Object.fromEntries(['u_viewProjection', 'u_rotation', 'u_offset', 'u_scale', 'u_logDepthFar', 'u_centreFromCamera', 'u_toSun', 'u_haze',
      'u_exposure', 'u_sunLight', 'u_earthLight', 'u_toEarth', 'u_ambient', 'u_tint', 'u_dust', 'u_scotopic',
      'u_uvOrigin', 'u_pixelAngle', 'u_detailStrength', 'u_detail']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));
    const indices = MoonRenderer.buildIndices();
    this.indexCount = indices.length;
    this.indices = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.bodies = Bodies.map((_, i) => {
      if (i === EarthIndex)
        return null;
      const { lowest, highest } = SurfaceBounds(i);
      return { patches: new Map(), building: new Set(), lowest, highest, finest: FinestLevel(i) };
    });
    this.air = new AirUniforms(gl, this.program, 'B');
    this.detail = CreateGroundDetailTexture(gl);
    this.volcanicDetail = CreateGroundDetailTexture(gl, true);
    this.worker.onmessage = (event: MessageEvent<PatchReply>) => this.arrived.push(event.data);
    this.worker.onerror = (event) => console.warn('Bodies: building patches:', event.message);

    this.pointProgram = CreateShaderProgram(gl, pointVertexShader, pointFragmentShader);
    this.pointU = Object.fromEntries(['u_viewProjection', 'u_size', 'u_scotopic'].map((name) => [name, GetUniformLocation(gl, this.pointProgram, name)]));
    this.pointVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.pointVao);
    this.pointBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.pointData.byteLength, gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);

    this.ringProgram = CreateShaderProgram(gl, ringVertexShader, ringFragmentShader);
    this.ringU = Object.fromEntries(['u_viewProjection', 'u_centre', 'u_across', 'u_along', 'u_logDepthFar', 'u_outer', 'u_inner', 'u_planet', 'u_toSun', 'u_light', 'u_opacity', 'u_scotopic']
      .map((name) => [name, GetUniformLocation(gl, this.ringProgram, name)]));
    this.ringVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.ringVao);
    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.enableVertexAttribArray(0);
    gl.bindVertexArray(null);
  }

  /** A patch's vertices onto the GPU. */
  private upload({ data, centre, uvOrigin }: BuiltPatch, sun: ArrayLike<number>): Patch {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = VertexFloats * 4;
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 24);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 28);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, stride, 32);
    for (let a = 0; a < 5; a++)
      gl.enableVertexAttribArray(a);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices);
    gl.bindVertexArray(null);
    return { vao, buffer, centre, sun: Float64Array.from(sun), uvOrigin, lastUsed: this.frame };
  }

  /** The patches back from the worker, in place of what stood in for them (or their older selves). */
  private takeArrived() {
    for (const reply of this.arrived) {
      const body = this.bodies[reply.body]!;
      body.building.delete(reply.key);
      const old = body.patches.get(reply.key);
      if (old)
        this.free(old);
      body.patches.set(reply.key, this.upload(reply.patch, reply.sun));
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

  /**
   * Draws the bodies big enough on screen (`pixelAngle` radians a pixel)
   * for a camera at `eye` (world, doubles). Call with the opaque scene,
   * before the sky.
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, pixelAngle: number) {
    const { gl, u } = this;
    this.frame++;
    this.takeArrived();
    const near = BodyAt(eye);
    const wanted: Want[] = [];
    const toDraw: { body: number, patches: Patch[], distance: number }[] = [];
    for (let i = 1; i < Bodies.length; i++) {
      this.drawn[i] = false;
      const distance = DistanceTo(i, eye);
      if (!DrawnAsMesh(i, distance, pixelAngle))
        continue;
      const patches = this.choose(i, eye, wanted, i === MoonIndex);
      if (patches) {
        toDraw.push({ body: i, patches, distance });
        this.drawn[i] = true;
      }
    }
    // Ask the worker for what's wanted, a few at a time: missing patches
    // first, nearest (for their size) first, so the ground underfoot comes
    // before the far side; then shadows to work out again. (On a body that
    // turns quickly to the sun, as Io and Phobos do, those come round every
    // minute or so for everything in sight: first, they'd hold up the rest.)
    wanted.sort((a, b) => Number(!!a.again) - Number(!!b.again) || a.priority - b.priority || a.level - b.level);
    let inFlight = this.bodies.reduce((n, b) => n + (b?.building.size ?? 0), 0);
    for (const want of wanted) {
      if (inFlight >= InFlight)
        break;
      const body = this.bodies[want.body]!;
      if (body.building.has(want.key) || (body.patches.has(want.key) && !want.again))
        continue;
      body.building.add(want.key);
      inFlight++;
      const request: PatchRequest = { body: want.body, key: want.key, face: want.face, level: want.level, x: want.x, y: want.y, sun: want.sun };
      this.worker.postMessage(request);
    }
    this.evict();
    if (toDraw.length === 0)
      return;

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform1f(u.u_haze, dayNight.Haze);
    gl.uniform1f(u.u_exposure, dayNight.Exposure);
    gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
    gl.uniform1f(u.u_pixelAngle, pixelAngle);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.detail);
    gl.uniform1i(u.u_detail, 0);
    const offset = Position();
    // Irradiance to the radiance a white ground sends back, exposed.
    const sentBack = dayNight.Exposure / Math.PI;
    for (const { body, patches, distance } of toDraw) {
      const centre = BodyCentres[body], rotation = BodyRotations[body];
      mat3.fromQuat(this.rotation, rotation as unknown as quat);
      gl.uniformMatrix3fv(u.u_rotation, false, this.rotation);
      const light = lightOn(body);
      gl.uniform3fv(u.u_toSun, light.toSun);
      gl.uniform3f(u.u_sunLight, light.sunlight * sentBack, light.sunlight * sentBack, light.sunlight * sentBack);
      gl.uniform3f(u.u_earthLight, light.planetLight[0] * sentBack, light.planetLight[1] * sentBack, light.planetLight[2] * sentBack);
      gl.uniform3fv(u.u_toEarth, light.toPlanet);
      // Its colour, as a hue on its albedo (softened for ground: the explorer's are vivid, for show).
      const groundColour = GroundColour(body), hue = groundColour.map((c) => c / luminance(groundColour));
      const strength = body === MoonIndex ? 0 : HasGround(body) ? 0.85 : 1;
      gl.uniform3f(u.u_tint, 1 + (hue[0] - 1) * strength, 1 + (hue[1] - 1) * strength, 1 + (hue[2] - 1) * strength);
      // Dust scatters light back (the moon's 0.6); ice less so; a giant's clouds, not at all.
      const ground = Bodies[body].ground;
      gl.uniform1f(u.u_dust, ground === Ground.Giant ? 0 : ground === Ground.Icy ? 0.3 : 0.6);
      // Its fine detail: none on a giant's clouds, gentler on ice, rougher on lava.
      gl.uniform1f(u.u_detailStrength, ground === Ground.Giant ? 0 : ground === Ground.Icy ? 0.5 : ground === Ground.Volcanic ? 1.2 : 1);
      gl.bindTexture(gl.TEXTURE_2D, ground === Ground.Volcanic ? this.volcanicDetail : this.detail);
      // The sky's light and what the ground round about throws back
      // (DayNight.Ambient: Mars's shadows butterscotch): only worth counting
      // where you are (DayNight's, on the body), as is the dark it leaves at night.
      const on = body === near;
      const ambient = on ? dayNight.Ambient : [0, 0, 0];
      gl.uniform3f(u.u_ambient, ambient[0] * sentBack, ambient[1] * sentBack, ambient[2] * sentBack);
      const scale = DrawScale(body, distance);
      gl.uniform1f(u.u_scale, scale);
      // Its air (none drawn when it's drawn bigger than it is, from afar: too far to matter).
      this.air.Set(scale === 1 ? OpticsOf(body) : null, Bodies[body].radius,
        [centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]], light.sunlight);
      for (const patch of patches) {
        vec3.transformQuat(offset, patch.centre as unknown as vec3, rotation as unknown as quat);
        gl.uniform3f(u.u_offset, centre[0] + offset[0] * scale - eye[0], centre[1] + offset[1] * scale - eye[1], centre[2] + offset[2] * scale - eye[2]);
        gl.uniform2f(u.u_uvOrigin, patch.uvOrigin[0], patch.uvOrigin[1]);
        gl.bindVertexArray(patch.vao);
        gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }

  /**
   * A body's patches to draw for a camera at `eye`: split where the camera
   * is near, as far as they've been built, adding what's wanted built to
   * `wanted`; null till its coarsest are all here. The moon's coarsest are
   * built straight away (`now`): it's always in sight.
   */
  private choose(body: number, eye: ReadonlyVec3, wanted: Want[], now: boolean): Patch[] | null {
    const state = this.bodies[body]!;
    const radius = Bodies[body].radius;
    // The camera and the sun, in the body's frame (its shadows are worked out for the sun).
    const inverse = quat.conjugate(quat.create(), BodyRotations[body] as unknown as quat);
    const c = BodyCentres[body];
    const local = vec3.transformQuat(Position(), Position(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]), inverse);
    const distance = Math.hypot(local[0], local[1], local[2]);
    const sun = vec3.transformQuat(Position(), lightOn(body).toSun, inverse);
    vec3.normalize(sun, sun);
    const sunArray: [number, number, number] = [sun[0], sun[1], sun[2]];
    const key = (face: number, level: number, x: number, y: number) => `${face}/${level}/${x}/${y}`;
    let ready = true;
    for (let face = 0; face < 6; face++) {
      if (state.patches.has(key(face, 0, 0, 0)))
        continue;
      if (now)
        state.patches.set(key(face, 0, 0, 0), this.upload(BuildPatch(body, face, 0, 0, 0, sun), sun));
      else {
        ready = false;
        wanted.push({ body, key: key(face, 0, 0, 0), face, level: 0, x: 0, y: 0, priority: 0, sun: sunArray });
      }
    }
    if (!ready)
      return null;
    const eyeDirection = Position(local[0] / distance, local[1] / distance, local[2] / distance);
    // What the horizon hides: past it, even the highest ground is out of sight.
    const low = radius + state.lowest, high = radius + state.highest;
    const horizon = Math.acos(Math.min(1, low / distance)) + Math.acos(low / high);

    const draw: Patch[] = [];
    const dir = new Float64Array(3);
    const near0 = (patch: Patch) => Math.hypot(local[0] - patch.centre[0], local[1] - patch.centre[1], local[2] - patch.centre[2]);
    const visit = (face: number, level: number, x: number, y: number): void => {
      const patch = state.patches.get(key(face, level, x, y))!;
      patch.lastUsed = this.frame;
      const size = PatchSize(body, level);
      const count = 2 ** level;
      FaceDirection(face, -1 + 2 * (x + 0.5) / count, -1 + 2 * (y + 0.5) / count, dir);
      const angle = Math.acos(Math.max(-1, Math.min(1, dir[0] * eyeDirection[0] + dir[1] * eyeDirection[1] + dir[2] * eyeDirection[2])));
      if (angle - size * 0.8 / radius > horizon)
        return;
      // Shadows worked out for where the sun was a while ago (it's moved by half its width): again.
      if (patch.sun[0] * sun[0] + patch.sun[1] * sun[1] + patch.sun[2] * sun[2] < 0.99999)
        wanted.push({ body, key: key(face, level, x, y), face, level, x, y, priority: near0(patch) / size, again: true, sun: sunArray });
      const near = near0(patch);
      if (level < state.finest && near < size * SplitDistance) {
        let split = true;
        for (let k = 0; k < 4; k++) {
          const cx = x * 2 + (k & 1), cy = y * 2 + (k >> 1);
          if (!state.patches.has(key(face, level + 1, cx, cy))) {
            split = false;
            wanted.push({ body, key: key(face, level + 1, cx, cy), face, level: level + 1, x: cx, y: cy, priority: near / size, sun: sunArray });
          }
        }
        if (split) {
          for (let k = 0; k < 4; k++)
            visit(face, level + 1, x * 2 + (k & 1), y * 2 + (k >> 1));
          return;
        }
      }
      draw.push(patch);
    };
    for (let face = 0; face < 6; face++)
      visit(face, 0, 0, 0);
    return draw;
  }

  /**
   * The bodies in the sky as AutoExposure's bright things (5 numbers each:
   * the way to it, its size in steradians, its luminance), all but the one
   * the camera's by.
   */
  Bright(eye: ReadonlyVec3, out: number[]) {
    const near = BodyAt(eye), nearCentre = BodyCentre(near), nearRadius = Bodies[near].radius;
    // The camera from that body's centre, and how far.
    const fromNear = [eye[0] - nearCentre[0], eye[1] - nearCentre[1], eye[2] - nearCentre[2]];
    const height = Math.hypot(fromNear[0], fromNear[1], fromNear[2]);
    for (let i = 0; i < Bodies.length; i++) {
      if (i === near)
        continue;
      const c = BodyCentre(i);
      const to = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
      const distance = Math.hypot(to[0], to[1], to[2]);
      // (Not one behind the body the camera's by.)
      const along = (to[0] * fromNear[0] + to[1] * fromNear[1] + to[2] * fromNear[2]) / distance;
      if (along < 0 && height * height - along * along < nearRadius * nearRadius)
        continue;
      const light = lightOn(i);
      const lit = (1 - (to[0] * light.toSun[0] + to[1] * light.toSun[1] + to[2] * light.toSun[2]) / distance) / 2;
      const albedo = i === EarthIndex ? EarthPoint.albedo : DrawnAlbedo(Bodies[i].colour);
      const size = Math.PI * OnScreenRadius(i, distance) ** 2;
      out.push(to[0] / distance, to[1] / distance, to[2] / distance, Math.min(size, 2 * Math.PI), albedo * light.sunlight * lit / Math.PI);
    }
    return out;
  }

  /**
   * The bodies too small on screen to draw in 3D (the planet too, from far
   * enough off) as points of light: as bright as they'd look (their size,
   * albedo, how much of their face is lit, the sunlight that far out),
   * through the same exposure as all else. Call after the sky, with the depth test on:
   * they're at the far plane, behind everything drawn.
   */
  DrawPoints(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, pixelAngle: number) {
    const { gl } = this;
    let count = 0;
    // The point each is drawn as, pixels across, and its area (soft-edged: about three quarters of it lit).
    const size = Math.max(2, 2.5 * gl.drawingBufferHeight / 900), area = Math.PI * (0.375 * size) ** 2;
    for (let i = 0; i < Bodies.length; i++) {
      if (this.drawn[i] || (i === EarthIndex && BodyAt(eye) === EarthIndex))
        continue;
      const c = BodyCentre(i);
      const to = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
      const distance = Math.hypot(to[0], to[1], to[2]);
      const pixels = OnScreenRadius(i, distance) / pixelAngle;
      if (i === EarthIndex && pixels >= MeshPixels)
        continue;
      const light = lightOn(i);
      // How much of its face we see is lit (its phase).
      const lit = (1 - (to[0] * light.toSun[0] + to[1] * light.toSun[1] + to[2] * light.toSun[2]) / distance) / 2;
      const colour = i === EarthIndex ? EarthPoint.colour : Bodies[i].colour.map((v) => v / luminance(Bodies[i].colour));
      const albedo = i === EarthIndex ? EarthPoint.albedo : DrawnAlbedo(Bodies[i].colour);
      // Its disc's radiance (what it sends back of the sunlight on its lit part), exposed, spread over the point it's drawn as.
      const brightness = albedo * light.sunlight * lit / Math.PI * dayNight.Exposure * (Math.PI * pixels * pixels / area);
      // (By day the exposure leaves all but the brightest too faint to see, as it does the stars.)
      if (brightness < 0.004)
        continue;
      for (let k = 0; k < 3; k++) {
        this.pointData[count * 6 + k] = to[k] / distance;
        this.pointData[count * 6 + 3 + k] = colour[k] * brightness;
      }
      count++;
    }
    if (count === 0)
      return;
    gl.useProgram(this.pointProgram);
    gl.uniformMatrix4fv(this.pointU.u_viewProjection, false, viewProjection);
    gl.uniform1f(this.pointU.u_size, size);
    gl.uniform1f(this.pointU.u_scotopic, dayNight.Scotopic);
    gl.bindVertexArray(this.pointVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pointData, 0, count * 6);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    // (Added to the sky behind as light adds, under display()'s curve: neither past white.)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.bindVertexArray(null);
  }

  /**
   * The colour of a giant's cloud haze all round `eye`, if it's down in
   * them (else null), as shown: lit as the cloud tops above it are (as Draw
   * shades them, so there's no step going in), darkening the deeper it
   * goes, nearly black by CrushDepth.
   */
  CloudHaze(eye: ReadonlyVec3, dayNight: DayNight): [number, number, number] | null {
    const body = BodyAt(eye);
    if (HasGround(body))
      return null;
    const c = BodyCentre(body);
    const up = Position(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]);
    const distance = vec3.length(up);
    const depth = Bodies[body].radius - distance;
    if (depth <= 0)
      return null;
    vec3.scale(up, up, 1 / distance);
    const light = lightOn(body);
    // (The clouds' albedo straight above: their bands, as drawn; its hue, the giant's colour.)
    const local = ToBodyFrame(body, eye);
    const colour = Bodies[body].colour, albedo = SurfaceAlbedo(body, local[0] / distance, local[1] / distance, local[2] / distance) / luminance(colour);
    const sentBack = dayNight.Exposure / Math.PI;
    const light_ = (light.sunlight * Math.max(0, vec3.dot(up, light.toSun)) + luminance(dayNight.Ambient) + Math.max(0, vec3.dot(up, light.toPlanet)) * luminance(light.planetLight)) * sentBack;
    const deep = Math.exp(-3 * depth / CrushDepth);
    return Display([0, 1, 2].map((k) => colour[k] * albedo * light_ * deep), dayNight.Scotopic);
  }

  /** The rings of the giants drawn in 3D this frame (Saturn's), blended over what's behind. Call after the opaque scene. */
  DrawRings(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number) {
    const { gl, ringU: u } = this;
    for (let i = 1; i < Bodies.length; i++) {
      const rings = Bodies[i].rings;
      if (!rings || !this.drawn[i])
        continue;
      const radius = Bodies[i].radius, outer = rings.outer * radius;
      const c = BodyCentres[i], rotation = BodyRotations[i] as unknown as quat;
      const across = vec3.transformQuat(vec3.create(), [outer, 0, 0], rotation);
      const along = vec3.transformQuat(vec3.create(), [0, 0, outer], rotation);
      const light = lightOn(i);
      // (The rings' ice sends back about six tenths of the sunlight; their colour, as picked for the screen, as an albedo.)
      const shown = light.sunlight * dayNight.Exposure / Math.PI * 0.6;
      gl.useProgram(this.ringProgram);
      gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
      gl.uniform1f(u.u_logDepthFar, logDepthFar);
      gl.uniform3f(u.u_centre, c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]);
      gl.uniform3fv(u.u_across, across);
      gl.uniform3fv(u.u_along, along);
      gl.uniform1f(u.u_outer, outer);
      gl.uniform1f(u.u_inner, rings.inner / rings.outer);
      gl.uniform1f(u.u_planet, 1 / rings.outer);
      gl.uniform3fv(u.u_toSun, light.toSun);
      gl.uniform3f(u.u_light, rings.colour[0] ** 2.2 * shown, rings.colour[1] ** 2.2 * shown, rings.colour[2] ** 2.2 * shown);
      gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
      gl.uniform1f(u.u_opacity, rings.opacity);
      gl.bindVertexArray(this.ringVao);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.bindVertexArray(null);
    }
  }

  private free(patch: Patch) {
    this.gl.deleteVertexArray(patch.vao);
    this.gl.deleteBuffer(patch.buffer);
  }

  /** Frees patches not drawn for a while, once there are many (all bodies together). */
  private evict() {
    const total = this.bodies.reduce((n, b) => n + (b?.patches.size ?? 0), 0);
    if (total <= KeepPatches)
      return;
    for (const body of this.bodies) {
      if (!body)
        continue;
      for (const [key, patch] of body.patches) {
        // (A body's coarsest stay while it's kept at all: everything else stands on them.)
        if (this.frame - patch.lastUsed > KeepFrames && !key.includes('/0/0/0')) {
          this.free(patch);
          body.patches.delete(key);
        }
      }
    }
  }
}

/** A patch wanted built. */
interface Want { body: number, key: string, face: number, level: number, x: number, y: number, priority: number, again?: boolean, sun: [number, number, number] }

/**
 * The light on a body: the sun's direction from it (world, unit) and its
 * light against at the planet; and the light of the planet it goes round
 * on it (as a fraction of the planet's sunlight, coloured, as bright as all
 * its face we see lit, how big it looks and its albedo make it), and that
 * planet's direction.
 */
function lightOn(body: number) {
  const c = BodyCentre(body);
  const toSun = Position(SunCentre[0] - c[0], SunCentre[1] - c[1], SunCentre[2] - c[2]);
  const sunDistance = vec3.length(toSun);
  vec3.scale(toSun, toSun, 1 / sunDistance);
  const earthSun = Math.hypot(SunCentre[0] - Centre[0], SunCentre[1] - Centre[1], SunCentre[2] - Centre[2]);
  const sunlight = body === EarthIndex ? 1 : (earthSun / sunDistance) ** 2;
  const planetLight = vec3.create(), toPlanet = vec3.fromValues(0, 1, 0);
  const parent = Bodies[body].parent;
  if (parent >= 0) {
    const pc = BodyCentre(parent);
    vec3.set(toPlanet, pc[0] - c[0], pc[1] - c[1], pc[2] - c[2]);
    const distance = vec3.length(toPlanet);
    vec3.scale(toPlanet, toPlanet, 1 / distance);
    const lit = (1 - vec3.dot(toPlanet, toSun)) / 2;
    const size = (Bodies[parent].radius / distance) ** 2 / EarthFromMoon;
    if (parent === EarthIndex) {
      const shine = FullEarth * lit * size * sunlight;
      vec3.set(planetLight, shine, shine * 1.1, shine * 1.3);
    } else {
      const colour = Bodies[parent].colour, albedo = luminance(colour);
      const shine = FullEarth * lit * size * albedo / EarthPoint.albedo * sunlight;
      vec3.scale(planetLight, colour, shine / albedo);
    }
  }
  return { toSun, sunlight, planetLight, toPlanet };
}
