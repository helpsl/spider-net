import CreateShaderProgram from "../../utils/CreateShaderProgram";
import { UniformsOf } from "../CutOut";
import { WindDepth, WindGust, WindMean, WindRowPoints, WindSwing, WindSwingHz, WindTexels, type TreeWind } from "./Wind";

/**
 * The trees' poses in the wind, on the GPU (see Wind.ts): each frame, for
 * each tree posed, a texel a sway point of its kind's rig: its rotation and
 * its move, so that what the point carries, at x in the tree's frame, is at
 * rotation × x + move. Worked out by a draw over the tree's slot of two
 * textures (no geometry: a pixel a point), before anything is placed; the
 * shaders that place rings and leaves read them (WindReadGLSL).
 *
 * Needs float render targets (EXT_color_buffer_float): without them trees
 * stand still.
 */

/** Slots a row of the textures, and the most rows of points a slot holds (a kind with more sway points stands still). */
const SlotsAcross = 16, SlotRows = 256;
/** Rows of points a slot holds for a tree posed without its twigs (its trunk's and limbs' sway points: TreeWind.Limbs; a kind with more stands still). */
export const LimbSlotRows = 32;
/** The most sway points a kind is posed with. */
export const WindPointsMost = SlotRows * WindRowPoints;

/** For a program that draws nothing in the wind. */
export const WindStillGLSL = `void windPose(int carrier, inout vec3 p, inout vec3 a, inout vec3 b) {}`;

/** windPose for a program that draws a tree posed: its slot from u_pose (the corner's texel; z: 1 where it is posed). */
export const WindReadGLSL = `
uniform highp sampler2D u_poseTurn;
uniform highp sampler2D u_poseMove;
uniform ivec3 u_pose;
vec3 windTurned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void windPose(int carrier, inout vec3 p, inout vec3 a, inout vec3 b) {
  if (u_pose.z == 0 || carrier < 0)
    return;
  ivec2 at = u_pose.xy + ivec2(carrier % ${WindRowPoints}, carrier / ${WindRowPoints});
  vec4 q = texelFetch(u_poseTurn, at, 0);
  p = windTurned(q, p) + texelFetch(u_poseMove, at, 0).xyz;
  a = windTurned(q, a);
  b = windTurned(q, b);
}`;
/** The uniforms WindReadGLSL reads. */
/**
 * windPose for a program that draws many trees a draw (an instance a tree):
 * each tree's slot from its instance (a_pose: the corner's texel; x below
 * 0: it stands still), in the textures of the trees posed without their
 * twigs.
 */
export const WindInstancedGLSL = `
layout (location = 8) in vec2 a_pose;
uniform highp sampler2D u_limbTurn;
uniform highp sampler2D u_limbMove;
void windPose(int carrier, inout vec3 p, inout vec3 a, inout vec3 b) {
  if (a_pose.x < 0.0 || carrier < 0)
    return;
  ivec2 at = ivec2(a_pose) + ivec2(carrier % ${WindRowPoints}, carrier / ${WindRowPoints});
  vec4 q = texelFetch(u_limbTurn, at, 0);
  p = p + 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p) + texelFetch(u_limbMove, at, 0).xyz;
  a = a + 2.0 * cross(q.xyz, cross(q.xyz, a) + q.w * a);
  b = b + 2.0 * cross(q.xyz, cross(q.xyz, b) + q.w * b);
}`;
export const WindInstancedUniformNames = ['u_limbTurn', 'u_limbMove'] as const;
export const WindUniformNames = ['u_poseTurn', 'u_poseMove', 'u_pose'] as const;

const poseVertexShader = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

