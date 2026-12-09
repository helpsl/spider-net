import { vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../../utils/CreateBuffer";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import CreateVertexArray from "../../utils/CreateVertexArray";
import type DayNight from "../DayNight";
import { Centre, EarthHeightAboveGround as HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, SetChartUniforms } from "../Chart";
import { UniformsOf } from "../CutOut";
import { FindVisibleSectors, SectorOffsets, Sectors } from "../grass/Sectors";
import { SeaLevel } from "../TerrainNoise";
import { LogDepthGLSL } from "../TerrainRenderer";
import { LocalLightsGLSL, LocalLightsUniforms, type default as LocalLights } from "../LocalLights";
import TerrainHeights, { HeightsGLSL } from "../TerrainHeights";
import { BladeGLSL, BladeUniformNames, OrganTexels, SeasonColourGLSL, SetBladeShape, UploadBlades } from "../grass/GrassTypes";
import type { BladeOrganSet } from "../../verdant/package/Verdant";
import Verdant, { WithSettings } from "../../verdant/VerdantGenerator";
import { Plants } from "../../verdant/Plants";
import { HerbCellGLSL, HerbReach, Herbs, HerbSpacing, MaxHerbs } from "./Herbs";
import HerbMap, { type Trees } from "./HerbMap";

/**
 * The small plants among the grass (see Herbs), drawn round the player out
 * to HerbReach: each grown by Verdant (in its worker: VerdantGenerator), a
 * few of each species (Variants), and placed where HerbMap's texture says
 * one stands, on the ground as the terrain's mesh draws it, all in the
 * vertex shader, as the grass's tussocks are (GrassRenderer, which this
 * follows: the cells round the player in wedges, only those in view
 * drawn; the detail by distance; each plant shrinking into the ground at
 * the edge of its reach).
 *
 * - Their leaves are Verdant's parametric blades (its BladeOrganSets),
 *   built on the GPU as the grass's are (BladeGLSL), coloured for the
 *   season by each blade's own keys.
 *
 * A cell is drawn once for each species that stands anywhere in reach
 * (HerbMap.Counts), each leaving out the cells that aren't its own.
 */

/** Plants grown of each species (different seeds), a cell taking one by its own number. */
const Variants = 2;
/** The blades' detail by distance, as the grass's (GrassRenderer's Levels). */
const Levels = [
  { until: 5, rows: 10, cols: 3 },
  { until: 14, rows: 4, cols: 2 },
  { until: Infinity, rows: 2, cols: 2 },
];
const LevelMargin = 1.5;
/** Plants leave one by one over the last of their reach, each shrinking into the ground over FadeWidth metres. */
const OuterBand = 8, FadeWidth = 1.5;
/** Nothing is drawn (or worked out) with the player higher than this above the ground. */
const MaxHeight = 60;

/** A plant's place, shared by the programs: its cell's (a_cell, from the player's), if it holds this species. */
const placeGLSL = `
layout (location = 5) in vec2 a_cell;   // the cell (stepping once a plant's instances): its offset from the player's
uniform vec2 u_playerCell;
uniform int u_species;
uniform int u_level;                // the detail drawn (Levels): plants at another are left out
uniform vec2 u_levelUntil;          // where the first two levels end, metres
uniform mat4 u_viewProjection;      // camera-relative
uniform vec3 u_aroundFromCamera;    // the player (ship or on foot): the plants are round them
uniform vec3 u_shipFromCamera;      // the player's ship: its downdraft flattens them...
uniform float u_downdraft;          // ... while it flies (0 or 1)
uniform float u_time;
uniform float u_wind;
uniform vec2 u_fade;                // where the plants end, and the band they leave over, metres
${LogDepthGLSL}
${ChartGLSL}
${HeightsGLSL}
${HerbCellGLSL}

// A hash of a cell and a salt to [0, 1).
float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}
// Nothing drawn for this vertex (outside the view).
void leaveOut() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}
struct Plant {
  ivec2 id;
  vec3 base, up, tx, tz, slope;
  float scale, yaw;
};
// This vertex's plant: false if its cell holds none of this species, the
// ground there isn't for plants (as the grass's rule), or it's drawn at
// another level of detail.
bool plantHere(out Plant plant) {
  plant.id = ivec2(u_playerCell + a_cell);
  vec2 w;
  float size;
  if (herbIn(plant.id, w, size) != u_species)
    return false;
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  float land;
  vec2 rise;
  vec4 ground;
  if (groundAt(w, ground, rise))
    land = ground.x;
  else {
    TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, 1.0);
    land = landAtWith(broad, w, 1.0, offset, up);
    vec3 o, u;
    rise = vec2(landAtWith(broad, w + vec2(1.0, 0.0), 1.0, o, u) - land, landAtWith(broad, w + vec2(0.0, 1.0), 1.0, o, u) - land);
  }
  if (land < ${(SeaLevel + 2.5).toFixed(1)} || length(rise) > 1.1)
    return false;
  plant.base = u_anchorFromCamera + offset + up * land;
  plant.up = up;
  float distance = length(plant.base - u_aroundFromCamera);
  float near = distance + cellHash(plant.id, 7) - 0.5;
  if ((near > u_levelUntil.x ? (near > u_levelUntil.y ? 2 : 1) : 0) != u_level)
    return false;
  plant.yaw = cellHash(plant.id, 3) * 6.28318530718;
  // Leaving one by one, each at its own place in the band, shrinking into the ground.
  float leaves = u_fade.x - u_fade.y * cellHash(plant.id, 8);
  plant.scale = size * smoothstep(leaves, leaves - ${FadeWidth.toFixed(1)}, distance);
  // Its frame: up, and the chart's X turned by its yaw about up.
  vec3 x0 = normalize(u_chart[0] - up * dot(u_chart[0], up));
  vec3 z0 = cross(x0, up);
  plant.tx = x0 * cos(plant.yaw) + z0 * sin(plant.yaw);
  plant.tz = cross(plant.tx, up);
  // The slope as a vector along the ground: the rise per metre in any direction is its dot with that direction.
  plant.slope = u_chart[0] * rise.x + u_chart[1] * rise.y;
  return true;
}
// A point of the plant (its own frame: "still", and "p" as the wind has
// moved it) in the world, relative to the camera: sheared to the slope
// (each point raised by the ground's rise beneath it, so its leaves at the
// ground stay on it), and under the ship's downdraft.
vec3 plantPoint(Plant plant, vec3 still, vec3 p, float phase) {
  vec3 across = (plant.tx * still.x + plant.tz * still.z) * plant.scale;
  vec3 world = plant.base + (plant.tx * p.x + plant.up * p.y + plant.tz * p.z) * plant.scale + plant.up * dot(plant.slope, across);
  vec3 fromShip = world - u_shipFromCamera;
  float below = -dot(fromShip, plant.up);
  vec3 side = fromShip + plant.up * below;
  float push = clamp(1.0 - length(side) / 7.0, 0.0, 1.0) * clamp(1.0 - (below - 3.0) / 7.0, 0.0, 1.0) * step(0.0, below) * u_downdraft;
  float height = p.y * plant.scale;
  world += normalize(side + 1e-4) * push * height * 1.6 * (0.8 + 0.2 * sin(u_time * 9.0 + phase));
  return world - plant.up * push * height * 0.6;
}
// Verdant's wind: sway rising from the root, with each part's phase.
vec3 swayed(vec3 p, vec3 wind) {
  float sway = wind.x * u_wind, flutter = wind.y * u_wind;
  p.x += sin(u_time * 1.7 + wind.z + p.y * 0.08) * sway * 0.22 + sin(u_time * 5.2 + wind.z * 2.0) * flutter * 0.03;
  p.z += cos(u_time * 1.3 + wind.z * 1.4) * sway * 0.16;
  return p;
}
`;
const placeUniformNames = ['u_playerCell', 'u_species', 'u_level', 'u_levelUntil', 'u_viewProjection', 'u_aroundFromCamera', 'u_shipFromCamera', 'u_downdraft',
  'u_time', 'u_wind', 'u_fade', 'u_logDepthFar', 'u_herbs', ...ChartUniformNames, ...TerrainHeights.UniformNames];

const bladeVertexShader = `#version 300 es
precision highp float;
precision highp int;
// The variants' blades (Verdant's BladeOrganSets): each blade's numbers, ${OrganTexels} texels
// a blade, a row of the texture a blade, each variant's rows after the last's; and the shape they share.
uniform int u_plantBlades;          // instances a plant: the most blades of any variant
uniform ivec2 u_variantBlades;      // each variant's blades
uniform ivec2 u_variantRow;         // each variant's first row
uniform int u_rows, u_cols;         // the grid drawn (Levels)
uniform float u_tall;               // the species' height, metres

out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out vec3 v_fromCamera;
out float v_height;   // up the plant: 0 at the ground, 1 at its top

${placeGLSL}
${SeasonColourGLSL}
${BladeGLSL}

void main() {
  Plant plant;
  if (!plantHere(plant)) {
    leaveOut();
    return;
  }
  int variant = min(int(cellHash(plant.id, 6) * ${Variants.toFixed(1)}), ${Variants - 1});
  // The blade (this plant's gl_InstanceID % u_plantBlades), and the vertex's row and column on its grid.
  int blade = gl_InstanceID % u_plantBlades;
  if (blade >= u_variantBlades[variant]) {
    leaveOut();
    return;
  }
  organRow = u_variantRow[variant];
  vec4 r0 = organ(blade, 0), r1 = organ(blade, 1), r2 = organ(blade, 2), r3 = organ(blade, 3), r4 = organ(blade, 4), r5 = organ(blade, 5),
    r6 = organ(blade, 6), r8 = organ(blade, 8), r9 = organ(blade, 9), r10 = organ(blade, 10);
  // (each input a + b x, at x = 1)
  vec3 bladeBase = r0.xyz + vec3(r0.w, r1.xy);
  float len = r3.x + r3.y;
  int s = gl_VertexID / u_cols, c = gl_VertexID - s * u_cols;
  vec3 position, bladeNormal, spring, summer, autumn; float along;
  bladeVertex(bladeBase, vec3(r1.zw, r2.x), r2.yzw, len, len * r3.z * 0.5, r3.w, r4.x, r4.y, r4.z, r6.x, r4.w,
    r8.xyz, vec3(r8.w, r9.xy), vec3(r9.zw, r10.x), u_rows, u_cols, s, c, position, bladeNormal, spring, summer, autumn, along);
  // Verdant's wind: the blade's sway and phase, and flutter rising along it.
  vec3 wind = vec3(r5.x, clamp(r5.y + along * 0.5, 0.0, 1.0), r5.z);
  vec3 world = plantPoint(plant, position, swayed(position, wind), wind.z);
  v_normal = plant.tx * bladeNormal.x + plant.up * bladeNormal.y + plant.tz * bladeNormal.z;
  // Each blade's own colour this season.
  v_color = seasonColour(spring, summer, autumn) * (0.9 + 0.2 * cellHash(plant.id, 5));
  v_ao = clamp(r5.w, 0.22, 1.0);
  v_height = clamp(position.y / u_tall, 0.0, 1.0);
  v_fromCamera = world;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec3 v_normal;
in vec3 v_color;
in float v_ao;
in vec3 v_fromCamera;
in float v_height;
uniform vec3 u_toSun;
uniform vec3 u_sunColor;     // the sunlight here, after the air (DayNight.SunColor)
uniform vec3 u_ambient;
uniform vec3 u_moonDirection;
uniform vec3 u_moonColor;
uniform float u_through;     // how much light comes through its leaves from behind (thin leaves 1, fleshy ones less)
out vec4 outColor;
${LocalLightsGLSL}
void main() {
  // Leaves are lit from either side, and glow when the sun's behind them.
  vec3 n = normalize(gl_FrontFacing ? v_normal : -v_normal);
  vec3 toEye = normalize(-v_fromCamera);
  // Down among the leaves (and the grass round them) the others hide much of the sun, as of the sky (v_ao). And the ship's shadow.
  float open = mix(0.45, 1.0, smoothstep(0.0, 0.6, v_height)) * shipShadow(v_fromCamera, u_toSun);
  float direct = max(dot(n, u_toSun), 0.0) * open;
  float behind = max(dot(-toEye, u_toSun), 0.0);
  float through = (pow(behind, 3.0) * 0.55 + behind * 0.12) * open * u_through;
  vec3 light = u_ambient * (0.45 + 0.55 * v_ao) + u_sunColor * (0.78 * direct) + u_sunColor * vec3(1.05, 1.1, 0.6) * through
    + u_moonColor * max(dot(n, -u_moonDirection), 0.0) * 0.5;
  if (u_engineLight.r > 0.0)
    light += engineLightBothSides(v_fromCamera, n);
  outColor = vec4(v_color * mix(0.7, 1.0, v_height) * light, 1.0);
}`;
const lightUniformNames = ['u_toSun', 'u_sunColor', 'u_ambient', 'u_moonDirection', 'u_moonColor', 'u_through', ...LocalLightsUniforms];

/** A species as grown: its variants' blades. */
interface Grown {
  organs: WebGLTexture;
  sets: BladeOrganSet[];
  plantBlades: number;
  seasonKeys: readonly number[];
  tall: number;
}

interface Chart { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights }

export default class HerbRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly bladeProgram: WebGLProgram;
  private readonly bladeUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly map: HerbMap;
  /** Each species, once Verdant has grown it (null till then; asked for when the map first has one in reach). */
  private readonly grown: (Grown | null)[] = Herbs.map(() => null);
  private readonly asked = new Set<number>();
  /**
   * Per level of detail: the cells round the player's it's drawn for (its
   * band of distances, LevelMargin either side), wedge by wedge round the
   * player (see Sectors), nearest first in each; a vertex array of them and
   * the blades' grid's triangles.
   */
  private readonly levels = Levels.map((level, l) => ({
    offsets: SectorOffsets(HerbSpacing, l ? Math.max(0, Levels[l - 1].until - LevelMargin) : 0, Math.min(HerbReach, level.until + LevelMargin)),
    vao: null as WebGLVertexArrayObject | null, cells: null as WebGLBuffer | null,
    indexCount: GridIndices(level.rows, level.cols).length,
  }));
  private readonly visibleSectors = new Uint8Array(Sectors);
  private time = 0;
  /** Triangles drawn last frame (for checking the cost). */
  TrianglesDrawn = 0;
  /** How far round each species (at size 1) the grass gives way, metres (for GrassRenderer, with Texture). */
  readonly Clear = new Float32Array(MaxHerbs);
  /** Which plant stands in each cell (HerbCellGLSL's u_herbs). */
  get Texture() {
    return this.map.Texture;
  }

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.map = new HerbMap(gl);
    this.bladeProgram = CreateShaderProgram(gl, bladeVertexShader, fragmentShader);
    this.bladeUniforms = UniformsOf(gl, this.bladeProgram, [...placeUniformNames, ...lightUniformNames, 'u_plantBlades', 'u_variantBlades', 'u_variantRow', 'u_rows', 'u_cols', 'u_tall',
      'u_season', 'u_seasonKeys', ...BladeUniformNames]);
    Herbs.forEach((herb, s) => { this.Clear[s] = herb.clear; });
    this.levels.forEach((level, l) => {
      level.vao = CreateVertexArray(gl);
      gl.bindVertexArray(level.vao);
      level.cells = CreateBuffer(gl);
      gl.bindBuffer(gl.ARRAY_BUFFER, level.cells);
      gl.bufferData(gl.ARRAY_BUFFER, level.offsets.cells, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(5);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, CreateBuffer(gl));
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, GridIndices(Levels[l].rows, Levels[l].cols), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    });
  }

  /** Grows a species' variants on Verdant's worker (once). */
  private grow(s: number) {
    if (this.asked.has(s))
      return;
    this.asked.add(s);
    void (async () => {
      const herb = Herbs[s];
      const plants = await Promise.all(Array.from({ length: Variants }, (_, v) =>
        Verdant.Generate(WithSettings(Plants[herb.preset], { seed: 300 + s * 31 + v * 17, ...herb.settings }), {}, 1)));
      const sets = plants.map((plant) => {
        const set = plant.organSets.find((set): set is BladeOrganSet => set.kind === 'blade');
        if (!set)
          throw new Error(`${herb.preset}: no blades`);
        return set;
      });
      this.grown[s] = {
        organs: UploadBlades(this.gl, sets), sets, plantBlades: Math.max(...sets.map((set) => set.organCount)),
        seasonKeys: plants[0].seasonKeys, tall: Math.max(0.05, ...plants.map((plant) => plant.bounds.max[1])),
      };
    })().catch((e) => console.warn('Herbs:', e));
  }

  /** The player's spot on the chart, metres. */
  private static onChart(around: ReadonlyVec3, chart: Chart): [number, number] {
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, chart.Anchor);
    return [Radius * vec3.dot(fromCentre, chart.AxisX) / along, Radius * vec3.dot(fromCentre, chart.AxisZ) / along];
  }

  /**
   * Works out which plants stand in the cells come into reach (HerbMap),
   * and has Verdant grow the species among them: before the frame's
   * drawing begins. `trees`: the trees as placed (TreeCards).
   */
  Prepare(around: ReadonlyVec3, chart: Chart, trees: Trees) {
    if (HeightAboveGround(around) > MaxHeight)
      return;
    const [pu, pv] = HerbRenderer.onChart(around, chart);
    this.map.Update(pu, pv, chart, trees);
    this.map.Counts.forEach((count, s) => { if (count) this.grow(s); });
  }

  /**
   * Draws the plants round `around` (the player: world position, doubles), with the depth test on.
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: Chart, around: ReadonlyVec3, shipPosition: ReadonlyVec3, downdraft: number,
    dayNight: DayNight, logDepthFar: number, deltaTime: number, local: LocalLights) {
    this.TrianglesDrawn = 0;
    const height = HeightAboveGround(around);
    if (height > MaxHeight || height > HerbReach)
      return;
    const { gl } = this;
    this.time += deltaTime;
    const [pu, pv] = HerbRenderer.onChart(around, chart);
    gl.disable(gl.CULL_FACE);
    const u = this.bladeUniforms;
    gl.useProgram(this.bladeProgram);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    SetChartUniforms(gl, u as Record<string, WebGLUniformLocation>, eye, chart);
    chart.Heights?.Bind(u, 2);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.map.Texture);
    gl.uniform1i(u.u_herbs, 1);
    gl.uniform2f(u.u_playerCell, Math.round(pu / HerbSpacing), Math.round(pv / HerbSpacing));
    gl.uniform2f(u.u_levelUntil, Levels[0].until, Levels[1].until);
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform3f(u.u_shipFromCamera, shipPosition[0] - eye[0], shipPosition[1] - eye[1], shipPosition[2] - eye[2]);
    gl.uniform1f(u.u_downdraft, downdraft);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_wind, 0.6);
    gl.uniform2f(u.u_fade, HerbReach, OuterBand);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform1f(u.u_season, dayNight.Season);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
    gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
    gl.uniform3fv(u.u_moonDirection, dayNight.MoonDirection);
    gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
    local.Set(gl, u, dayNight.LightsExposure);
    this.grown.forEach((grown, s) => {
      if (!grown || !this.map.Counts[s])
        return;
      const blade = grown.sets[0].blade, counts = grown.sets.map((set) => set.organCount);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, grown.organs);
      gl.uniform1i(u.u_organs, 0);
      gl.uniform1i(u.u_species, s);
      gl.uniform1i(u.u_plantBlades, grown.plantBlades);
      gl.uniform2i(u.u_variantBlades, counts[0], counts[1]);
      gl.uniform2i(u.u_variantRow, 0, counts[0]);
      gl.uniform1f(u.u_tall, grown.tall);
      gl.uniform4fv(u.u_seasonKeys, grown.seasonKeys);
      // (Fleshy leaves let little light through.)
      gl.uniform1f(u.u_through, blade.thickness > 0 ? 0.25 : 1);
      SetBladeShape(gl, u, blade);
      this.levels.forEach((level, l) => {
        gl.uniform1i(u.u_level, l);
        gl.uniform1i(u.u_rows, Levels[l].rows);
        gl.uniform1i(u.u_cols, Levels[l].cols);
        const inner = l ? Levels[l - 1].until - LevelMargin : 0, outer = Math.min(HerbReach, Levels[l].until + LevelMargin);
        if (height > outer)
          return;
        const visible = FindVisibleSectors(this.visibleSectors, viewProjection, Math.max(0, inner), outer, around, eye, chart);
        gl.bindVertexArray(level.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, level.cells);
        // Runs of wedges on screen, each drawn from its place in the cells' buffer.
        const perWedge = level.offsets.counts;
        let first = 0;
        for (let sector = 0; sector < Sectors;) {
          if (!visible[sector]) {
            first += perWedge[sector++];
            continue;
          }
          let count = 0;
          while (sector < Sectors && visible[sector])
            count += perWedge[sector++];
          if (count) {
            gl.vertexAttribPointer(5, 2, gl.SHORT, false, 4, first * 4);
            gl.vertexAttribDivisor(5, grown.plantBlades);
            gl.drawElementsInstanced(gl.TRIANGLES, level.indexCount, gl.UNSIGNED_SHORT, 0, count * grown.plantBlades);
            this.TrianglesDrawn += count * grown.plantBlades * level.indexCount / 3;
          }
          first += count;
        }
      });
    });
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}

/** A rows × cols grid's triangles ((rows + 1) × cols vertices, row by row), as GrassRenderer's. */
function GridIndices(rows: number, cols: number) {
  const indices: number[] = [];
  for (let s = 0; s < rows; s++)
    for (let c = 0; c + 1 < cols; c++) {
      const a = s * cols + c, b = a + cols;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return Uint16Array.from(indices);
}
