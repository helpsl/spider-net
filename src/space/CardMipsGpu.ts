import CreateShaderProgram from "../utils/CreateShaderProgram";
import { UniformsOf } from "./CutOut";
import { NextFrame } from "./CardAtlas";

/**
 * An atlas of cut-out pictures' mip levels, made on the GPU, straight from
 * the texture they were drawn into to the atlas (nothing read back): each
 * level averaged from the one above (colour weighted by coverage), then
 * each cell's alpha scaled so that as much of it passes the cut-out test
 * (0.5) as at full size; or, with `fill`, more, towards covering all of
 * its outline at the smaller levels (leafy crowns are mostly gaps close
 * up, but seen from afar, layers of leaves behind each other look solid;
 * kept as they were, the gaps show as holes). Plain mipmaps would average
 * the alpha down until the pictures thin away with distance. Texels with
 * nothing in them get `background`, so edges blend to it, not black.
 * With `coverage`, the alpha is left as averaged: the share of each texel
 * the picture covers, for pictures drawn by that share (alpha to coverage),
 * not cut out; and the colour is left times it (premultiplied; nothing
 * where there's nothing), so filtering between texels weighs each by how
 * much of it is picture and none of a background gets in: whoever reads
 * it divides by the alpha read with it.
 *
 * Each cell's alpha scale is found by searching, as a binary search would
 * but four guesses a pass: the share of the cell each guess keeps is
 * summed on the GPU (blocks of texels, then the blocks of each cell), and
 * the range narrows to a fifth each pass, to within about 0.002 after six.
 * A level a frame, so none holds up a frame long.
 *
 * Needs float render targets (EXT_color_buffer_float); without them the
 * atlas gets plain mipmaps.
 */

/** Passes of the search for each cell's alpha scale (each narrows its range to a fifth: 29.5 / 5⁶ ≈ 0.002). */
const SearchPasses = 6;
/** The range searched, as the cut-out test's 0.5 over alpha: from as is (0.5) to 30 times. */
const LeastScale = 0.5, MostScale = 30;
/** Texels across the blocks summed first. */
const Block = 8;

const vertexShader = `#version 300 es
void main() {
  // A triangle over the whole viewport.
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const header = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 outColor;
`;

/** The drawn pictures (RGBA8), premultiplied (level 0 of the averaging). */
const premultiplyShader = `${header}
uniform sampler2D u_source;
uniform vec4 u_over;   // w 1: the pictures were resolved from samples over this background (its alpha 0)
void main() {
  vec4 c = texelFetch(u_source, ivec2(gl_FragCoord.xy), 0);
  // (Resolved: the texel is its samples' average, the empty ones the background's colour. Without that, what's left is the covered ones' sum.)
  outColor = vec4(u_over.w > 0.5 ? max(c.rgb - (1.0 - c.a) * u_over.rgb, 0.0) : c.rgb * c.a, c.a);
}`;

/** The next level: 2 × 2 averages (of premultiplied values). */
const halveShader = `${header}
uniform sampler2D u_level;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2;
  outColor = (texelFetch(u_level, p, 0) + texelFetch(u_level, p + ivec2(1, 0), 0)
    + texelFetch(u_level, p + ivec2(0, 1), 0) + texelFetch(u_level, p + ivec2(1, 1), 0)) * 0.25;
}`;

/**
 * Of a block of u_block × u_block texels: the share each of four alpha
 * scales keeps (alpha × scale ≥ 0.5). The scales: u_scales; or, searching,
 * the four that split each cell's range (its state: lo, hi) into fifths.
 */
