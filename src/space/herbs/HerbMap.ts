import type { ReadonlyVec3 } from "gl-matrix";
import { Radius } from "../Planet";
import { Bedrock, Climate, SeaLevel, TerrainHeight } from "../TerrainNoise";
import { Vigor } from "../../verdant/Site";
import { cellHash, SiteAt, woodsNoise } from "../trees/Woods";
import { HerbCells, HerbReach, Herbs, HerbSpacing, HerbTolerances, HerbInset } from "./Herbs";

/**
 * Which small plant stands in each cell of the herbs' grid round the
 * player (see Herbs), as a texture (HerbCellGLSL's u_herbs: a cell's texel
 * its species' number + 1, where in the cell it stands, and its size; the
 * cells wrap, so each texel holds whichever cell was last worked out for
 * it).
 *
 * A cell's plant comes from the cell alone, so it's the same whenever it's
 * worked out: the site there (Woods' SiteAt, as the trees'; the land's
 * height, climate and bedrock taken a block of cells at a time: they
 * change over hundreds of metres), each species' vigor on it (Verdant's
 * ecology.*), whether it's under a tree's crown (the trees as placed:
 * NearTrees.CanopyAt), and each species' drifts. A lot among the species
 * that can grow there (as the trees': Woods' KindAt), then a draw against
 * how thick the winner stands.
 *
 * Worked out as the player moves, a few hundred cells a frame at most
 * (Budget), the cells coming into reach first: they're past where plants
 * are drawn (Margin), so none appears in view.
 */

/** Cells worked out a frame, at most. */
const Budget = 320;
/** Cells past the plants' reach worked out ahead. */
const Margin = 5;
/** Cells a side of a block sharing its land's height, climate and bedrock. */
const SiteBlock = 8;
/** A species grows where its vigor is past the first, as thick as it gets from the second (as Woods' CoverVigor). */
const CoverVigor = [0.2, 0.55];
const LotSalt = 3000, DriftSalt = 4000;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where in its cell (i, j) a plant stands, along the chart's axis `k` (1: u, 2: v), metres: as HerbCellGLSL reads it back. */
const u = (i: number, j: number, k: 1 | 2) => ((k === 1 ? i : j) + HerbInset[0] + HerbInset[1] * Math.round(cellHash(i, j, k) * 255) / 255) * HerbSpacing;

/** The trees round the player as placed (NearTrees' CanopyAt and CanopyStamp). */
export interface Trees {
  CanopyAt(u: number, v: number): number | null;
  CanopyStamp(u0: number, v0: number, u1: number, v1: number): number;
}
interface Chart { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }

export default class HerbMap {
  private readonly gl: WebGL2RenderingContext;
  readonly Texture: WebGLTexture;
  private readonly texels = new Uint8Array(HerbCells * HerbCells * 4);
  /** The cell each texel holds (i, j), and whether it holds one. */
  private readonly held = new Int32Array(HerbCells * HerbCells * 2);
  private readonly holds = new Uint8Array(HerbCells * HerbCells);
  /** The trees each texel's cell was worked out under (Trees.CanopyStamp). */
  private readonly stamps = new Int32Array(HerbCells * HerbCells);
  private chartVersion = NaN;
  /** Each block's land (see SiteBlock), by "bi bj". */
  private readonly blocks = new Map<string, { up: [number, number, number], land: number, climate: number, bedrock: [number, number] }>();
  /** How many cells in reach hold each species (those with none aren't drawn). */
  readonly Counts = new Int32Array(Herbs.length);
  /** Goes up whenever a cell's plant is worked out (or the chart's moved). */
  Changes = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.Texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.Texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, HerbCells, HerbCells, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.texels);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /**
   * Works out the cells come into reach of the player's spot on the chart
   * (pu, pv), and those whose trees have been placed again, under `trees`
   * (NearTrees' CanopyAt and CanopyStamp); a block of cells waits while the
   * trees round it aren't placed yet.
   */
  Update(pu: number, pv: number, chart: Chart, trees: Trees) {
    if (chart.Version !== this.chartVersion) {
      this.chartVersion = chart.Version;
      this.holds.fill(0);
      this.texels.fill(0);
      this.blocks.clear();
      this.Changes++;
    }
    const ci = Math.round(pu / HerbSpacing), cj = Math.round(pv / HerbSpacing), reach = Math.ceil(HerbReach / HerbSpacing) + Margin;
    const wrap = (k: number) => ((k % HerbCells) + HerbCells) % HerbCells;
    let worked = 0;
    this.Counts.fill(0);
    const block = (k: number) => Math.floor(k / SiteBlock);
    for (let bj = block(cj - reach); bj <= block(cj + reach); bj++)
      for (let bi = block(ci - reach); bi <= block(ci + reach); bi++) {
        const stamp = trees.CanopyStamp(bi * SiteBlock * HerbSpacing, bj * SiteBlock * HerbSpacing, (bi + 1) * SiteBlock * HerbSpacing, (bj + 1) * SiteBlock * HerbSpacing);
        for (let j = Math.max(bj * SiteBlock, cj - reach); j < (bj + 1) * SiteBlock && j <= cj + reach; j++)
          for (let i = Math.max(bi * SiteBlock, ci - reach); i < (bi + 1) * SiteBlock && i <= ci + reach; i++) {
            const t = wrap(j) * HerbCells + wrap(i);
            if (!this.holds[t] || this.held[t * 2] !== i || this.held[t * 2 + 1] !== j || this.stamps[t] !== stamp) {
              // (A texel that held another cell is emptied even while this one waits.)
              if (this.holds[t] && (this.held[t * 2] !== i || this.held[t * 2 + 1] !== j)) {
                this.holds[t] = 0;
                this.texels.fill(0, t * 4, t * 4 + 4);
                worked++;
              }
              if (stamp < 0 || worked >= Budget)
                continue;
              worked++;
              this.work(i, j, t, chart, trees.CanopyAt(u(i, j, 1), u(i, j, 2)) ?? 0);
              this.holds[t] = 1;
              this.held[t * 2] = i;
              this.held[t * 2 + 1] = j;
              this.stamps[t] = stamp;
            }
            if (this.texels[t * 4])
              this.Counts[this.texels[t * 4] - 1]++;
          }
      }
    if (worked) {
      this.Changes++;
      const { gl } = this;
      gl.bindTexture(gl.TEXTURE_2D, this.Texture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HerbCells, HerbCells, gl.RGBA, gl.UNSIGNED_BYTE, this.texels);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    if (this.blocks.size > 600)
      this.blocks.clear();
  }

  /** The species standing in cell (i, j), or -1 (none, or not worked out yet). */
  SpeciesAt(i: number, j: number) {
    const t = ((j % HerbCells) + HerbCells) % HerbCells * HerbCells + ((i % HerbCells) + HerbCells) % HerbCells;
    return this.holds[t] && this.held[t * 2] === i && this.held[t * 2 + 1] === j ? this.texels[t * 4] - 1 : -1;
  }

  /** Cell (i, j)'s plant into texel t (none: zeros), `canopy` how far under the trees' crowns it is. */
  private work(i: number, j: number, t: number, chart: Chart, canopy: number) {
    this.texels.fill(0, t * 4, t * 4 + 4);
    const fu = cellHash(i, j, 1), fv = cellHash(i, j, 2);
    const pu = u(i, j, 1), pv = u(i, j, 2);
    const block = this.blockAt(Math.floor(i / SiteBlock), Math.floor(j / SiteBlock), chart);
    // (Not on the beach: the grass's own rule, with the steep ground, is the shaders'.)
    if (block.land < SeaLevel + 2.5)
      return;
    const site = SiteAt(block.up, block.land, block.climate, pu, pv, block.bedrock);
    let winner = -1, best = Infinity, thick = 0;
    Herbs.forEach((herb, s) => {
      const vigor = Vigor(site, HerbTolerances[s]);
      if (!(vigor > CoverVigor[0]) || (herb.light === 'shade' ? canopy < 0.5 : canopy > 0.25))
        return;
      const drift = smoothstep(0.42, 0.62, woodsNoise(pu, pv, herb.drift, DriftSalt + s));
      const weight = vigor * (0.05 + drift);
      const lot = -Math.log(Math.max(cellHash(i, j, LotSalt + s), 1e-7)) / (weight * weight * weight * weight);
      if (lot < best)
        [winner, best, thick] = [s, lot, herb.cover * smoothstep(CoverVigor[0], CoverVigor[1], vigor) * drift];
    });
    if (winner < 0 || cellHash(i, j, 6) > thick)
      return;
    this.texels[t * 4] = winner + 1;
    this.texels[t * 4 + 1] = Math.round(fu * 255);
    this.texels[t * 4 + 2] = Math.round(fv * 255);
    this.texels[t * 4 + 3] = Math.round(cellHash(i, j, 4) * 255);
  }

  private blockAt(bi: number, bj: number, { Anchor, AxisX, AxisZ }: Chart) {
    const key = `${bi} ${bj}`;
    let block = this.blocks.get(key);
    if (!block) {
      const u = (bi + 0.5) * SiteBlock * HerbSpacing, v = (bj + 0.5) * SiteBlock * HerbSpacing;
      const d = [0, 1, 2].map((k) => Anchor[k] * Radius + AxisX[k] * u + AxisZ[k] * v);
      const length = Math.hypot(d[0], d[1], d[2]);
      const up = d.map((x) => x / length) as [number, number, number];
      const x = up[0] * Radius, y = up[1] * Radius, z = up[2] * Radius;
      block = { up, land: TerrainHeight(x, y, z), climate: Climate(x, y, z), bedrock: Bedrock(x, y, z) };
      this.blocks.set(key, block);
    }
    return block;
  }
}
