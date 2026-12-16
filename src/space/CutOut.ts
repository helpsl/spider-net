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

/** A program's uniform locations by name (null where the compiler dropped one a pass doesn't use: setting it does nothing). */
export function UniformsOf(gl: WebGL2RenderingContext, program: WebGLProgram, names: readonly string[]) {
  return Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<string, WebGLUniformLocation | null>;
}
