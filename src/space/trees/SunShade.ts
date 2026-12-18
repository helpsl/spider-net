import { ShadeBuckets, ShadeCells, ShadeTiles, type TreeShade } from "./TreeTypes";

/**
 * The sun's shadow among a tree's own leaves and limbs, without drawing
 * the tree from the sun: for each kind of tree (a slot's: TreeShade, what
 * it has in each cell of its box to stop the light), the light left in
 * each cell with the sun where it stands, for a tree turned each of
 * ShadeBuckets ways (a tree's heading is its own: it is lit as the nearest
 * of them, always the same one, so nothing steps as the sun moves). Worked
 * out here in a pass through the cells from the sun's side (each layer's
 * light from the layer before, a few thousand sums), a turn a frame as the
 * sun moves; kept as a small 3D texture a kind (the turns side by side),
 * read once a vertex (SunShadeGLSL).
 *
 * Not the viewer's SunVolume (a volume in the sun's frame, filled by
 * drawing the plant's depth from the sun): this never draws the tree
 * again, and is as coarse as its cells (half a metre or so in a large
 * tree), so it shades a crown's inside and far side, not leaf by leaf.
 */

/** The texture unit the shadow is read from (after the wind's: WindPoses). */
export const ShadeUnit = 10;

export const SunShadeUniformNames = ['u_shade', 'u_shadeMin', 'u_shadeInv', 'u_shadeFade'];

/**
 * sunShade(p, heading): the sun's light left (0..1) at p in the tree's own
 * frame (before its size, at rest), for a tree with that heading; below 0
 * where there's no shadow to read. shadeFade(world): how far a point (from
 * the camera) is into where the shadow gives way to what was drawn without
 * it (as the pictures further off are).
 */
export const SunShadeGLSL = `
uniform highp sampler3D u_shade;
uniform vec4 u_shadeMin;    // the cells' box: its least corner; w: 1 with a shadow to read
uniform vec3 u_shadeInv;    // and one over its size
uniform vec2 u_shadeFade;   // from the camera: where it starts to give way, and one over how far that takes
float sunShade(vec3 p, float heading) {
  if (u_shadeMin.w < 0.5)
    return -1.0;
  vec3 q = clamp((p - u_shadeMin.xyz) * u_shadeInv, ${(0.5 / ShadeCells).toFixed(6)}, ${(1 - 0.5 / ShadeCells).toFixed(6)});
  float turn = mod(floor(heading * ${(ShadeBuckets / (2 * Math.PI)).toFixed(6)} + 0.5), ${ShadeBuckets.toFixed(1)});
  vec2 tile = vec2(mod(turn, ${ShadeTiles.toFixed(1)}), floor(turn / ${ShadeTiles.toFixed(1)}));
  return textureLod(u_shade, vec3((tile + q.xy) * ${(1 / ShadeTiles).toFixed(6)}, q.z), 0.0).r;
}
float shadeFade(vec3 world) {
  return clamp((length(world) - u_shadeFade.x) * u_shadeFade.y, 0.0, 1.0);
}
// What the sun's light is times: x, where the colour already carries the
// shade the others cast ('ao': it stood in for the shadow), y where it
// doesn't (light through a leaf, its gloss).
vec2 sunLeft(vec3 p, float heading, vec3 world, float ao) {
  float others = 0.45 + 0.55 * ao, shade = sunShade(p, heading);
  float left = shade < 0.0 ? others : mix(shade, others, shadeFade(world));
  return vec2(left / others, left);
}
`;

