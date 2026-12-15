import { vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";

/**
 * The player's ship's effect on the ground and the grass round it, worked
 * out per pixel with no shadow map or extra pass (cheap on phones):
 * - Its shadow: the sun's ray from the point tested against an ellipsoid
 *   round the hull (closest approach, in the ellipsoid's own units), soft
 *   edged, the edge widening with the distance as the sun's disc makes it.
 * - Its engines' light: a point light just behind the base, brighter with
 *   the throttle, falling off with the distance squared. It's only there
 *   near the ground (and the shaders skip it when it's off).
 * Set once a frame (Update), then on each program that has the GLSL (Set).
 */
/** How far the ship's shadow reaches (metres from it, along the sun): it fades out over the last half; higher than this, none. */
const ShadowReach = 300;

export const LocalLightsGLSL = `
uniform vec3 u_shipShadowCentre;   // the ellipsoid's centre, relative to the camera
uniform mat3 u_shipShadowAxes;     // world to the ellipsoid's own units (its radius 1)
uniform float u_shipShadowOn;      // 0: no shadow (no ship, or too far off)
uniform vec3 u_engineAt;           // the engines' light, relative to the camera
uniform vec3 u_engineLight;        // its colour and strength (0: off), over the distance squared, as the shader's other lights (exposed, over pi)

// How much of the sun reaches p (relative to the camera) past the ship (0..1).
float shipShadow(vec3 p, vec3 toSun) {
  // (Only near the ship: further than ShadowReach its shadow's faded out. Most of the ground's further, and skips the rest.)
  vec3 fromShip = p - u_shipShadowCentre;
  if (u_shipShadowOn <= 0.0 || dot(fromShip, fromShip) > ${ShadowReach * ShadowReach}.0)
    return 1.0;
  vec3 o = u_shipShadowAxes * fromShip;
  vec3 d = u_shipShadowAxes * toSun;
  float t = max(-dot(o, d) / dot(d, d), 0.0);
  float closest = length(o + d * t);
  // (t is in metres: d's length is about one over the hull's size.)
  float soft = 0.12 + 0.006 * t;
  return mix(1.0, smoothstep(1.0 - soft, 1.0 + soft, closest), u_shipShadowOn * (1.0 - smoothstep(${ShadowReach / 2}.0, ${ShadowReach}.0, t)));
}

// The engines' light on a surface at p (relative to the camera) facing n.
vec3 engineLight(vec3 p, vec3 n) {
  vec3 v = u_engineAt - p;
  float d2 = dot(v, v);
  return u_engineLight * (max(dot(n, v), 0.0) * inversesqrt(d2 + 1e-4) / (d2 + 1.0));
}
// ... on a thin, rough surface lit from either side (grass blades): half as much each way.
vec3 engineLightBothSides(vec3 p, vec3 n) {
  vec3 v = u_engineAt - p;
  float d2 = dot(v, v);
  return u_engineLight * ((0.5 + 0.5 * abs(dot(n, v)) * inversesqrt(d2 + 1e-4)) * 0.6 / (d2 + 1.0));
}
`;

export const LocalLightsUniforms = ['u_shipShadowCentre', 'u_shipShadowAxes', 'u_shipShadowOn', 'u_engineAt', 'u_engineLight'] as const;

/** The ellipsoid round the hull (ShipModel's frame): its centre and half sizes, fins included. */
const HullCentre: ReadonlyVec3 = [0, 0.15, -0.8];
const HullHalf: ReadonlyVec3 = [2.0, 0.95, 4.75];
/** The engines' light, in the ship's frame: a little behind the base. */
const EngineAt: ReadonlyVec3 = [0, -0.1, 4.6];
/**
 * The engines' light at full throttle, and its colour: what it lights a
 * surface facing it with a metre off, in sunlights (Display's units); less
 * by the distance squared. (ShipRenderer's plume light on the hull is the
 * same.)
 */
export const EngineStrength = 1;
const EngineColour: ReadonlyVec3 = [1, 0.62, 0.32];
/** Higher than this (metres above the ground) the engines' light on it is too faint to bother with. */
const EngineReach = 60;

export default class LocalLights {
  private readonly centre = vec3.create();
  private readonly axes = new Float32Array(9);
  private shadowOn = 0;
  private readonly engineAt = vec3.create();
  private readonly engine = vec3.create();
  private onGround = 0;

  /**
   * This frame's: the ship drawn at `world` (relative to the camera:
   * ShipModel's frame), `throttle` (0..1), `height` above the ground; null
   * for no ship.
   */
  Update(world: ReadonlyMat4 | null, throttle: number, height: number) {
    this.shadowOn = world && height < ShadowReach ? 1 : 0;
    vec3.zero(this.engine);
    if (!world)
      return;
    vec3.transformMat4(this.centre, HullCentre, world);
    // The ship's axes in the world (its matrix's columns, unit length), each over its half size: rows of the matrix.
    for (let axis = 0; axis < 3; axis++) {
      const x = world[axis * 4], y = world[axis * 4 + 1], z = world[axis * 4 + 2];
      const scale = 1 / (Math.hypot(x, y, z) * HullHalf[axis]);
      // (GLSL's mat3 is column-major: row `axis`, column k at k * 3 + axis.)
      this.axes[axis] = x * scale;
      this.axes[3 + axis] = y * scale;
      this.axes[6 + axis] = z * scale;
    }
    const near = 1 - Math.min(1, Math.max(0, height / EngineReach));
    const strength = EngineStrength * Math.max(0, Math.min(1, throttle)) * near * near;
    // (Straight under them, a surface a metre or more off.)
    this.onGround = strength * 0.65 / (Math.max(0, height) ** 2 + 1);
    if (strength > 0) {
      vec3.transformMat4(this.engineAt, EngineAt, world);
      vec3.scale(this.engine, EngineColour, strength);
    }
  }

  /** The engines' light on the ground under them now (irradiance, in sunlights): what AutoExposure counts of it. */
  get OnGround() {
    return this.onGround;
  }

  /**
   * Sets the uniforms (LocalLightsUniforms) on the program in use. `scale`:
   * irradiance to what a white surface sends back, exposed
   * (DayNight.Exposure over pi), as the programs' other lights are.
   */
  Set(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>, scale: number) {
    gl.uniform3fv(u.u_shipShadowCentre, this.centre);
    gl.uniformMatrix3fv(u.u_shipShadowAxes, false, this.axes);
    gl.uniform1f(u.u_shipShadowOn, this.shadowOn);
    gl.uniform3fv(u.u_engineAt, this.engineAt);
    gl.uniform3f(u.u_engineLight, this.engine[0] * scale, this.engine[1] * scale, this.engine[2] * scale);
  }
}