const blockShader = `${header}
uniform sampler2D u_level;
uniform sampler2D u_state;
uniform bool u_searching;
uniform vec4 u_scales;
uniform int u_block;
uniform int u_cell;      // texels across a cell at this level
void main() {
  ivec2 first = ivec2(gl_FragCoord.xy) * u_block;
  vec4 scales = u_scales;
  if (u_searching) {
    vec4 range = texelFetch(u_state, first / u_cell, 0);
    scales = range.x + (range.y - range.x) * vec4(1.0, 2.0, 3.0, 4.0) / 5.0;
  }
  vec4 kept = vec4(0.0);
  for (int y = 0; y < u_block; y++)
    for (int x = 0; x < u_block; x++)
      kept += step(vec4(0.5), texelFetch(u_level, first + ivec2(x, y), 0).a * scales);
  outColor = kept / float(u_block * u_block);
}`;

/** Of a cell: the average of its blocks' shares (u_blocks × u_blocks of them). */
const cellShader = `${header}
uniform sampler2D u_blocks;
uniform int u_count;
void main() {
  ivec2 first = ivec2(gl_FragCoord.xy) * u_count;
  vec4 sum = vec4(0.0);
  for (int y = 0; y < u_count; y++)
    for (int x = 0; x < u_count; x++)
      sum += texelFetch(u_blocks, first + ivec2(x, y), 0);
  outColor = sum / float(u_count * u_count);
}`;

/**
 * Each cell's search, started: its range (lo, hi) and the share wanted
 * kept: as much as at full size (u_kept's x), or more, towards its outline
 * (u_outline's x: the share with anything in it) by u_fill.
 */
const startShader = `${header}
uniform sampler2D u_kept;
uniform sampler2D u_outline;
uniform float u_fill;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float kept = texelFetch(u_kept, c, 0).x, outline = texelFetch(u_outline, c, 0).x;
  outColor = vec4(${LeastScale.toFixed(1)}, ${MostScale.toFixed(1)}, kept + max(0.0, outline - kept) * u_fill, 0.0);
}`;

/** Each cell's search, a step on: its range narrowed to the fifth where the share kept reaches the share wanted. */
const searchShader = `${header}
uniform sampler2D u_state;
uniform sampler2D u_shares;   // the share kept at each of the four scales (see blockShader)
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 state = texelFetch(u_state, c, 0);
  vec4 shares = texelFetch(u_shares, c, 0);
  float lo = state.x, hi = state.y, step = (hi - lo) / 5.0;
  // (More of a cell is kept the more alpha is scaled.)
  int k = shares.x >= state.z ? 0 : shares.y >= state.z ? 1 : shares.z >= state.z ? 2 : shares.w >= state.z ? 3 : 4;
  outColor = vec4(lo + step * float(k), k == 4 ? hi : lo + step * float(k + 1), state.z, 0.0);
}`;

/** A level of the atlas: colour (unpremultiplied; `background` where there's nothing) and alpha times its cell's scale. */
const finishShader = `${header}
uniform sampler2D u_level;
uniform sampler2D u_state;
uniform bool u_scaled;
uniform ivec2 u_at;           // the level's corner in the atlas
uniform int u_cell;
uniform vec3 u_background;
uniform bool u_premultiplied;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) - u_at;
  vec4 c = texelFetch(u_level, p, 0);
  vec4 state = texelFetch(u_state, p / u_cell, 0);
  float scale = u_scaled ? (state.x + state.y) * 0.5 : 1.0;
  outColor = u_premultiplied ? c : c.a > 1e-4 ? vec4(c.rgb / c.a, min(1.0, c.a * scale)) : vec4(u_background, 0.0);
}`;

interface Pass { program: WebGLProgram, u: Record<string, WebGLUniformLocation | null> }

/** The programs (made once per context) and a framebuffer to draw into. */
const made = new WeakMap<WebGL2RenderingContext, { passes: Record<string, Pass>, framebuffer: WebGLFramebuffer, float: boolean }>();