/** The light left through `shade` for the sun toward d (in the tree's frame, unit): into `out`, a byte a cell. */
function Sweep(shade: TreeShade, d: number[], out: Uint8Array, layers: [Float32Array, Float32Array]) {
  const N = ShadeCells, cell = shade.Size.map((s) => s / N), inCells = d.map((v, a) => v / cell[a]);
  // Through the layers across the axis the sun is most along (in cells), from its side.
  const a = Math.abs(inCells[0]) >= Math.abs(inCells[1]) && Math.abs(inCells[0]) >= Math.abs(inCells[2]) ? 0 : Math.abs(inCells[1]) >= Math.abs(inCells[2]) ? 1 : 2;
  const b = (a + 1) % 3, c = (a + 2) % 3, stride = [1, N, N * N];
  // (A cell's light comes from this far across the layer before it.)
  const offB = inCells[b] / Math.abs(inCells[a]), offC = inCells[c] / Math.abs(inCells[a]);
  // (Area over the cell's face across the rays: what a ray through the cell meets.)
  const thick = 1 / (cell[b] * cell[c] * Math.max(Math.abs(d[a]), 1e-3));
  let [before, now] = layers;
  for (let step = 0; step < N; step++) {
    const ia = inCells[a] > 0 ? N - 1 - step : step;
    for (let ic = 0; ic < N; ic++)
      for (let ib = 0; ib < N; ib++) {
        let light = 1;
        if (step > 0) {
          // (Between the four cells there; past the box's side nothing is in the way.)
          const fb = ib + offB, fc = ic + offC, b0 = Math.floor(fb), c0 = Math.floor(fc), tb = fb - b0, tc = fc - c0;
          const inB0 = b0 >= 0 && b0 < N, inB1 = b0 >= -1 && b0 < N - 1, inC0 = c0 >= 0 && c0 < N, inC1 = c0 >= -1 && c0 < N - 1, o = b0 + N * c0;
          light = ((inB0 && inC0 ? before[o] : 1) * (1 - tb) + (inB1 && inC0 ? before[o + 1] : 1) * tb) * (1 - tc)
            + ((inB0 && inC1 ? before[o + N] : 1) * (1 - tb) + (inB1 && inC1 ? before[o + N + 1] : 1) * tb) * tc;
        }
        // (Kept: the light at the cell's middle, half of its own in the way.)
        const index = ia * stride[a] + ib * stride[b] + ic * stride[c], half = Math.exp(-0.5 * shade.Area[index] * thick);
        out[index] = Math.round(255 * light * half);
        now[ib + N * ic] = light * half * half;
      }
    [before, now] = [now, before];
  }
}

/** A slot's: what it is drawn with (not yet, while `fresh`), and the tree that has taken its place since, until its own is worked out. */
interface Kind { shade: TreeShade, texture: WebGLTexture, sun: Float32Array, fresh: boolean, next?: TreeShade,
  /** While a tree's is worked out (FreshTurns a frame): into what, for which, and how many turns are done. */
  filling?: { texture: WebGLTexture, shade: TreeShade, sun: Float32Array, done: number } }

/**
 * How many turns of a kind new here are worked out a frame (about half a
 * millisecond each): all ShadeBuckets in one frame was a stutter each time
 * a kind came near.
 */
const FreshTurns = 3;

