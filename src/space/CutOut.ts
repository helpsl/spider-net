/**
 * Cut-out foliage (pictures of leaves and blades on cards), drawn so the
 * GPU's early depth test keeps working. A shader that can discard pixels,
 * or alpha to coverage, turns that test off for its draws (on phones'
 * tiled GPUs, their hidden-surface removal too), so every layer of a wood
 * or meadow would be fully shaded. Instead, as is usual on mobile, a depth
 * prepass: the cut-outs drawn first with a cheap shader that only tests
 * the picture's alpha and writes depth; then again, fully shaded, with no
 * discard, only where the depth is exactly theirs (depth func EQUAL: their
 * vertex shaders declare gl_Position invariant, so both passes agree). Each
 * pixel is shaded once. The edges are hard (no partial coverage); with
 * `smooth` (Settings.SmoothFoliage, on a multisampled canvas), one pass
 * with alpha to coverage instead: soft edges, slower. Without the prepass
 * (Settings.FoliagePrepass off, for cut-outs that have a 'smooth' shader):
 * one pass that discards, its geometry drawn once, every layer shaded.
 */
export type CutOutPass = 'smooth' | 'depth' | 'colour';

/**
 * Draws cut-outs with `draw(pass)` (it binds the pass's program: see
 * CutOutPass; `smooth` tells it whether 'smooth' is with alpha to coverage)
 * in the frame's colour mask (RGB, not alpha). Leaves the depth
 * test as it found it (LESS, writing), colour writes on.
 */
export function DrawCutOut(gl: WebGL2RenderingContext, smooth: boolean, draw: (pass: CutOutPass) => void, prepass = true, coverage = false) {
  if (smooth) {
    gl.colorMask(true, true, true, false);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    draw('smooth');
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  } else if (!prepass) {
    // (The 'smooth' shader with its coverage off: it discards by a dither across the edge.)
    gl.colorMask(true, true, true, false);
    draw('smooth');
  } else {
    gl.colorMask(false, false, false, false);
    // (With `coverage`, on a multisampled canvas: the prepass takes as many of a pixel's samples as its alpha says, so
    // thin things too small for a pixel cover their share of it and what's behind shows in the rest; the colour pass
    // still shades only what the prepass kept.)
    if (coverage)
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    draw('depth');
    if (coverage)
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, false);
    gl.depthMask(false);
    gl.depthFunc(gl.EQUAL);
    draw('colour');
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }
  gl.colorMask(true, true, true, true);
}

/**
 * GLSL: `coverOf(a, at, dither)`, how much of a pixel a cut-out takes in its
 * depth prepass when `a` is the share of the pixel its picture covers, not
 * only whether it does (CutOut's `coverage`): as many of the pixel's samples
 * (alpha to coverage) as that share, on average. More in one pixel and fewer
 * in the next, by a number of its own for the pixel (as far either way as
 * leaves the average `a`), so that two cut-outs over each other cover more
 * between them than either, as separate leaves or blades do; with `dither`
 * (no samples to share out, the canvas not multisampled), the number
 * decides the whole pixel. The numbers are laid out on the cut-out at `at`
 * (its own place on it: metres, say), a pixel's worth each at the size it's
 * seen (between the two powers of two either side of it), so they stay on
 * it as the camera moves, and don't crawl over it like a screen.
 */
export const CoverGLSL = `
// A number from 0 to 1 for a place (as even as any, and with nothing of its neighbours' in it).
float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float coverOf(float a, vec2 at, bool dither) {
  float across = max(length(dFdx(at)), length(dFdy(at)));
  float fine = log2(1.0 / max(across, 1e-6)), part = fract(fine);
  vec2 numbers = vec2(grain(floor(exp2(floor(fine)) * at)), grain(floor(exp2(ceil(fine)) * at)));
  float x = mix(numbers.x, numbers.y, part);
  // (Between two even numbers, one isn't: put back even, so the share is covered exactly.)
  float least = min(part, 1.0 - part);
  float pass = x < least ? x * x / (2.0 * least * (1.0 - least))
    : x < 1.0 - least ? (x - 0.5 * least) / (1.0 - least)
    : 1.0 - (1.0 - x) * (1.0 - x) / (2.0 * least * (1.0 - least));
  float spread = dither ? 0.0 : min(1.0, min(a, 1.0 - a) / 0.375);
  return clamp((a - pass) / max(spread, 1e-4) + 0.5, 0.0, 1.0);
}
`;

/** A program's uniform locations by name (null where the compiler dropped one a pass doesn't use: setting it does nothing). */
export function UniformsOf(gl: WebGL2RenderingContext, program: WebGLProgram, names: readonly string[]) {
  return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<string, WebGLUniformLocation | null>;
}