function Made(gl: WebGL2RenderingContext) {
  let m = made.get(gl);
  if (!m) {
    const pass = (fragment: string, names: string[]): Pass => {
      const program = CreateShaderProgram(gl, vertexShader, fragment);
      return { program, u: UniformsOf(gl, program, names) };
    };
    m = {
      passes: {
        premultiply: pass(premultiplyShader, ['u_source', 'u_over']),
        halve: pass(halveShader, ['u_level']),
        block: pass(blockShader, ['u_level', 'u_state', 'u_searching', 'u_scales', 'u_block', 'u_cell']),
        cell: pass(cellShader, ['u_blocks', 'u_count']),
        start: pass(startShader, ['u_kept', 'u_outline', 'u_fill']),
        search: pass(searchShader, ['u_state', 'u_shares']),
        finish: pass(finishShader, ['u_level', 'u_state', 'u_scaled', 'u_at', 'u_cell', 'u_background', 'u_premultiplied']),
      },
      framebuffer: gl.createFramebuffer()!,
      float: !!gl.getExtension('EXT_color_buffer_float'),
    };
    made.set(gl, m);
  }
  return m;
}

/** A float texture to draw into (no mipmaps; read with texelFetch). */
function FloatTexture(gl: WebGL2RenderingContext, width: number, height: number, format: GLenum) {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, Math.max(1, width), Math.max(1, height));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

/**
 * Makes the mip levels (0 to `maxLevel`) of the pictures drawn in `source`
 * (`width` × `height`, RGBA8: `columns` × `rows` cells of `cellPixels`,
 * rows bottom first) into `atlas` (made by CreateCardAtlas, with that many
 * levels) at (x, y) in full-size texels (each level at that, halved: so a
 * multiple of 2^maxLevel). A level a frame; resolves once all are in.
 * `source` is left as it was (the caller deletes it).
 *
 * With `skip`, the pictures were drawn 2^skip times the atlas's size (so
 * `width`, `height` and `cellPixels`, the source's, are that many times
 * the atlas's): the atlas's first level is the source's level `skip`,
 * each texel averaged from 4^skip samples and its alpha scaled as the
 * smaller levels' are, to keep as much as the samples cover. Parts
 * thinner than a texel then come out as wide as they cover on average,
 * and edges as smooth as the samples make them; drawn at the atlas's own
 * size, a sample a texel, such parts are speckle.
 *
 * `resolved`: the pictures were drawn multisampled over `background` (alpha
 * 0) and resolved, so a texel partly covered holds its samples' average,
 * the background's colour among them: taken out again here.
 */