export default class SunShade {
  /** Off: nothing is read (the trees as they were drawn without it). */
  On = true;
  private readonly gl: WebGL2RenderingContext;
  private readonly kinds = new Map<number, Kind>();
  private readonly none: WebGLTexture;
  private readonly tile = new Uint8Array(ShadeCells ** 3);
  private readonly layers: [Float32Array, Float32Array] = [new Float32Array(ShadeCells ** 2), new Float32Array(ShadeCells ** 2)];
  private next = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.none = this.texture(1, 1, 1);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, 1, 1, 1, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.bindTexture(gl.TEXTURE_3D, null);
  }

  private texture(width: number, height: number, depth: number) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, width, height, depth);
    return texture;
  }

  /** A slot's tree: what it has in the way of the sun (none: the slot's let go). */
  Set(slot: number, shade: TreeShade | undefined) {
    const kept = this.kinds.get(slot);
    if (kept && (kept.next ?? kept.shade) === shade)
      return;
    // (One drawn already: with what it has until the new tree's is worked out, in Update.)
    if (kept && shade && !kept.fresh) {
      kept.next = shade === kept.shade ? undefined : shade;
      return;
    }
    if (!shade) {
      if (kept)
        this.drop(kept);
      this.kinds.delete(slot);
      return;
    }
    const texture = kept?.texture ?? this.texture(ShadeCells * ShadeTiles, ShadeCells * ShadeTiles, ShadeCells);
    this.gl.bindTexture(this.gl.TEXTURE_3D, null);
    this.kinds.set(slot, { shade, texture, sun: new Float32Array(ShadeBuckets * 3), fresh: true });
  }

  Clear() {
    for (const kind of this.kinds.values())
      this.drop(kind);
    this.kinds.clear();
  }

  private drop(kind: Kind) {
    this.gl.deleteTexture(kind.texture);
    if (kind.filling && kind.filling.texture !== kind.texture)
      this.gl.deleteTexture(kind.filling.texture);
  }

  private fill(kind: { shade: TreeShade, texture: WebGLTexture, sun: Float32Array }, turn: number, sun: number[]) {
    const { gl } = this;
    // (The sun in the frame of a tree with that heading: treePoint undone.)
    const heading = turn * 2 * Math.PI / ShadeBuckets, c = Math.cos(heading), s = Math.sin(heading);
    Sweep(kind.shade, [sun[0] * c - sun[2] * s, sun[1], sun[0] * s + sun[2] * c], this.tile, this.layers);
    gl.bindTexture(gl.TEXTURE_3D, kind.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, (turn % ShadeTiles) * ShadeCells, Math.floor(turn / ShadeTiles) * ShadeCells, 0, ShadeCells, ShadeCells, ShadeCells, gl.RED, gl.UNSIGNED_BYTE, this.tile);
    kind.sun.set(sun, turn * 3);
  }

  /**
   * Keeps up with the sun (toward it, in the trees' frame before their
   * headings: along the chart's X, up, across), for the slots drawn: a
   * kind new here whole (one a frame), else one turn, the next whose sun
   * has moved.
   */
  Update(sun: number[], slots: number[]) {
    if (!this.On || sun[1] < -0.05)
      return;
    const { gl } = this;
    const kinds = slots.flatMap((slot) => this.kinds.get(slot) ?? []);
    if (!kinds.length)
      return;
    for (const kind of kinds)
      if (kind.filling && !kind.fresh && !kind.next) {
        // (Its own tree back before another's was all worked out: that let go.)
        gl.deleteTexture(kind.filling.texture);
        kind.filling = undefined;
      }
    for (const kind of kinds)
      if (kind.fresh || kind.next) {
        // (A tree new here, or in another's place: into a texture of its own, FreshTurns a frame, the old one
        // (or none) drawn until it's all worked out.)
        if (!kind.filling || kind.next && kind.filling.shade !== kind.next) {
          if (kind.filling && kind.filling.texture !== kind.texture)
            gl.deleteTexture(kind.filling.texture);
          kind.filling = { texture: kind.fresh ? kind.texture : this.texture(ShadeCells * ShadeTiles, ShadeCells * ShadeTiles, ShadeCells),
            shade: kind.next ?? kind.shade, sun: new Float32Array(ShadeBuckets * 3), done: 0 };
        }
        const filling = kind.filling;
        for (let n = 0; n < FreshTurns && filling.done < ShadeBuckets; n++)
          this.fill(filling, filling.done++, sun);
        if (filling.done === ShadeBuckets) {
          if (filling.texture !== kind.texture)
            gl.deleteTexture(kind.texture);
          kind.texture = filling.texture;
          kind.shade = filling.shade;
          kind.sun = filling.sun;
          kind.next = undefined;
          kind.filling = undefined;
          kind.fresh = false;
        }
        gl.bindTexture(gl.TEXTURE_3D, null);
        return;
      }
    const all = kinds.length * ShadeBuckets;
    for (let tried = 0; tried < all; tried++) {
      const n = this.next++ % all, kind = kinds[Math.floor(n / ShadeBuckets)], turn = n % ShadeBuckets, o = turn * 3;
      // (Moved a degree or more: the cells are too coarse to show less.)
      if (kind.sun[o] * sun[0] + kind.sun[o + 1] * sun[1] + kind.sun[o + 2] * sun[2] < 0.99985) {
        this.fill(kind, turn, sun);
        break;
      }
    }
    gl.bindTexture(gl.TEXTURE_3D, null);
  }

  /** Once a program is in use: where its shadow is read from, and where it gives way (from, to: distances from the camera). */
  Common(u: Record<string, WebGLUniformLocation | null>, from: number, to: number) {
    const { gl } = this;
    gl.uniform1i(u.u_shade ?? null, ShadeUnit);
    gl.uniform2f(u.u_shadeFade ?? null, from, 1 / Math.max(to - from, 1e-3));
    gl.uniform4f(u.u_shadeMin ?? null, 0, 0, 0, 0);
  }

  /** Before a slot's trees are drawn: its shadow (none: left unshaded). Leaves the first texture unit active. */
  Use(u: Record<string, WebGLUniformLocation | null>, slot: number) {
    const { gl } = this;
    const kind = this.On ? this.kinds.get(slot) : undefined, ready = kind && !kind.fresh ? kind : undefined;
    gl.activeTexture(gl.TEXTURE0 + ShadeUnit);
    gl.bindTexture(gl.TEXTURE_3D, ready?.texture ?? this.none);
    gl.activeTexture(gl.TEXTURE0);
    const shade = ready?.shade;
    gl.uniform4f(u.u_shadeMin ?? null, shade?.Min[0] ?? 0, shade?.Min[1] ?? 0, shade?.Min[2] ?? 0, shade ? 1 : 0);
    gl.uniform3f(u.u_shadeInv ?? null, shade ? 1 / shade.Size[0] : 1, shade ? 1 / shade.Size[1] : 1, shade ? 1 / shade.Size[2] : 1);
  }
}