// A sway point's pose: its own bend (its cubics at its tube's factor, mixed
// for the wind's direction), then carried by each point that bears its
// tube in turn (Wind.ts's PoseAt is this, for tests).
const poseFragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D u_rig;
uniform ivec3 u_slot;    // the slot's corner; z: the kind's sway points
uniform vec2 u_wind;     // where the wind blows to, in the tree's frame (x, z: a unit)
uniform vec4 u_blow;     // the wind's pressure over the fit's reach; its steady push now; the time (s); the tree's own phase
uniform vec2 u_twigs;    // the kind's trunk's and limbs' sway points (the first so many), and how much of their own bend the rest (its twigs') have
layout (location = 0) out vec4 o_turn;
layout (location = 1) out vec4 o_move;
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 mixed(vec4 x1, vec4 x2, vec4 x3, vec4 z1, vec4 z2, vec4 z3, float s) {
  // (The odd terms by the wind's direction, the even by its squares.)
  return s * (u_wind.x * x1.xyz + u_wind.y * z1.xyz + s * (u_wind.x * u_wind.x * x2.xyz + u_wind.y * u_wind.y * z2.xyz + s * (u_wind.x * x3.xyz + u_wind.y * z3.xyz)));
}
void own(int k, out vec4 q, out vec3 at, out vec3 rest, out int by) {
  ivec2 c = ivec2((k % ${WindRowPoints}) * ${WindTexels}, k / ${WindRowPoints});
  vec4 t[${WindTexels}];
  for (int i = 0; i < ${WindTexels}; i++)
    t[i] = texelFetch(u_rig, c + ivec2(i, 0), 0);
  // The tube's factor: the pressure times a steady push that gusts, and its swing at its own frequency (a stiff tube's less).
  float f = t[4].w, stiff = f / ${WindSwingHz.toFixed(4)};
  float s = u_blow.x * (u_blow.y + ${WindSwing.toFixed(4)} / (1.0 + stiff * stiff) * sin(6.28318530718 * f * u_blow.z + t[5].w + u_blow.w));
  if (float(k) >= u_twigs.x)
    s *= u_twigs.y;
  vec3 v = mixed(t[0], t[1], t[2], t[3], t[4], t[5], s);
  float a = length(v);
  q = a < 1e-6 ? vec4(0.5 * v, 1.0) : vec4(v * (sin(0.5 * a) / a), cos(0.5 * a));
  rest = vec3(t[0].w, t[1].w, t[2].w);
  at = rest + mixed(t[6], t[7], t[8], t[9], t[10], t[11], s);
  by = int(t[3].w) - 1;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy) - u_slot.xy;
  int k = px.y * ${WindRowPoints} + px.x;
  o_turn = vec4(0.0, 0.0, 0.0, 1.0);
  o_move = vec4(0.0);
  if (k >= u_slot.z)
    return;
  vec4 q; vec3 at, rest; int by;
  own(k, q, at, rest, by);
  vec3 mine = rest;
  for (int depth = 0; depth < ${WindDepth} && by >= 0; depth++) {
    // (Carried by the point its tube is borne at: turned about it, and moved with it.)
    vec4 bq; vec3 bat, brest; int next;
    own(by, bq, bat, brest, next);
    by = next;
    at = turned(bq, at - brest) + bat;
    q = vec4(bq.w * q.xyz + q.w * bq.xyz + cross(bq.xyz, q.xyz), bq.w * q.w - dot(bq.xyz, q.xyz));
  }
  o_turn = q;
  o_move = vec4(at - turned(q, mine), 0.0);
}`;

/** A kind's rig on the GPU. */
export interface WindRigTexture { texture: WebGLTexture, count: number, limbs: number, reach: number, referenceSpeed: number }

export class WindPoses {
  /** Whether trees can be posed here (float render targets). */
  readonly Available: boolean;
  private readonly program: WebGLProgram | null = null;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private turn: WebGLTexture | null = null;
  private move: WebGLTexture | null = null;
  private framebuffer: WebGLFramebuffer | null = null;
  /** Rows of slots the textures hold. */
  private slotRows = 0;
  /** Slots given out this frame. */
  private used = 0;

  /** `rows`: the rows of points a slot holds; `most`: the most trees posed a frame. */
  constructor(private readonly gl: WebGL2RenderingContext, private readonly rows = SlotRows, readonly Most = SlotsAcross * 2) {
    this.Available = !!gl.getExtension('EXT_color_buffer_float');
    if (!this.Available)
      return;
    this.program = CreateShaderProgram(gl, poseVertexShader, poseFragmentShader);
    this.u = UniformsOf(gl, this.program, ['u_rig', 'u_slot', 'u_wind', 'u_blow', 'u_twigs']);
  }

  /** A kind's rig as a texture (null: not posed here, or too many sway points). */
  Upload(wind: TreeWind): WindRigTexture | null {
    if (!this.Available || !wind.Count || wind.Count > WindPointsMost)
      return null;
    const { gl } = this, texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WindRowPoints * WindTexels, wind.Data.length / (WindRowPoints * WindTexels * 4), 0, gl.RGBA, gl.FLOAT, wind.Data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { texture, count: wind.Count, limbs: wind.Limbs, reach: wind.Reach, referenceSpeed: wind.ReferenceSpeed };
  }


  /** A frame's poses start, for so many trees: no slot is taken. */
  Begin(trees: number) {
    this.used = 0;
    if (this.program && trees > 0)
      this.reserve(Math.ceil(Math.min(trees, this.Most) / SlotsAcross));
  }

  /**
   * Poses a tree: its kind's rig, the wind (m/s, and where it blows to in
   * the tree's frame: x, z, a unit), the time (s) and the tree's own phase.
   * `twigs`: how much of their own bend its twigs have (their limbs carry
   * them all the same): 0 as the tree is about to be drawn without them
   * swaying, so nothing jumps then.
   * Its slot's corner, for u_pose (null: none left, the tree stands still).
   * Leaves the framebuffer and viewport for the caller to set again (End).
   */
  Pose(rig: WindRigTexture, speed: number, windX: number, windZ: number, time: number, phase: number, points = rig.count, twigs = 1): [number, number] | null {
    const { gl } = this;
    if (!this.program)
      return null;
    const slot = this.used;
    if (slot >= this.slotRows * SlotsAcross)
      return null;
    this.used++;
    const [x, y] = this.Corner(slot), rows = Math.ceil(points / WindRowPoints);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(x, y, WindRowPoints, rows);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.useProgram(this.program);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rig.texture);
    gl.uniform1i(this.u.u_rig, 0);
    gl.uniform3i(this.u.u_slot, x, y, points);
    gl.uniform2f(this.u.u_wind, windX, windZ);
    gl.uniform2f(this.u.u_twigs, rig.limbs, twigs);
    // One gust over the wood, at two slow rates (as Verdant's page's).
    const tau = 2 * Math.PI, gust = Math.sin(tau * 0.11 * time + phase) + 0.5 * Math.sin(tau * 0.27 * time + 1.3 + phase);
    gl.uniform4f(this.u.u_blow, (speed / rig.referenceSpeed) ** 2 / rig.reach, WindMean * (1 + WindGust * gust), time % 4096, phase);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return [x, y];
  }

  /** The corner of the frame's `slot`th tree's slot (the order they're posed in). */
  Corner(slot: number): [number, number] {
    return [(slot % SlotsAcross) * WindRowPoints, Math.floor(slot / SlotsAcross) * this.rows];
  }

  /** The poses' textures on the units given, for the programs that read them. */
  Bind(turnUnit: number, moveUnit: number) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + turnUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.turn);
    gl.activeTexture(gl.TEXTURE0 + moveUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.move);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Whether any tree has been posed (the textures are there). */
  get Any() {
    return this.used > 0 && !!this.turn;
  }

  private reserve(slotRows: number) {
    if (slotRows <= this.slotRows)
      return;
    const { gl } = this;
    gl.deleteTexture(this.turn);
    gl.deleteTexture(this.move);
    const texture = () => {
      const made = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, SlotsAcross * WindRowPoints, slotRows * this.rows);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return made;
    };
    this.turn = texture();
    this.move = texture();
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.framebuffer ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.turn, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.move, 0);
    this.slotRows = slotRows;
  }
}
