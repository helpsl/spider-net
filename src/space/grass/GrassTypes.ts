/** Grass tussocks, as GrassRenderer keeps them. */

/** One tussock's mesh: interleaved vertices (FloatsPerVertex each) and triangles. */
export interface GrassTussock {
  Vertices: Float32Array;
  Indices: Uint16Array;
}

/**
 * Position 3, normal 3, spring colour 3, wind 3 (sway, flutter, phase),
 * ambient occlusion 1, summer colour 3, autumn colour 3: each blade's
 * colours through the year (Verdant's keyed colours), blended by the season
 * in the shaders (SeasonColourGLSL).
 */
export const FloatsPerVertex = 19;

/**
 * A tussock's vertex attributes from `vertices` (bound as the array
 * buffer's source): position 0, normal 1, spring colour 2, wind 3, ambient
 * occlusion 4, summer colour 9, autumn colour 10. (5 to 8 are each
 * instance's.)
 */
export function BindTussockVertices(gl: WebGL2RenderingContext, vertices: WebGLBuffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  const stride = FloatsPerVertex * 4;
  [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9], [4, 1, 12], [9, 3, 13], [10, 3, 16]].forEach(([location, size, offset]) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
  });
}

/**
 * A blade's colour in the season (as verdant/Season's ColourAt): spring to
 * summer by the first two keys, summer to autumn by the last two. Uses
 * u_season (DayNight.Season) and u_seasonKeys (the plant's seasonKeys).
 */
export const SeasonColourGLSL = `
uniform float u_season;
uniform vec4 u_seasonKeys;
float seasonRamp(float a, float b) {
  return b <= a ? step(a, u_season) : clamp((u_season - a) / (b - a), 0.0, 1.0);
}
vec3 seasonColour(vec3 spring, vec3 summer, vec3 autumn) {
  return u_season < u_seasonKeys.z
    ? mix(spring, summer, seasonRamp(u_seasonKeys.x, u_seasonKeys.y))
    : mix(summer, autumn, seasonRamp(u_seasonKeys.z, u_seasonKeys.w));
}
`;
