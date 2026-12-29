import { DisplayGLSL } from "../Display";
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
import type { BladeOrganSet, FrondOrganSet, MeshStream } from "../../verdant/package/Verdant";
import Verdant, { WithSettings, type Plant } from "../../verdant/VerdantGenerator";
import { DecodeInstances, InstanceFloats } from "../../verdant/Instances";
import { BendGLSL } from "../trees/TreeTypes";
import { cellHash } from "../trees/Woods";
import { LeafLitter, Settings } from "../Settings";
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
 * - A fern's fronds are Verdant's FrondOrganSets, built in the vertex
 *   shader too (as Verdant's page builds them): each pinna a blade off
 *   the rachis, the stipe and rachis tubes; coarser further off, and past
 *   that each frond one blade of its outline (FrondLevels).
 * - Their flowers, fruit and stalks are Verdant's too: each flower or
 *   fruit a copy of a template's mesh, placed by its copy's numbers (a row
 *   of a texture: where on the plant, its axes, bend and sway), and each
 *   stalk a mesh of the plant's own; drawn at Verdant's coarser levels
 *   further off. They come and go with the season by Verdant's timelines
 *   (each flower's own: when it opens and when it's over; a fruit's when
 *   it sets, ripens and falls), worked out in the vertex shader, so they
 *   follow the season as it moves with nothing built again.
 *
 * Each plant (a species' variant) is drawn for its own cells only: the
 * cells in reach are sorted by the plant the map has in them (a short
 * list a level of detail, made again as the player crosses a cell or the
 * map changes), so nothing is drawn for a cell and then left out.
 */

/** Plants grown of each species (different seeds), a cell taking one by its own number. */
const Variants = 2;
/** The blades' detail by distance, as the grass's (GrassRenderer's Levels). */
const Levels = [
  { until: 5, rows: 10, cols: 3 },
  { until: 14, rows: 4, cols: 2 },
  { until: Infinity, rows: 2, cols: 2 },
];
/** A template of rows (Verdant's Template.lodRows; 0: all its rows) at each of Levels. */
const LevelRows = [0, 8, 4];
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
uniform int u_plantBlades;          // instances a plant: the variant's blades
uniform int u_bladeRow;             // the variant's first row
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
  // The blade (this plant's gl_InstanceID % u_plantBlades), and the vertex's row and column on its grid.
  int blade = gl_InstanceID % u_plantBlades;
  organRow = u_bladeRow;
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

/** Which of its species' variants a cell's plant is: cellHash with this salt. */
const VariantSalt = 9;

/** Floats a vertex of a part's mesh: position 3, normal 3, three colour keys 9, ambient occlusion 1, wind 3, timeline 4, growth origin 3. */
const PartFloats = 26;
/** Texels (4 floats each) a copy of a part: where on the plant and its colour scale; its X axis and ambient occlusion; Y and sway; Z and flutter; bend and phase; timeline. */
const CopyTexels = 6;

// A plant's flowers, fruit and stalks: a mesh (a template's level, or the
// plant's own), drawn once for each of its copies on each plant.
const partVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_normal;
layout (location = 2) in vec3 a_color;
layout (location = 3) in vec3 a_color2;
layout (location = 4) in vec3 a_color3;
layout (location = 6) in vec4 a_more;       // ambient occlusion; wind (sway, flutter, phase)
layout (location = 7) in vec4 a_timeline;   // the vertex's own times (a mesh of the plant's own)
layout (location = 8) in vec3 a_origin;     // ... and where it grows from
uniform highp sampler2D u_copies;   // each copy's numbers, ${CopyTexels} texels a copy, a row a copy
uniform int u_copyRow;              // this part's first copy's row
uniform int u_copyCount;            // instances a plant: its copies
uniform int u_keys;                 // its colours: 0 one; 1 unripe to ripe (a fruit); 2 spring, summer and autumn (a leaf)
uniform bool u_ownTimes;            // a mesh of the plant's own: each vertex's times and origin; else each copy's
uniform bool u_fruit;               // its times are a fruit's (set, full size, ripe, falls); else an organ's (appears, full, goes, gone)
uniform float u_normalUp;           // how far its normals lean to the plant's up (Verdant's InstanceSet.normalUp)
uniform float u_tall;               // the species' height, metres

out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out vec3 v_fromCamera;
out float v_height;

${placeGLSL}
${SeasonColourGLSL}
${BendGLSL}

void main() {
  Plant plant;
  if (!plantHere(plant)) {
    leaveOut();
    return;
  }
  int row = u_copyRow + gl_InstanceID % u_copyCount;
  vec4 c0 = texelFetch(u_copies, ivec2(0, row), 0), c1 = texelFetch(u_copies, ivec2(1, row), 0), c2 = texelFetch(u_copies, ivec2(2, row), 0),
    c3 = texelFetch(u_copies, ivec2(3, row), 0), c4 = texelFetch(u_copies, ivec2(4, row), 0);
  // Its size and ripeness in the season (Verdant's timelines: see InstanceSet.timeline).
  vec4 t = u_ownTimes ? a_timeline : texelFetch(u_copies, ivec2(5, row), 0);
  float size = u_fruit ? (u_season >= t.w ? 0.0 : seasonRamp(t.x, t.y)) : (u_season < t.z ? seasonRamp(t.x, t.y) : 1.0 - seasonRamp(t.z, t.w));
  if (size <= 0.0) {
    leaveOut();
    return;
  }
  vec3 p, n, wind;
  float ao = a_more.x, scale = 1.0;
  if (u_ownTimes) {
    p = a_origin + (a_position - a_origin) * size;
    n = a_normal;
    wind = a_more.yzw;
  } else {
    // (Bent, then placed: Verdant's InstanceSet.)
    vec3 q = bend(a_position, c4.xyz) * size;
    p = c0.xyz + c1.xyz * q.x + c2.xyz * q.y + c3.xyz * q.z;
    n = normalize(c1.xyz * a_normal.x + c2.xyz * a_normal.y + c3.xyz * a_normal.z);
    wind = vec3(c2.w, min(1.0, a_more.z + c3.w), c4.w);
    ao *= c1.w;
    scale = c0.w;
  }
  n = normalize(mix(n, vec3(0.0, 1.0, 0.0), u_normalUp));
  vec3 world = plantPoint(plant, p, swayed(p, wind), wind.z);
  v_normal = plant.tx * n.x + plant.up * n.y + plant.tz * n.z;
  v_color = min((u_keys == 2 ? seasonColour(a_color, a_color2, a_color3) : u_keys == 1 ? mix(a_color, a_color2, seasonRamp(t.x, t.z)) : a_color) * scale, vec3(1.0));
  v_ao = clamp(ao, 0.22, 1.0);
  v_height = clamp(p.y / u_tall, 0.0, 1.0);
  v_fromCamera = world;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

/** Texels (4 floats each) a frond's numbers (Verdant's FrondOrganSet.organs: 40 floats); its random draws follow them in its row. */
const FrondTexels = 10;
/**
 * A frond per level of detail (Levels): each pinna a grid of `rows` x `cols`
 * with the stipe and rachis tubes of `sides` sides (0: none: a few
 * millimetres thick, they're under a pixel beyond a few metres), a ring
 * every `stride` of the rachis's segments; or, far off, the whole frond as one
 * blade of its outline.
 */
const FrondLevels = [{ outline: false, rows: 3, cols: 3, sides: 3, stride: 2 }, { outline: false, rows: 2, cols: 2, sides: 0, stride: 1 }, { outline: true, rows: 3, cols: 2, sides: 0, stride: 1 }];

// A fern's fronds: Verdant's FrondOrganSets, built here as its page's shader
// (VS_FROND) builds them, at the plant's age: the rachis walked out from the
// frond's base, each pinna a blade (bladeVertex) leaving it, and the stipe
// and rachis as tubes. An instance a frond; the vertex by gl_VertexID: the
// pinnae's grids (pair by pair, the left then the right), then the stipe's
// rings, then the rachis's.
/** Texels a vertex in the built fronds' textures (frondBuiltFragmentShader), one above the other. */
const FrondBuiltTexels = 5;

// A frond's vertex, as Verdant's frondMesh builds it (shared by the fronds'
// vertex shader and the pass that builds them once: frondBuiltFragmentShader).
const FrondGLSL = `
uniform highp sampler2D u_fronds;   // each frond's numbers (${FrondTexels} texels) and then its draws, a row a frond
uniform bool u_outline;             // the frond as one blade (FrondLevels)
uniform int u_rows, u_cols;         // a pinna's grid (or the outline's)
uniform int u_sides, u_stride;      // the tubes' sides, and the rachis's segments a ring
uniform int u_pairs, u_segments, u_stipeEnd;
uniform float u_pinnaLength, u_pinnaAngle, u_sweep, u_droop, u_circinate, u_rachisRadius, u_aspect, u_stipe;
uniform vec3 u_stipeColor;
${BladeGLSL}

int frondRow;
vec4 frond(int j) { return texelFetch(u_fronds, ivec2(j, frondRow), 0); }
float draw(int i) { return frond(${FrondTexels} + i / 4)[i % 4]; }
// One segment of the rachis (Verdant's frondMesh): bent, stepped, kept above the ground.
void rachisStep(int segment, inout vec3 p, inout vec3 d, inout vec3 side, inout vec3 up, float arch, float age, float coil, float du, float ds) {
  float u = (float(segment) + 0.5) * du;
  float bend = arch * age * du - coil * pow(u, 2.2) * du * 3.0 + u_gravity * u_sag * 0.35 * ds * age;
  vec3 nd = nrm(d + up * (-bend));
  side = nrm(perp(side, nd)); up = nrm(cross(side, nd)); d = nd;
  p += d * ds;
  float h = dot(p, u_plantUp);
  if (h < u_floor) p += u_plantUp * (u_floor - h);
}

// The frond's (frondRow's) vertex: the pinnae's grids (pair by pair, the left then the right), then the stipe's rings,
// then the rachis's; in the plant's frame, with its colour keys, its wind (sway, flutter, phase) and the shade on it.
// False if there's nothing of it (a pinna too small to draw).
bool frondVertex(int vertex, out vec3 position, out vec3 normal, out vec3 spring, out vec3 summer, out vec3 autumn, out vec3 wind, out float ao) {
  position = vec3(0.0); normal = vec3(0.0, 1.0, 0.0); spring = vec3(0.0); summer = vec3(0.0); autumn = vec3(0.0); wind = vec3(0.0); ao = 1.0;
  vec4 r0 = frond(0), r1 = frond(1), r2 = frond(2), r3 = frond(3), r4 = frond(4), r5 = frond(5), r7 = frond(7), r8 = frond(8), r9 = frond(9);
  // (each input a + b x, at x = 1)
  vec3 base = r0.xyz + vec3(r0.w, r1.xy);
  float size = r3.x + r3.y, arch = r3.z, frondTint = r3.w, age = r5.x;
  wind = r4.xyz;
  vec3 k1 = r7.xyz, k2 = vec3(r7.w, r8.xy), k3 = vec3(r8.zw, r9.x);
  // (A young frond is still coiled: a crozier.)
  float coil = (1.0 - age) * u_circinate, pinnaShare = u_pinnaLength * pow(age, 1.5);
  float du = 1.0 / float(u_segments), ds = size * du, span = max(0.05, 1.0 - u_stipe);
  vec3 p = base, d = nrm(vec3(r1.zw, r2.x));
  vec3 side = -nrm(perp(r2.yzw, d));
  vec3 up = nrm(cross(side, d));
  int grid = (u_rows + 1) * u_cols, part = vertex / grid;
  if (u_outline) {
    // Far off: one blade, the bare stipe its stalk, narrower than the pinnae reach (they've gaps between them).
    if (size * pinnaShare < 0.006) {
      return false;
    }
    float along;
    bladeVertex(base, d, r2.yzw, size, size * pinnaShare * 0.6, arch * age, 0.0, 0.0, u_stipe, 0.0, frondTint, k1, k2, k3,
      u_rows, u_cols, vertex / u_cols, vertex % u_cols, position, normal, spring, summer, autumn, along);
    wind.y = clamp(wind.y + along * 0.5, 0.0, 1.0);
  } else if (part < u_pairs * 2) {
    // A pinna: the rachis walked to the segment it leaves from (the first whose end passes it), then its blade.
    int pair = part / 2, local = vertex - part * grid, segment = 0;
    float which = part % 2 == 0 ? -1.0 : 1.0, pu = (float(pair) + 0.5) / float(u_pairs);
    while (segment < u_segments && !(pu < (float(segment + 1) * du - u_stipe) / span)) {
      rachisStep(segment, p, d, side, up, arch, age, coil, du, ds);
      segment++;
    }
    float pinna = size * pinnaShare * sin(pow(pu, 0.65) * PI);
    if (pinna < 0.006) {
      return false;
    }
    float angle = radians(u_pinnaAngle) - radians(u_sweep) * clamp((pu - 0.55) / 0.45, 0.0, 1.0), droop = radians(u_droop);
    float tint = frondTint * (1.0 + 0.06 * (draw(pair * 3) * 2.0 - 1.0));
    vec3 out_ = nrm(side * (which * sin(angle)) + d * cos(angle));
    out_ = nrm(out_ * cos(droop) - up * sin(droop));
    float along;
    bladeVertex(p, out_, nrm(cross(up, out_)), pinna, pinna * u_aspect * 0.5, arch * 0.35, 0.0, 0.0, 0.0, draw(pair * 3 + (which < 0.0 ? 1 : 2)) * 2.0 * PI, tint, k1, k2, k3,
      u_rows, u_cols, local / u_cols, local % u_cols, position, normal, spring, summer, autumn, along);
    wind.y = clamp(wind.y + along * 0.5, 0.0, 1.0);
  } else {
    // The stipe's tube (the rachis's points 0 to u_stipeEnd), then the rachis's (from there to its tip).
    int ringVertices = u_sides + 1, local = vertex - u_pairs * 2 * grid;
    int stipeRings = u_stipeEnd > 0 ? (u_stipeEnd + u_stride - 1) / u_stride + 1 : 0;
    bool stipe = local < stipeRings * ringVertices;
    if (!stipe)
      local -= stipeRings * ringVertices;
    int first = stipe ? 0 : u_stipeEnd, last = (stipe ? u_stipeEnd : u_segments) - first;
    int at = min(local / ringVertices * u_stride, last);
    for (int i = 0; i < first + at; i++)
      rachisStep(i, p, d, side, up, arch, age, coil, du, ds);
    float t = float(at) / float(last), r0_ = max(0.0015, size * u_rachisRadius);
    float radius = stipe ? mix(r0_ * 1.15, r0_, t) : mix(r0_, r0_ * 0.35, t);
    float turn = float(local % ringVertices) / float(u_sides) * 2.0 * PI;
    normal = side * cos(turn) + up * sin(turn);
    position = p + normal * radius;
    spring = k1 * 0.8; summer = k2 * 0.8; autumn = k3 * 0.8;
    if (stipe) {
      spring = mix(spring, u_stipeColor, 0.6); summer = mix(summer, u_stipeColor, 0.6); autumn = mix(autumn, u_stipeColor, 0.6);
    }
    wind.y *= t;
  }
  ao = clamp(r4.w, 0.22, 1.0);
  return true;
}
`;

/**
 * The fronds as built, once: each vertex of every frond of a species (a
 * column a vertex, FrondBuiltTexels rows a frond), all that frondVertex
 * comes to (the walk along the rachis to the vertex's pinna, then along
 * the pinna's blade). The fronds' vertex shader reads these instead of
 * walking them again for every vertex, every frame; a texture for each
 * level of detail (FrondLevels).
 */
const frondBuiltFragmentShader = `#version 300 es
precision highp float;
precision highp int;
out vec4 outBuilt;
${FrondGLSL}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  frondRow = at.y / ${FrondBuiltTexels};
  int part = at.y - frondRow * ${FrondBuiltTexels};
  vec3 position, normal, spring, summer, autumn, wind; float ao;
  bool there = frondVertex(at.x, position, normal, spring, summer, autumn, wind, ao);
  outBuilt = part == 0 ? vec4(position, there ? 0.0 : 1.0) : part == 1 ? vec4(normal, ao)
    : part == 2 ? vec4(spring, wind.x) : part == 3 ? vec4(summer, wind.y) : vec4(autumn, wind.z);
}`;

const fullScreenVertexShader = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const frondVertexShader = `#version 300 es
precision highp float;
precision highp int;
uniform int u_plantFronds;          // instances a plant: the variant's fronds
uniform int u_frondRow;             // the variant's first row
uniform float u_tall;               // the species' height, metres
uniform highp sampler2D u_built;    // the fronds as built, for this level (frondBuiltFragmentShader), if they're there
uniform bool u_builtReady;

out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out vec3 v_fromCamera;
out float v_height;

${placeGLSL}
${SeasonColourGLSL}
${FrondGLSL}

void main() {
  Plant plant;
  if (!plantHere(plant)) {
    leaveOut();
    return;
  }
  frondRow = u_frondRow + gl_InstanceID % u_plantFronds;
  vec3 position, normal, spring, summer, autumn, wind; float ao;
  if (u_builtReady) {
    ivec2 at = ivec2(gl_VertexID, frondRow * ${FrondBuiltTexels});
    vec4 b0 = texelFetch(u_built, at, 0), b1 = texelFetch(u_built, at + ivec2(0, 1), 0), b2 = texelFetch(u_built, at + ivec2(0, 2), 0),
      b3 = texelFetch(u_built, at + ivec2(0, 3), 0), b4 = texelFetch(u_built, at + ivec2(0, 4), 0);
    if (b0.w > 0.5) {
      leaveOut();
      return;
    }
    position = b0.xyz; normal = b1.xyz; ao = b1.w;
    spring = b2.rgb; summer = b3.rgb; autumn = b4.rgb;
    wind = vec3(b2.w, b3.w, b4.w);
  } else if (!frondVertex(gl_VertexID, position, normal, spring, summer, autumn, wind, ao)) {
    leaveOut();
    return;
  }
  vec3 world = plantPoint(plant, position, swayed(position, wind), wind.z);
  v_normal = plant.tx * normal.x + plant.up * normal.y + plant.tz * normal.z;
  v_color = seasonColour(spring, summer, autumn) * (0.9 + 0.2 * cellHash(plant.id, 5));
  v_ao = ao;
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
${DisplayGLSL}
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
  vec3 light = u_ambient * (0.45 + 0.55 * v_ao) + u_sunColor * direct + u_sunColor * vec3(1.05, 1.1, 0.6) * through
    + u_moonColor * max(dot(n, -u_moonDirection), 0.0) * 0.5;
  if (u_engineLight.r > 0.0)
    light += engineLightBothSides(v_fromCamera, n);
  outColor = vec4(display(albedo(v_color * mix(0.7, 1.0, v_height)) * light), 1.0);
}`;
const lightUniformNames = ['u_toSun', 'u_sunColor', 'u_ambient', 'u_scotopic', 'u_moonDirection', 'u_moonColor', 'u_through', ...LocalLightsUniforms];

/** A species as grown: its variants' blades, and their flowers, fruit and stalks. */
interface Grown {
  /** Its blades' numbers (each variant's rows after the last's), or null with none; a variant's set is null if it has none. */
  organs: WebGLTexture | null;
  sets: (BladeOrganSet | null)[];
  plantBlades: number;
  fronds: Fronds | null;
  seasonKeys: readonly number[];
  tall: number;
  /** Every part's copies' numbers (CopyTexels a row), or null with no parts. */
  copies: WebGLTexture | null;
  parts: Part[];
}

/** A species' fronds: every variant's, a row of `rows` each (FrondTexels, then its draws). */
interface Fronds {
  rows: WebGLTexture;
  /** Fronds a variant. */
  counts: number[];
  set: FrondOrganSet;
  /** Per level of detail (FrondLevels): a frond's triangles, and how many vertices they're of. */
  levels: { vao: WebGLVertexArrayObject, indexCount: number, vertexCount: number }[];
  /** The fronds as built (frondBuiltFragmentShader), a texture for each level; null until built (or without float render targets). */
  built: WebGLTexture[] | null;
}

/** A part of a plant drawn as a mesh: a template's (a flower, a fruit) with its copies on the plant, or a mesh of the plant's own (a stalk). */
interface Part {
  variant: number;
  /** Per level of detail (Levels): its mesh there, with the level's cells. */
  levels: { vao: WebGLVertexArrayObject, indexCount: number }[];
  copyRow: number;
  copyCount: number;
  keys: 0 | 1 | 2;
  ownTimes: boolean;
  fruit: boolean;
  normalUp: number;
}

interface Chart { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights }

export default class HerbRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly bladeProgram: WebGLProgram;
  private readonly bladeUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly frondProgram: WebGLProgram;
  private readonly frondUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly partProgram: WebGLProgram;
  private readonly partUniforms: Record<string, WebGLUniformLocation | null>;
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
    vao: null as WebGLVertexArrayObject | null,
    indexCount: GridIndices(level.rows, level.cols).length,
  }));
  private readonly visibleSectors = new Uint8Array(Sectors);
  /**
   * The cells each species' each variant stands in, per level of detail: of
   * the level's cells (and in their order: wedge by wedge), those the map
   * has that plant in, with how many in each wedge. So a plant's leaves and
   * flowers are drawn for its own cells only. Made again (standIn) when
   * the player's cell or the map changes.
   */
  private readonly stands = Herbs.map(() => [...Array(Variants)].map(() => this.levels.map((level) => (
    { cells: new Int16Array(level.offsets.cells.length), counts: new Int32Array(Sectors), total: 0, buffer: null as WebGLBuffer | null }))));
  private standsFor = '';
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
    this.bladeUniforms = UniformsOf(gl, this.bladeProgram, [...placeUniformNames, ...lightUniformNames, 'u_plantBlades', 'u_bladeRow', 'u_rows', 'u_cols', 'u_tall',
      'u_season', 'u_seasonKeys', ...BladeUniformNames]);
    this.floatTargets = !!gl.getExtension('EXT_color_buffer_float');
    this.frondProgram = CreateShaderProgram(gl, frondVertexShader, fragmentShader);
    this.frondUniforms = UniformsOf(gl, this.frondProgram, [...placeUniformNames, ...lightUniformNames, 'u_fronds', 'u_plantFronds', 'u_frondRow', 'u_outline', 'u_rows', 'u_cols', 'u_sides',
      'u_stride', 'u_pairs', 'u_segments', 'u_stipeEnd', 'u_pinnaLength', 'u_pinnaAngle', 'u_sweep', 'u_droop', 'u_circinate', 'u_rachisRadius', 'u_aspect', 'u_stipe', 'u_stipeColor', 'u_tall',
      'u_built', 'u_builtReady', 'u_season', 'u_seasonKeys', ...BladeUniformNames.filter((name) => name !== 'u_organs')]);
    this.partProgram = CreateShaderProgram(gl, partVertexShader, fragmentShader);
    this.partUniforms = UniformsOf(gl, this.partProgram, [...placeUniformNames, ...lightUniformNames, 'u_copies', 'u_copyRow', 'u_copyCount', 'u_keys', 'u_ownTimes', 'u_fruit',
      'u_normalUp', 'u_tall', 'u_season', 'u_seasonKeys']);
    Herbs.forEach((herb, s) => { this.Clear[s] = herb.clear; });
    this.levels.forEach((level, l) => {
      level.vao = CreateVertexArray(gl);
      gl.bindVertexArray(level.vao);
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
        Verdant.Generate(WithSettings(Plants[herb.preset], { seed: 300 + s * 31 + v * 17, ...herb.settings }), 1)));
      const sets = plants.map((plant) => plant.organSets.find((set): set is BladeOrganSet => set.kind === 'blade') ?? null);
      const held = sets.filter((set): set is BladeOrganSet => !!set);
      this.grown[s] = {
        organs: held.length ? UploadBlades(this.gl, held) : null, sets, plantBlades: Math.max(0, ...held.map((set) => set.organCount)),
        fronds: this.uploadFronds(plants),
        seasonKeys: plants[0].seasonKeys, tall: Math.max(0.05, ...plants.map((plant) => plant.bounds.max[1])),
        ...this.uploadParts(plants),
      };
    })().catch((e) => console.warn('Herbs:', e));
  }

  /**
   * The plants' (a species' variants') fronds: every frond's numbers and
   * draws a row of a texture, and a frond's triangles at each level of
   * detail. (Verdant gives a plant's fronds in several sets, by the pinnae
   * each has grown; here every frond has all its pinnae's vertices, and
   * the shader leaves out those not grown yet, by Verdant's own rule.)
   * Null with no fronds, or with twice-divided ones (not drawn).
   */
  private uploadFronds(plants: Plant[]): Fronds | null {
    const { gl } = this;
    const perPlant = plants.map((plant) => plant.organSets.filter((set): set is FrondOrganSet => set.kind === 'frond' && set.organCount > 0));
    const set = perPlant.flat()[0];
    if (!set || set.frond.bipinnate)
      return null;
    const width = FrondTexels + Math.ceil(set.drawCount / 4), counts = perPlant.map((sets) => sets.reduce((n, set) => n + set.organCount, 0));
    const texels = new Float32Array(counts.reduce((a, b) => a + b, 0) * width * 4);
    let row = 0;
    for (const sets of perPlant)
      for (const each of sets)
        for (let o = 0; o < each.organCount; o++, row++) {
          texels.set(each.organs.subarray(o * 40, o * 40 + 40), row * width * 4);
          texels.set(each.draws.subarray(o * each.drawCount, (o + 1) * each.drawCount), (row * width + FrondTexels) * 4);
        }
    const rows = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, rows);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, row, 0, gl.RGBA, gl.FLOAT, texels);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const { pairs, segments, stipeEnd } = set.frond;
    const levels = FrondLevels.map((level) => {
      const indices: number[] = [];
      const grid = (first: number, gridRows: number, cols: number) => {
        for (let r = 0; r < gridRows; r++)
          for (let c = 0; c < cols - 1; c++) {
            const a = first + r * cols + c, b = a + cols;
            indices.push(a, a + 1, b, a + 1, b + 1, b);
          }
        return first + (gridRows + 1) * cols;
      };
      let next = 0;
      for (let k = 0; k < (level.outline ? 1 : pairs * 2); k++)
        next = grid(next, level.rows, level.cols);
      if (level.sides)
        // (As the shader counts the rings: one every `stride` segments, and the last.)
        for (const span of [stipeEnd, segments - stipeEnd])
          if (span > 0)
            next = grid(next, Math.ceil(span / level.stride), level.sides + 1);
      const vao = CreateVertexArray(gl);
      gl.bindVertexArray(vao);
      gl.enableVertexAttribArray(5);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, CreateBuffer(gl));
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(indices), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, indexCount: indices.length, vertexCount: next };
    });
    return { rows, counts, set, levels, built: null };
  }

  /**
   * The plants' (a species' variants') flowers, fruit and stalks as Parts:
   * each template's meshes (one a part of it, at each level of detail) with
   * its copies on the plant, and each of the plant's own meshes (Verdant's
   * recorded organ sets, as they stand: RecordedMeshes) as one copy.
   */
  private uploadParts(plants: Plant[]): { copies: WebGLTexture | null, parts: Part[] } {
    const { gl } = this;
    const rows: number[] = [], parts: Part[] = [];
    // A mesh's vertices (PartFloats each) and triangles into a vertex array with each level's cells.
    const meshes = new Map<MeshStream, { vertices: WebGLBuffer, indices: WebGLBuffer, indexCount: number }>();
    const upload = (mesh: MeshStream) => {
      let held = meshes.get(mesh);
      if (!held) {
        const data = new Float32Array(mesh.vertexCount * PartFloats);
        for (let v = 0; v < mesh.vertexCount; v++) {
          const o = v * PartFloats;
          data.set(mesh.position.subarray(v * 3, v * 3 + 3), o);
          data.set(mesh.normal.subarray(v * 3, v * 3 + 3), o + 3);
          const colour = mesh.color?.subarray(v * 3, v * 3 + 3) ?? [0.3, 0.3, 0.3];
          data.set(colour, o + 6);
          data.set(mesh.color2?.subarray(v * 3, v * 3 + 3) ?? colour, o + 9);
          data.set(mesh.color3?.subarray(v * 3, v * 3 + 3) ?? colour, o + 12);
          data[o + 15] = mesh.ao ? mesh.ao[v] : 1;
          if (mesh.wind)
            data.set(mesh.wind.subarray(v * 3, v * 3 + 3), o + 16);
          // (No times of its own: there all year.)
          data.set(mesh.timeline?.subarray(v * 4, v * 4 + 4) ?? [-2, -2, 3, 3], o + 19);
          data.set(mesh.origin?.subarray(v * 3, v * 3 + 3) ?? mesh.position.subarray(v * 3, v * 3 + 3), o + 23);
        }
        const vertices = CreateBuffer(gl), indices = CreateBuffer(gl);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
        held = { vertices, indices, indexCount: mesh.index.length };
        meshes.set(mesh, held);
      }
      const vao = CreateVertexArray(gl);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, held.vertices);
      [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9], [4, 3, 12], [6, 4, 15], [7, 4, 19], [8, 3, 23]].forEach(([location, size, offset]) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, PartFloats * 4, offset * 4);
      });
      gl.enableVertexAttribArray(5);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, held.indices);
      gl.bindVertexArray(null);
      return { vao, indexCount: held.indexCount };
    };
    // (A level a template hasn't: the next finer it has. A template of rows, a blade:
    // its full shape, then its levels of 8 and 4 rows, wherever Verdant lists them.)
    const levelsOf = (lods: (MeshStream | null)[], lodRows?: number[]) => Levels.map((_, l) => {
      const wanted = lodRows ? (l ? Math.max(0, lodRows.findLastIndex((rows) => rows >= LevelRows[l])) : 0) : l;
      for (let k = Math.min(wanted, lods.length - 1); k >= 0; k--)
        if (lods[k]?.vertexCount)
          return upload(lods[k]!);
      return null;
    });
    plants.forEach((plant, variant) => {
      for (const { material, mesh } of plant.recordedMeshes) {
        const level = upload(mesh);
        parts.push({ variant, levels: Levels.map(() => level), copyRow: rows.length / (CopyTexels * 4), copyCount: 1, keys: material === 'leaves' && mesh.color3 ? 2 : 0, ownTimes: true, fruit: false, normalUp: 0 });
        rows.push(...new Array<number>(CopyTexels * 4).fill(0));
      }
      for (const set of plant.instanceSets) {
        // (Verdant's litter, the fallen leaves and fruit on the ground, only with Settings.LeafLitter: see the trees' TreeWorker.)
        if (set.litter && !LeafLitter)
          continue;
        const template = plant.templates.get(set.template)!;
        const { instances, timeline } = DecodeInstances(set);
        const copyRow = rows.length / (CopyTexels * 4);
        for (let i = 0; i < set.count; i++) {
          const c = instances.subarray(i * InstanceFloats, (i + 1) * InstanceFloats);
          rows.push(c[0], c[1], c[2], c[16], c[3], c[4], c[5], c[18], c[6], c[7], c[8], c[19], c[9], c[10], c[11], c[20], c[12], c[13], c[14], c[21],
            ...(timeline ? timeline.subarray(i * 4, i * 4 + 4) : [-2, -2, 3, 3]));
        }
        for (const part of template.parts) {
          const levels = levelsOf(part.lods, template.lodKind === 'rows' ? template.lodRows : undefined);
          if (levels.every((level) => level))
            parts.push({ variant, levels: levels as Part['levels'], copyRow, copyCount: set.count, keys: template.kind === 'fruit' ? 1 : part.lods[0]?.color3 ? 2 : 0,
              ownTimes: false, fruit: template.timeline === 'fruit', normalUp: set.normalUp });
        }
      }
    });
    if (!parts.length)
      return { copies: null, parts };
    const copies = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, copies);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, CopyTexels, rows.length / (CopyTexels * 4), 0, gl.RGBA, gl.FLOAT, Float32Array.from(rows));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { copies, parts };
  }

  /** Sorts the cells round the player's (ci, cj) into `stands`, if the cell or the map has changed. */
  private standIn(ci: number, cj: number) {
    const key = `${ci} ${cj} ${this.map.Changes}`;
    if (key === this.standsFor)
      return;
    this.standsFor = key;
    const { gl } = this;
    for (const variants of this.stands)
      for (const levels of variants)
        for (const stand of levels) {
          stand.counts.fill(0);
          stand.total = 0;
        }
    this.levels.forEach(({ offsets }, l) => {
      for (let k = 0; k < offsets.sectors.length; k++) {
        const di = offsets.cells[k * 2], dj = offsets.cells[k * 2 + 1];
        const s = this.map.SpeciesAt(ci + di, cj + dj);
        if (s < 0)
          continue;
        const stand = this.stands[s][Math.min(Variants - 1, Math.floor(cellHash(ci + di, cj + dj, VariantSalt) * Variants))][l];
        stand.cells[stand.total * 2] = di;
        stand.cells[stand.total * 2 + 1] = dj;
        stand.total++;
        stand.counts[offsets.sectors[k]]++;
      }
    });
    for (const variants of this.stands)
      for (const levels of variants)
        for (const stand of levels)
          if (stand.total) {
            if (!stand.buffer) {
              stand.buffer = CreateBuffer(gl);
              gl.bindBuffer(gl.ARRAY_BUFFER, stand.buffer);
              gl.bufferData(gl.ARRAY_BUFFER, stand.cells.byteLength, gl.DYNAMIC_DRAW);
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, stand.buffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, stand.cells, 0, stand.total * 2);
          }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** The player's spot on the chart, metres. */
  private static onChart(around: ReadonlyVec3, chart: Chart): [number, number] {
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, chart.Anchor);
    return [Radius * vec3.dot(fromCentre, chart.AxisX) / along, Radius * vec3.dot(fromCentre, chart.AxisZ) / along];
  }

  /** Sets FrondGLSL's shape uniforms for a species' fronds. */
  private setFrondShape(u: Record<string, WebGLUniformLocation | null>, fronds: Fronds) {
    const { gl } = this, shape = fronds.set.frond;
    SetBladeShape(gl, u, fronds.set.blade);
    gl.uniform1i(u.u_pairs, shape.pairs);
    gl.uniform1i(u.u_segments, shape.segments);
    gl.uniform1i(u.u_stipeEnd, shape.stipeEnd);
    gl.uniform1f(u.u_pinnaLength, shape.pinnaLength);
    gl.uniform1f(u.u_pinnaAngle, shape.angleDeg);
    gl.uniform1f(u.u_sweep, shape.apexSweepDeg);
    gl.uniform1f(u.u_droop, shape.droopDeg);
    gl.uniform1f(u.u_circinate, shape.circinateCoil);
    gl.uniform1f(u.u_rachisRadius, shape.rachisRadius);
    gl.uniform1f(u.u_aspect, shape.aspect);
    gl.uniform1f(u.u_stipe, shape.stipe);
    gl.uniform3fv(u.u_stipeColor, shape.stipeColor);
  }

  /** Builds a species' fronds (Fronds.built), once they're grown: from Prepare, before the frame's drawing. */
  private buildFronds(fronds: Fronds) {
    const { gl } = this;
    const frondRows = fronds.counts.reduce((a, b) => a + b, 0), most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (fronds.built || !this.floatTargets || frondRows * FrondBuiltTexels > most || fronds.levels.some((level) => level.vertexCount > most))
      return;
    const program = CreateShaderProgram(gl, fullScreenVertexShader, frondBuiltFragmentShader);
    const u = UniformsOf(gl, program, ['u_fronds', 'u_outline', 'u_rows', 'u_cols', 'u_sides', 'u_stride', 'u_pairs', 'u_segments', 'u_stipeEnd', 'u_pinnaLength', 'u_pinnaAngle',
      'u_sweep', 'u_droop', 'u_circinate', 'u_rachisRadius', 'u_aspect', 'u_stipe', 'u_stipeColor', ...BladeUniformNames.filter((name) => name !== 'u_organs')]);
    const framebuffer = gl.createFramebuffer()!, array = CreateVertexArray(gl);
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST), depth = gl.isEnabled(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindVertexArray(array);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fronds.rows);
    gl.uniform1i(u.u_fronds, 0);
    this.setFrondShape(u, fronds);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    fronds.built = fronds.levels.map((level, l) => {
      const { outline, rows, cols, sides, stride } = FrondLevels[l];
      const texture = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, level.vertexCount, frondRows * FrondBuiltTexels);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.viewport(0, 0, level.vertexCount, frondRows * FrondBuiltTexels);
      gl.uniform1i(u.u_outline, outline ? 1 : 0);
      gl.uniform1i(u.u_rows, rows);
      gl.uniform1i(u.u_cols, cols);
      gl.uniform1i(u.u_sides, Math.max(1, sides));
      gl.uniform1i(u.u_stride, stride);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return texture;
    });
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteProgram(program);
    gl.bindVertexArray(null);
    gl.deleteVertexArray(array);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend)
      gl.enable(gl.BLEND);
    if (scissor)
      gl.enable(gl.SCISSOR_TEST);
    if (depth)
      gl.enable(gl.DEPTH_TEST);
  }
  /** Whether float textures can be drawn into (for buildFronds). */
  private readonly floatTargets: boolean;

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
    for (const grown of this.grown)
      if (grown?.fronds && !grown.fronds.built)
        this.buildFronds(grown.fronds);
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
    this.standIn(Math.round(pu / HerbSpacing), Math.round(pv / HerbSpacing));
    gl.disable(gl.CULL_FACE);
    // What both programs share: the view, the chart, the map, the light.
    const shared = (program: WebGLProgram, u: Record<string, WebGLUniformLocation | null>) => {
      gl.useProgram(program);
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
      gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
      gl.uniform3fv(u.u_moonDirection, dayNight.MoonDirection);
      gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
      local.Set(gl, u, dayNight.Exposure / Math.PI);
    };
    // A level's cells in view, drawn `perPlant` instances each: runs of wedges on screen, each from its place in the cells' buffer.
    const drawLevel = (s: number, variant: number, l: number, perPlant: number, indexCount: number, indexType: number) => {
      const stand = this.stands[s][variant][l];
      if (!stand.total)
        return;
      const inner = l ? Levels[l - 1].until - LevelMargin : 0, outer = Math.min(HerbReach, Levels[l].until + LevelMargin);
      if (height > outer)
        return;
      const visible = FindVisibleSectors(this.visibleSectors, viewProjection, Math.max(0, inner), outer, around, eye, chart);
      gl.bindBuffer(gl.ARRAY_BUFFER, stand.buffer);
      const perWedge = stand.counts;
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
          gl.vertexAttribDivisor(5, perPlant);
          gl.drawElementsInstanced(gl.TRIANGLES, indexCount, indexType, 0, count * perPlant);
          this.TrianglesDrawn += count * perPlant * indexCount / 3;
        }
        first += count;
      }
    };
    // With the trees' detail set Low (a slower device), each distance is drawn as the next coarser.
    const coarser = (l: number) => Math.min(Levels.length - 1, l + (Settings.TreeDetail === 'Low' ? 1 : 0));
    const standing = this.grown.map((grown, s) => grown && this.map.Counts[s] ? { grown, s } : null).filter((x): x is { grown: Grown, s: number } => !!x);

    // Their leaves.
    let u = this.bladeUniforms;
    if (standing.some(({ grown }) => grown.organs))
      shared(this.bladeProgram, u);
    for (const { grown, s } of standing) {
      const blade = grown.sets.find((set) => set)?.blade;
      if (!blade)
        continue;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, grown.organs);
      gl.uniform1i(u.u_organs, 0);
      gl.uniform1i(u.u_species, s);
      gl.uniform1f(u.u_tall, grown.tall);
      gl.uniform4fv(u.u_seasonKeys, grown.seasonKeys);
      // (Fleshy leaves let little light through.)
      gl.uniform1f(u.u_through, blade.thickness > 0 ? 0.25 : 1);
      SetBladeShape(gl, u, blade);
      let row = 0;
      grown.sets.forEach((set, variant) => {
        if (!set)
          return;
        gl.uniform1i(u.u_plantBlades, set.organCount);
        gl.uniform1i(u.u_bladeRow, row);
        row += set.organCount;
        this.levels.forEach((_, l) => {
          const as = coarser(l);
          gl.uniform1i(u.u_level, l);
          gl.uniform1i(u.u_rows, Levels[as].rows);
          gl.uniform1i(u.u_cols, Levels[as].cols);
          gl.bindVertexArray(this.levels[as].vao);
          drawLevel(s, variant, l, set.organCount, this.levels[as].indexCount, gl.UNSIGNED_SHORT);
        });
      });
    }

    // Their fronds.
    u = this.frondUniforms;
    if (standing.some(({ grown }) => grown.fronds))
      shared(this.frondProgram, u);
    for (const { grown, s } of standing) {
      const fronds = grown.fronds;
      if (!fronds)
        continue;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, fronds.rows);
      gl.uniform1i(u.u_fronds, 0);
      gl.uniform1i(u.u_species, s);
      gl.uniform1f(u.u_tall, grown.tall);
      gl.uniform4fv(u.u_seasonKeys, grown.seasonKeys);
      gl.uniform1f(u.u_through, 1);
      this.setFrondShape(u, fronds);
      let row = 0;
      fronds.counts.forEach((count, variant) => {
        if (count) {
          gl.uniform1i(u.u_plantFronds, count);
          gl.uniform1i(u.u_frondRow, row);
          fronds.levels.forEach((_, l) => {
            const level = fronds.levels[coarser(l)];
            const { outline, rows, cols, sides, stride } = FrondLevels[coarser(l)];
            gl.uniform1i(u.u_level, l);
            gl.uniform1i(u.u_outline, outline ? 1 : 0);
            gl.uniform1i(u.u_rows, rows);
            gl.uniform1i(u.u_cols, cols);
            gl.uniform1i(u.u_sides, Math.max(1, sides));
            gl.uniform1i(u.u_stride, stride);
            gl.activeTexture(gl.TEXTURE4);
            gl.bindTexture(gl.TEXTURE_2D, fronds.built ? fronds.built[coarser(l)] : null);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(u.u_built, 4);
            gl.uniform1i(u.u_builtReady, fronds.built ? 1 : 0);
            gl.bindVertexArray(level.vao);
            drawLevel(s, variant, l, count, level.indexCount, gl.UNSIGNED_SHORT);
          });
        }
        row += count;
      });
    }

    // Their flowers, fruit and stalks.
    u = this.partUniforms;
    if (standing.some(({ grown }) => grown.parts.length))
      shared(this.partProgram, u);
    for (const { grown, s } of standing) {
      if (!grown.parts.length)
        continue;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, grown.copies);
      gl.uniform1i(u.u_copies, 0);
      gl.uniform1i(u.u_species, s);
      gl.uniform1f(u.u_tall, grown.tall);
      gl.uniform4fv(u.u_seasonKeys, grown.seasonKeys);
      gl.uniform1f(u.u_through, 0.6);
      for (const part of grown.parts) {
        gl.uniform1i(u.u_copyRow, part.copyRow);
        gl.uniform1i(u.u_copyCount, part.copyCount);
        gl.uniform1i(u.u_keys, part.keys);
        gl.uniform1i(u.u_ownTimes, part.ownTimes ? 1 : 0);
        gl.uniform1i(u.u_fruit, part.fruit ? 1 : 0);
        gl.uniform1f(u.u_normalUp, part.normalUp);
        part.levels.forEach((_, l) => {
          const level = part.levels[coarser(l)];
          gl.uniform1i(u.u_level, l);
          gl.bindVertexArray(level.vao);
          drawLevel(s, part.variant, l, part.copyCount, level.indexCount, gl.UNSIGNED_INT);
        });
      }
    }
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