export async function MipCardAtlas(gl: WebGL2RenderingContext, source: WebGLTexture, width: number, height: number, atlas: WebGLTexture,
  x: number, y: number, columns: number, rows: number, cellPixels: number, maxLevel: number, background: readonly [number, number, number], fill = 0, skip = 0, resolved = false, coverage = false) {
  const { passes, framebuffer, float } = Made(gl);
  // (Read texel by texel: no mipmaps needed for it to be complete.)
  gl.bindTexture(gl.TEXTURE_2D, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (!float) {
    // (Without float targets: plain mipmaps, of the pictures copied in.)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source, 0);
    if (skip) {
      // (Drawn larger: averaged down into the first level.)
      const into = gl.createFramebuffer();
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, into);
      gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, atlas, 0);
      gl.blitFramebuffer(0, 0, width, height, x, y, x + (width >> skip), y + (height >> skip), gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.deleteFramebuffer(into);
      gl.bindTexture(gl.TEXTURE_2D, atlas);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, 0, 0, width, height);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    return;
  }
  const made: WebGLTexture[] = [];
  const texture = (w: number, h: number, format: GLenum = gl.RGBA16F) => {
    const t = FloatTexture(gl, w, h, format);
    made.push(t);
    return t;
  };
  // Draws `pass` into level `level` of `target`, over `w` × `h` from (x0, y0), its textures `inputs` (uniform name → texture).
  const draw = (pass: Pass, target: WebGLTexture, level: number, x0: number, y0: number, w: number, h: number,
    inputs: Record<string, WebGLTexture>, set: (u: Pass['u']) => void = () => {}) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, level);
    gl.viewport(x0, y0, w, h);
    gl.useProgram(pass.program);
    Object.entries(inputs).forEach(([name, t], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(pass.u[name], unit);
    });
    set(pass.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const begin = () => {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
  };
  const end = () => {
    for (let unit = 0; unit < 4; unit++) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.CULL_FACE);
  };

  try {
    // The shares of each cell a set of scales keeps at a level (`state`: searching), into a cells texture.
    const shares = (level: WebGLTexture, w: number, h: number, cell: number, scales: number[] | WebGLTexture) => {
      const block = Math.min(Block, cell);
      const blocks = texture(w / block, h / block);
      const searching = !Array.isArray(scales);
      draw(passes.block, blocks, 0, 0, 0, w / block, h / block, { u_level: level, ...(searching ? { u_state: scales } : {}) }, (u) => {
        gl.uniform1i(u.u_searching, searching ? 1 : 0);
        gl.uniform4fv(u.u_scales, searching ? [1, 1, 1, 1] : scales);
        gl.uniform1i(u.u_block, block);
        gl.uniform1i(u.u_cell, cell);
      });
      const cells = texture(columns, rows);
      draw(passes.cell, cells, 0, 0, 0, columns, rows, { u_blocks: blocks }, (u) => gl.uniform1i(u.u_count, cell / block));
      return cells;
    };

    begin();
    let w = width, h = height;
    let level = texture(w, h);
    draw(passes.premultiply, level, 0, 0, 0, w, h, { u_source: source }, (u) => gl.uniform4f(u.u_over, background[0], background[1], background[2], resolved ? 1 : 0));
    // Each cell's share kept at full size (x), as is.
    const kept = shares(level, w, h, cellPixels, [1, 1, 1, 1]);
    for (let l = 0; l <= maxLevel + skip; l++) {
      const cell = cellPixels >> l, to = l - skip;
      let state = texture(columns, rows, gl.RGBA32F);
      if (l > 0 && !coverage) {
        // Each cell's scale: searched for, starting from the share wanted kept.
        const outline = shares(level, w, h, cell, [25, 25, 25, 25]);
        draw(passes.start, state, 0, 0, 0, columns, rows, { u_kept: kept, u_outline: outline },
          (u) => gl.uniform1f(u.u_fill, fill * (1 - 0.3 ** Math.max(0, to))));
        for (let pass = 0; pass < SearchPasses; pass++) {
          const found = shares(level, w, h, cell, state);
          const next = texture(columns, rows, gl.RGBA32F);
          draw(passes.search, next, 0, 0, 0, columns, rows, { u_state: state, u_shares: found });
          state = next;
        }
      }
      if (to >= 0)
        draw(passes.finish, atlas, to, x >> to, y >> to, w, h, { u_level: level, u_state: state }, (u) => {
          gl.uniform1i(u.u_scaled, l > 0 && !coverage ? 1 : 0);
          gl.uniform2i(u.u_at, x >> to, y >> to);
          gl.uniform1i(u.u_cell, cell);
          gl.uniform3fv(u.u_background, background);
          gl.uniform1i(u.u_premultiplied, coverage ? 1 : 0);
        });
      if (l === maxLevel + skip)
        break;
      const next = texture(w >> 1, h >> 1);
      draw(passes.halve, next, 0, 0, 0, w >> 1, h >> 1, { u_level: level });
      level = next;
      w >>= 1;
      h >>= 1;
      // The rest next frame (the textures used so far let go of).
      end();
      const keep = new Set([level, kept]);
      made.splice(0).forEach((t) => keep.has(t) ? made.push(t) : gl.deleteTexture(t));
      await NextFrame();
      begin();
    }
    end();
  } finally {
    made.forEach((t) => gl.deleteTexture(t));
  }
}
