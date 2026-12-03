import type { ReadonlyVec3 } from "gl-matrix";
import { Centre, Radius } from "./Planet";
import { TerrainNoiseGLSL } from "./TerrainNoise";

/**
 * The chart in GLSL: a plane tangent to the planet at the anchor, where
 * the terrain (and things laid out on it, like grass cards) are placed;
 * land heights on it. Set its uniforms with SetChartUniforms.
 */
export const ChartGLSL = `
uniform mat3 u_chart;            // columns: the chart's two axes, and up at the anchor
uniform vec3 u_anchorFromCamera; // the anchor's surface point, relative to the camera
uniform vec3 u_anchorBase;       // the anchor's surface point from the planet's centre: whole metres...
uniform vec3 u_anchorFraction;   // ... and the rest
uniform float u_radius;
${TerrainNoiseGLSL}

// The sphere's surface point under chart point w, relative to the anchor's
// surface point (in the chart's axes), and the up direction there. Worked
// out with small numbers only: q - 1 is computed without subtracting.
void surfaceFromChart(vec2 w, out vec3 offset, out vec3 up) {
  float r2 = dot(w, w) / (u_radius * u_radius);
  float root = sqrt(1.0 + r2);
  float q = 1.0 / root;
  float qMinusOne = -r2 / (root * (1.0 + root));
  offset = u_chart * vec3(w * q, u_radius * qMinusOne);
  up = u_chart * vec3(w / u_radius * q, q);
}

// Land height and the surface point (relative to the anchor) at chart point w.
float landAt(vec2 w, float detail, out vec3 offset, out vec3 up) {
  surfaceFromChart(w, offset, up);
  return terrainHeight(u_anchorBase, u_anchorFraction + offset, detail);
}

// The same, given the land's broad parts (terrainBroad) from a point close by.
float landAtWith(TerrainBroad broad, vec2 w, float detail, out vec3 offset, out vec3 up) {
  surfaceFromChart(w, offset, up);
  return terrainHeightWith(broad, u_anchorBase, u_anchorFraction + offset, detail);
}`;

/** ChartGLSL's uniforms. */
export const ChartUniformNames = ['u_chart', 'u_anchorFromCamera', 'u_anchorBase', 'u_anchorFraction', 'u_radius'] as const;

/** Sets ChartGLSL's uniforms (in the current program) for a camera at `eye` (world position, doubles). */
export function SetChartUniforms(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation>, eye: ReadonlyVec3,
  chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }) {
  const a = chart.Anchor;
  // The anchor's surface point: from the centre (split into whole metres
  // and the rest, for exact noise) and from the camera (doubles, then small).
  const anchorFromCentre = [a[0] * Radius, a[1] * Radius, a[2] * Radius];
  const base = anchorFromCentre.map(Math.round);
  gl.uniformMatrix3fv(u.u_chart, false, [...chart.AxisX, ...chart.AxisZ, ...a]);
  gl.uniform3f(u.u_anchorFromCamera, Centre[0] + anchorFromCentre[0] - eye[0], Centre[1] + anchorFromCentre[1] - eye[1], Centre[2] + anchorFromCentre[2] - eye[2]);
  gl.uniform3f(u.u_anchorBase, base[0], base[1], base[2]);
  gl.uniform3f(u.u_anchorFraction, anchorFromCentre[0] - base[0], anchorFromCentre[1] - base[1], anchorFromCentre[2] - base[2]);
  gl.uniform1f(u.u_radius, Radius);
}
