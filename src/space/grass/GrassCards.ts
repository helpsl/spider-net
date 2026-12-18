import { DisplayGLSL } from "../Display";
import { mat3, mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GetUniformLocation from "../../utils/GetUniformLocation";
import type DayNight from "../DayNight";
import { Centre, EarthHeightAboveGround as HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, LogDepthGLSL, SetChartUniforms } from "../TerrainRenderer";
import TerrainHeights, { HeightsGLSL } from "../TerrainHeights";
import { ClimateTintAt } from "../TerrainNoise";
import { GrassTopAt } from "../trees/Woods";
import { FindVisibleSectors, SectorOffsets, Sectors } from "./Sectors";
import { BladeGLSL, BladeUniformNames, SetBladeShape, SeasonColourGLSL } from "./GrassTypes";
import type { BladeShape } from "../../verdant/package/Verdant";
import { DrawCutOut, UniformsOf } from "../CutOut";
import { CreateCardAtlas } from "../CardAtlas";
import { MipCardAtlas } from "../CardMipsGpu";

/**
 * The meadow further off, as cards: each a single quad (2 triangles) facing
 * the camera, showing a picture of a clump of the real Verdant tussocks,
 * so the grass can be dense out to a couple of hundred metres for a
 * fraction of the cost of 3D tussocks.
 *
 * - The pictures (an atlas: Columns clumps, each seen from Rows heights,
 *   from the side to nearly overhead) are rendered once at load from the
 *   near tier's tussocks, their blades built as GrassRenderer builds them (BladeGLSL) (Bake). Their mipmaps are made here (MipCardAtlas), with
 *   each level's alpha the share of the texel the blades cover: the cards are drawn covering that share of each pixel
 *   (see the depth pass), as the 3D tussocks' thin blades do, and lit as they are, so the two match where they hand over.
 * - Everything about where a card goes is worked out on the GPU, in its
 *   vertex shader: a fixed grid of cells round the player (one instance
 *   each), each cell's jittered spot on the terrain's chart, the land
 *   height there (the terrain's own noise: ChartGLSL), whether it's grassy
 *   (as GrassRenderer's rules), its fade, and which way to face. So the CPU
 *   does nothing per card: no gathering, no buffers to update.
 * - Cards arrive and leave one by one across bands at each end (as
 *   GrassRenderer's tiers do), handing over from the near 3D tussocks and
 *   to the terrain's own grass.
 * - Only wedges on screen are drawn (see Sectors).
 */

/**
 * A clump: as many tussocks as the 3D tussocks have in a card's share of the ground (ClumpSide × ClumpSide of their own
 * cells: GrassRenderer's near tier's spacing), so the cards' grass is as dense as theirs. Spread round the card's middle
 * out to ClumpReach, well past its own share and thinning towards the edge, so neighbours' clumps run through each other
 * and add up to an even sward: a card turns to face whoever looks, so a clump has to be round, and round clumps that only
 * met would leave gaps at the corners between them (and square ones seams, as soon as they're seen from another side).
 */
const ClumpSide = 6, TussockSpacing = 0.45;
/** Grid spacing, metres: a card each (if the ground's grassy). */
const Spacing = ClumpSide * TussockSpacing;
// (Reaching just to the neighbours' middles: with the thinning below, the clumps round any point then add up to within
// a sixteenth of the same everywhere. Shorter, and the corners between four cards are left thin: holes, seen from above.)
const ClumpReach = Spacing;
/** Cards from this distance (arriving one by one over InnerBand) out to Outer (leaving over OuterBand). */
const Inner = 8, InnerBand = 4, Outer = 180, OuterBand = 45;
/** How far a card at the far edge takes to shrink into the ground, metres (see the vertex shader). */
const OuterShrink = 30;
/** A card's half width, metres (it's square), and how high its centre is above the ground. */
const HalfWidth = ClumpReach + 0.4;
const CentreHeight = 0.45;
/** Atlas layout: clump pictures across, view heights up; each cell this many pixels square. */
const Columns = 4, Rows = 4, CellPixels = 256;
/** The view heights the rows show: from the side (0) up to this many radians above the ground. */
const TopElevation = 80 * Math.PI / 180;
/** Tussocks in a clump. */
const ClumpSize = ClumpSide * ClumpSide;
/** Most mip levels made (cells 256 pixels down to 4). */
const MaxLevel = 6;
/** Steps of the year the pictures are rendered again at (as the trees': the season changes with the place, see DayNight.SeasonAt). */
const SeasonSteps = 32;
/** Round the clumps: nothing (the pictures are kept premultiplied: see MipCardAtlas's `coverage`). */
const Background: [number, number, number] = [0, 0, 0];

// The tussocks' blades, built as the 3D tussocks' are (GrassRenderer:
// BladeGLSL, from Verdant's organs): a clump's tussocks (instances at 5 and
// 7, each u_blades instances: a tussock's blades), a blade an instance.
const bakeVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 5) in vec3 a_offset;
layout (location = 7) in vec3 a_yawScaleTint;
uniform mat4 u_viewProjection;
uniform float u_bladeHeight;
uniform int u_firstRow;   // the variant's first blade in u_organs
uniform int u_blades;     // its blades
uniform int u_rows, u_cols;
out vec3 v_color;
out vec3 v_normal;
out float v_ao;
out float v_height;
out float v_hue;
${SeasonColourGLSL}
${BladeGLSL}
void main() {
  int blade = gl_InstanceID % u_blades;
  organRow = u_firstRow;
  vec4 r0 = organ(blade, 0), r1 = organ(blade, 1), r2 = organ(blade, 2), r3 = organ(blade, 3), r4 = organ(blade, 4), r5 = organ(blade, 5),
    r6 = organ(blade, 6), r8 = organ(blade, 8), r9 = organ(blade, 9), r10 = organ(blade, 10);
  // (each input a + b x, at x = 1)
  vec3 bladeBase = r0.xyz + vec3(r0.w, r1.xy);
  float len = r3.x + r3.y;
  int s = gl_VertexID / u_cols, c = gl_VertexID - s * u_cols;
  vec3 position, normal, spring, summer, autumn; float along;
  bladeVertex(bladeBase, vec3(r1.zw, r2.x), r2.yzw, len, len * r3.z * 0.5, r3.w, r4.x, r4.y, r4.z, r6.x, r4.w,
    r8.xyz, vec3(r8.w, r9.xy), vec3(r9.zw, r10.x), u_rows, u_cols, s, c, position, normal, spring, summer, autumn, along);
  float yc = cos(a_yawScaleTint.x), ys = sin(a_yawScaleTint.x);
  vec3 p = position * a_yawScaleTint.y;
  vec3 world = a_offset + vec3(p.x * yc - p.z * ys, p.y, p.x * ys + p.z * yc);
  v_normal = vec3(normal.x * yc - normal.z * ys, normal.y, normal.x * ys + normal.z * yc);
  v_color = seasonColour(spring, summer, autumn) * a_yawScaleTint.z;
  v_ao = clamp(r5.w, 0.22, 1.0);
  v_height = clamp(position.y / u_bladeHeight, 0.0, 1.0);
  v_hue = fract(a_yawScaleTint.z * 37.0);
  gl_Position = u_viewProjection * vec4(world, 1.0);
}`;

// The same colouring as the 3D tussocks (GrassRenderer), in the season
// baked for, unlit (the cards are lit when drawn, as the tussocks are);
// each blade's normal, as seen in the picture (x right, y up, z to the
// viewer: the side of the blade that faces them, blades being two-sided);
// and what the tussocks' lighting takes from where on the blade a point
// is: how much of the sky reaches it, how much of the sun, and how much
// of the sun comes through the blade (GrassRenderer's fragment shader).
const bakeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
in vec3 v_normal;
in float v_ao;
in float v_height;
in float v_hue;
uniform mat3 u_view;       // the bake camera's turn: world to picture axes
uniform vec3 u_tipTint;    // the tips' highlight in the season (GrassRenderer.SeasonTint then)
layout (location = 0) out vec4 outColor;
layout (location = 1) out vec4 outNormal;
layout (location = 2) out vec4 outShade;
void main() {
  vec3 tip = mix(vec3(0.42, 0.62, 0.22), vec3(0.68, 0.66, 0.30), v_hue) * u_tipTint;
  vec3 color = mix(v_color * 0.55, mix(v_color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, v_height));
  outColor = vec4(color, 1.0);
  vec3 n = u_view * normalize(gl_FrontFacing ? v_normal : -v_normal);
  if (n.z < 0.0) n = -n;
  outNormal = vec4(n * 0.5 + 0.5, 1.0);
  float open = mix(0.3, 1.0, smoothstep(0.0, 0.7, v_height));
  outShade = vec4(0.45 + 0.55 * v_ao, open, open * mix(0.5, 1.0, v_height), 1.0);
}`;

const cardVertexShader = `#version 300 es
precision highp float;
precision highp int;
invariant gl_Position;   // the same in the depth prepass and the colour pass (see CutOut)
layout (location = 0) in vec2 a_corner;   // -1..1 across the card
layout (location = 1) in vec2 a_cell;     // instance: the cell's offset from the player's
uniform mat4 u_viewProjection;            // camera-relative
uniform vec2 u_playerCell;
uniform float u_grassTop;                 // how high the grass grows round here, metres (Woods' GrassTopAt)
uniform vec3 u_aroundFromCamera;          // the player
uniform float u_time;
uniform float u_wind;
out vec2 v_uv;       // in the picture from the height below the one it's seen from
out vec2 v_uvHigh;   // ... and in the one from the height above
out vec2 v_grain;    // where on the card, metres, from a corner of the card's own (see the depth pass)
out float v_row;
out float v_column;
out vec3 v_up;
out vec3 v_fromCamera;
out vec3 v_right;      // the card's axes (its picture's x, y and z: see the bake)
out vec3 v_cardUp;
out vec3 v_toCamera;
${ChartGLSL}
${HeightsGLSL}
${LogDepthGLSL}

float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}

void main() {
  vec2 cell = u_playerCell + a_cell;
  ivec2 c = ivec2(cell);
  // Somewhere about the middle of its cell, so from afar they don't line up into a grid (their clumps run through
  // their neighbours': see ClumpReach, so none leaves a bare patch).
  vec2 w = (cell + 0.5 + (vec2(cellHash(c, 1), cellHash(c, 2)) - 0.5) * 0.3) * ${Spacing.toFixed(2)};

  // The ground there, as the terrain's mesh draws it (so cards sit on it):
  // its heights worked out ahead (TerrainHeights); or else the noise, at
  // about the detail the mesh shows at that distance. Grassy as the 3D
  // tussocks' rules: above the beach, below the snow, not steep.
  vec3 offset, up, o, u;
  surfaceFromChart(w, offset, up);
  float land;
  vec2 slope;
  vec4 ground;
  if (groundAt(w, ground, slope))
    land = ground.x;
  else {
    float detail = clamp(length(a_cell) * ${(Spacing * 0.05).toFixed(3)}, 1.0, 16.0);
    TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, detail);
    land = landAtWith(broad, w, detail, offset, up);
    float coarse = max(detail, 6.0);
    slope = vec2(landAtWith(broad, w + vec2(3.0, 0.0), coarse, o, u) - land, landAtWith(broad, w + vec2(0.0, 3.0), coarse, o, u) - land) / 3.0;
  }
  float rise = length(slope);
  vec3 base = u_anchorFromCamera + offset + up * land;

  // Arriving and leaving one by one, each at its own place in the bands (arriving at once, full size: where the 3D tussocks leave).
  float distance = length(base - u_aroundFromCamera);
  float order = cellHash(c, 3);
  // At the far edge, each card shrinks into the ground over OuterShrink
  // metres, starting at its own distance in the band: shrinking over a few
  // metres, the cards at the edge sprang up all along a contour as the
  // player walked, which on a slope facing them swept down it like a wave.
  float leaves = ${Outer.toFixed(1)} - ${OuterBand.toFixed(1)} * order;
  float arrives = ${Inner.toFixed(1)} + ${InnerBand.toFixed(1)} * order;
  float size = smoothstep(leaves, leaves - ${OuterShrink.toFixed(1)}, distance) * step(arrives, distance);
  if (land < 2.5 || land > u_grassTop || rise > 1.1 || size <= 0.0) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
    return;
  }
  size *= 0.92 + 0.16 * cellHash(c, 4);

  // Facing the camera; the picture for how high it's seen from. Brought a
  // little towards the camera (and shrunk to match), so the ground doesn't
  // cut through its lower half when seen from above.
  vec3 centre = base + up * ${CentreHeight.toFixed(2)} * size;
  float toCentre = length(centre);
  vec3 toCamera = -centre / toCentre;
  vec3 right = cross(up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : u_chart[0];
  vec3 cardUp = cross(toCamera, right);
  // (How high above the ground it's seen from, not above the level: a hillside facing the camera is seen from well
  // above itself, and its clumps as much rounder. With the height above the level, such a slope's cards were the
  // pictures from the side, too short to reach their neighbours up and down the slope: rows along it.)
  vec3 lie = normalize(up - u_chart[0] * slope.x - u_chart[1] * slope.y);
  float elevation = asin(clamp(dot(toCamera, lie), 0.0, 1.0));
  v_row = min(elevation / ${(TopElevation / (Rows - 1)).toFixed(4)}, ${(Rows - 1).toFixed(1)});
  v_column = floor(cellHash(c, 5) * ${Columns.toFixed(1)});

  vec2 corner = a_corner;
  // Only as tall as the clump is, seen from this height: its ground (a circle, seen as so much of one: the sine) and
  // its blades above it (the cosine). From the side that's a strip across the middle, and the rest of the square would
  // be pixels worked out to draw nothing.
  // And each of the two pictures it's between is of the clump from another height, where it's as tall as that
  // height makes it: read stretched to how tall it is from this one (v_uv, v_uvHigh). (Laid over each other as they
  // are, the lower one's ground ends short of the higher one's, and the clump is thin, half one picture and none
  // of the other, where it should reach its neighbours: they showed as rows, between the heights the pictures are of.)
  float between = ${(TopElevation / (Rows - 1)).toFixed(4)};
  float seenFrom = min(elevation, ${TopElevation.toFixed(4)}), lowFrom = min(floor(v_row), ${(Rows - 2).toFixed(1)}) * between, highFrom = lowFrom + between;
  float tall = ${ClumpReach.toFixed(2)} * sin(seenFrom) + 0.75 * cos(seenFrom);
  vec2 pictures = vec2(${ClumpReach.toFixed(2)} * sin(lowFrom) + 0.75 * cos(lowFrom), ${ClumpReach.toFixed(2)} * sin(highFrom) + 0.75 * cos(highFrom)) / tall;
  corner.y *= tall / ${HalfWidth.toFixed(2)};
  float pictureY = corner.y;
  // A gentle sway at the top.
  corner.x += step(0.0, corner.y) * sin(u_time * 1.3 + order * 6.283) * 0.04 * u_wind;
  float pull = min(1.5 * size, toCentre * 0.5);
  float shrink = (toCentre - pull) / toCentre;
  vec3 across = right * corner.x * ${HalfWidth.toFixed(2)} * size * shrink;
  vec3 world = centre + toCamera * pull + across + cardUp * corner.y * ${HalfWidth.toFixed(2)} * size * shrink;
  // Sheared to the slope (as the 3D tussocks): each side raised by the
  // ground's rise beneath it, so on a hillside the card's foot follows the
  // ground instead of standing out level from it like a ledge.
  world += up * dot(u_chart[0] * slope.x + u_chart[1] * slope.y, across);

  v_uv = vec2(a_corner.x, pictureY * pictures.x) * 0.5 + 0.5;
  v_uvHigh = vec2(a_corner.x, pictureY * pictures.y) * 0.5 + 0.5;
  v_grain = (vec2(a_corner.x, pictureY) + 1.0 + 16.0 * vec2(cellHash(c, 6), cellHash(c, 7))) * ${HalfWidth.toFixed(2)};
  v_up = up;
  v_right = right;
  v_cardUp = cardUp;
  v_toCamera = toCamera;
  v_fromCamera = world;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const cardFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_uvHigh;
in float v_row;
in float v_column;
in vec3 v_up;
in vec3 v_fromCamera;
in vec3 v_right;
in vec3 v_cardUp;
in vec3 v_toCamera;
uniform sampler2D u_atlas;     // the clumps' colours, in the season (see Bake)
uniform sampler2D u_normals;   // ... and their blades' normals, in the pictures' axes
uniform sampler2D u_shades;    // ... and how much of the sky and of the sun reaches each point, and of the sun through its blade
uniform vec3 u_moonDirection;
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
${DisplayGLSL}
uniform vec3 u_moonColor;
uniform vec3 u_climateTint;   // the region's (TerrainNoise.ClimateTint), as the land round about
out vec4 outColor;
void main() {
  // Between the two pictures nearest the height it's seen from.
  float row = min(floor(v_row), ${(Rows - 2).toFixed(1)}), blend = v_row - row;
  vec2 cell = vec2(1.0 / ${Columns.toFixed(1)}, 1.0 / ${Rows.toFixed(1)});
  vec2 lowAt = (vec2(v_column, row) + v_uv) * cell;
  vec2 highAt = (vec2(v_column, min(row + 1.0, ${(Rows - 1).toFixed(1)})) + v_uvHigh) * cell;
  // (Each texel's values are kept times the share of it the blades cover, so what's read is a sum over the blades' parts
  // of the texels round about, weighed by their shares: over the alpha read with it, their average, with nothing of the gaps in it.)
  vec4 picture = mix(texture(u_atlas, lowAt), texture(u_atlas, highAt), blend);
  picture.rgb /= max(picture.a, 1e-3);
  //CUT
  if (picture.a < 0.5)
    discard;
  //END
  // Lit as the 3D tussocks are (GrassRenderer's fragment shader, term for
  // term), by its blades' own normals and what's baked of where on the
  // blade each point is, so a clump is the colour its tussocks were before
  // it took their place. (Their mipmaps average them: far off, a clump is lit as a whole.)
  // The blades' normals' average: as long as they agree (close up, a blade a texel). Far off, blades at all angles share
  // a texel, and the sun on them is not the sun on their average (those turned from it get none, not less than none):
  // the less they agree, the more as on normals all round the side facing the viewer (a quarter of 1 + cos, on average).
  vec4 normalRead = mix(texture(u_normals, lowAt), texture(u_normals, highAt), blend);
  vec3 seen = normalRead.xyz / max(normalRead.a, 1e-3) * 2.0 - 1.0;
  float agree = length(seen);
  vec3 n = (normalize(v_right) * seen.x + normalize(v_cardUp) * seen.y + normalize(v_toCamera) * seen.z) / max(agree, 1e-3);
  float together = clamp(2.0 * agree - 1.0, 0.0, 1.0);
  float sunOn = mix((1.0 + dot(n, u_toSun)) * 0.25, max(dot(n, u_toSun), 0.0), together);
  float moonOn = mix((1.0 - dot(n, u_moonDirection)) * 0.25, max(dot(n, -u_moonDirection), 0.0), together);
  vec4 shadeRead = mix(texture(u_shades, lowAt), texture(u_shades, highAt), blend);
  vec3 shade = shadeRead.rgb / max(shadeRead.a, 1e-3);
  vec3 toEye = normalize(-v_fromCamera);
  float direct = sunOn * shade.g;
  float behind = max(dot(-toEye, u_toSun), 0.0);
  float through = (pow(behind, 3.0) * 0.55 + behind * 0.12) * shade.b;
  vec3 light = u_ambient * shade.r + u_sunColor * direct + u_sunColor * vec3(1.05, 1.1, 0.6) * through
    + u_moonColor * moonOn * 0.5;
  outColor = vec4(display(albedo(picture.rgb * u_climateTint) * light), 1.0);
}`;

/** The cards' colour pass after a depth prepass (see CutOut): no discard (only pixels at the prepass's depth are drawn). */
const cardColourFragmentShader = cardFragmentShader.replace(/\/\/CUT[\s\S]*?\/\/END\n/, '');

/** The cards' depth prepass (see CutOut): only whether the picture covers the pixel. */
const cardDepthFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_uvHigh;
in vec2 v_grain;
in float v_row;
in float v_column;
uniform sampler2D u_atlas;
uniform bool u_dither;   // no samples to share out (the canvas isn't multisampled)
out vec4 outColor;
// A number from 0 to 1 for a place (as even as any, and with nothing of its neighbours' in it).
float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  float row = min(floor(v_row), ${(Rows - 2).toFixed(1)}), blend = v_row - row;
  vec2 cell = vec2(1.0 / ${Columns.toFixed(1)}, 1.0 / ${Rows.toFixed(1)});
  float a = mix(texture(u_atlas, (vec2(v_column, row) + v_uv) * cell).a,
    texture(u_atlas, (vec2(v_column, min(row + 1.0, ${(Rows - 1).toFixed(1)})) + v_uvHigh) * cell).a, blend);
  // The share of the pixel the clump's blades cover (the pictures' alpha: see Bake), as the 3D tussocks' blades,
  // thinner than a pixel from here, cover theirs: as many of its samples (alpha to coverage: see DrawCutOut).
  // Which samples: the same ones first for every clump, so of clumps over each other (neighbours' run through each
  // other, and further ones stand behind) only the densest would count, where separate blades each cover what the
  // ones in front left: the sward thin wherever two clumps meet, and the cards a grid of dark corners from above.
  // So how many samples a clump takes of a pixel is its alpha only on average: more in one pixel and fewer in the
  // next, by a number of the clump's own for the pixel (as far either way as leaves the average the alpha:
  // 'spread'), and two clumps over each other cover more between them than either.
  // (With no samples, the canvas not multisampled, the number decides the whole pixel.)
  // The numbers are laid out on the card, a pixel's worth each at the size it's seen (between the two powers of two
  // either side of it), so they stay on the grass as the camera moves, and don't crawl over it like a screen.
  float across = max(length(dFdx(v_grain)), length(dFdy(v_grain)));
  float fine = log2(1.0 / max(across, 1e-6)), part = fract(fine);
  vec2 numbers = vec2(grain(floor(exp2(floor(fine)) * v_grain)), grain(floor(exp2(ceil(fine)) * v_grain)));
  float x = mix(numbers.x, numbers.y, part);
  // (Between two even numbers, one isn't: put back even, so the clump covers its share exactly.)
  float least = min(part, 1.0 - part);
  float pass = x < least ? x * x / (2.0 * least * (1.0 - least))
    : x < 1.0 - least ? (x - 0.5 * least) / (1.0 - least)
    : 1.0 - (1.0 - x) * (1.0 - x) / (2.0 * least * (1.0 - least));
  float spread = u_dither ? 0.0 : min(1.0, min(a, 1.0 - a) / 0.375);
  float cover = clamp((a - pass) / max(spread, 1e-4) + 0.5, 0.0, 1.0);
  if (cover < 0.125)
    discard;
  outColor = vec4(0.0, 0.0, 0.0, cover);
}`;

/**
 * The tussocks the pictures are rendered from (GrassRenderer's): Verdant's
 * blades (BladeGLSL: u_organs, each variant's `counts` blades after the
 * last's), their shape, and the grid each is drawn with.
 */
export interface Tussocks { organs: WebGLTexture, counts: number[], blade: BladeShape, rows: number, cols: number }

export default class GrassCards {
  private readonly gl: WebGL2RenderingContext;
  /** The cards' programs for the depth prepass and the colour pass (see CutOut), and their uniforms. */
  private readonly programs: Record<'depth' | 'colour', { program: WebGLProgram, u: Record<string, WebGLUniformLocation> }>;
  private readonly vao: WebGLVertexArrayObject;
  private readonly cellBuffer: WebGLBuffer;
  private readonly offsets = SectorOffsets(Spacing, Inner, Outer);
  private readonly visible = new Uint8Array(Sectors);
  private atlas: WebGLTexture | null = null;
  private readonly multisampled: boolean;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const names = ['u_viewProjection', 'u_playerCell', 'u_aroundFromCamera', 'u_time', 'u_wind', 'u_logDepthFar',
      ...ChartUniformNames, ...TerrainHeights.UniformNames, 'u_atlas', 'u_normals', 'u_shades', 'u_dither', 'u_moonDirection', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_scotopic', 'u_moonColor', 'u_climateTint', 'u_grassTop'];
    const make = (fragment: string) => {
      const program = CreateShaderProgram(gl, cardVertexShader, fragment);
      // (Null where a pass doesn't use one: setting it does nothing.)
      return { program, u: UniformsOf(gl, program, names) as Record<string, WebGLUniformLocation> };
    };
    this.programs = { depth: make(cardDepthFragmentShader), colour: make(cardColourFragmentShader) };

    this.multisampled = !!gl.getContextAttributes()?.antialias;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.cellBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cellBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.offsets.cells, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.SHORT, false, 4, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
  }

  /** Whether the pictures are ready (Bake has run). */
  get Ready() {
    return this.atlas !== null;
  }

  /** How far out the cards reach from the player, metres: no grass is drawn from higher above the ground than this. */
  static get Reach() {
    return Outer;
  }

  /**
   * The tussocks to picture (a variant per column: the near tier's), once
   * grown: then FollowSeason renders the pictures.
   * @param bladeHeight A tall blade's height before scaling, metres (for the tip colouring).
   * @param scale Tussock scale range, as the near tier's.
   * @param seasonKeys The grass's seasonKeys (Verdant's), for its colours through the year.
   * @param tipTint The tips' highlight in a season (GrassRenderer.SeasonTint then).
   */
  SetTussocks(tussocks: Tussocks, bladeHeight: number, scale: [number, number], seasonKeys: readonly number[], tipTint: (season: number) => ReadonlyVec3) {
    this.tussocks = { tussocks, bladeHeight, scale, seasonKeys, tipTint };
  }
  private tussocks: { tussocks: Tussocks, bladeHeight: number, scale: [number, number], seasonKeys: readonly number[], tipTint: (season: number) => ReadonlyVec3 } | null = null;
  private baking = false;
  /** The season the pictures show (the middle of a SeasonSteps step), once there are some. */
  private bakedSeason: number | null = null;

  /**
   * Renders the pictures again when the season has moved into another of
   * SeasonSteps' steps (as the trees' are): the blades' colours then. Call
   * before the frame's drawing begins (GrassRenderer.Prepare): it renders
   * into a framebuffer of its own.
   */
  FollowSeason(season: number) {
    if (!this.tussocks || this.baking)
      return;
    const step = (Math.floor(season * SeasonSteps) + 0.5) / SeasonSteps;
    if (step === this.bakedSeason)
      return;
    this.baking = true;
    void this.bake(step)
      .then(() => { this.bakedSeason = step; })
      .catch((e) => console.warn('Grass cards:', e))
      .finally(() => { this.baking = false; });
  }

  /**
   * Renders the atlases (colours, and the blades' normals): clumps of the
   * tussocks (a variant per column), seen from each row's height, in
   * `season`; then makes their mipmaps, and swaps them in. Draws through
   * arrays of its own, so the tussocks being drawn are left alone. Leaves
   * the default framebuffer and viewport bound.
   */
  private async bake(season: number) {
    const { gl } = this;
    const { tussocks, bladeHeight, scale, seasonKeys, tipTint } = this.tussocks!;
    const size = CellPixels * Columns, height = CellPixels * Rows;
    const targets = [0, 1, 2].map(() => {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, height);
      return texture;
    });
    gl.bindTexture(gl.TEXTURE_2D, null);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, height);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, targets[0], 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, targets[1], 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, targets[2], 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);

    // Nothing round the clumps (the atlases hold each texel's values times the share of it the blades cover).
    for (let target = 0; target < 3; target++)
      gl.clearBufferfv(gl.COLOR, target, [...Background, 0]);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const program = CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader);
    gl.useProgram(program);
    const location = (name: string) => GetUniformLocation(gl, program, name);
    gl.uniform1f(location('u_bladeHeight'), bladeHeight);
    gl.uniform1f(location('u_season'), season);
    gl.uniform4fv(location('u_seasonKeys'), seasonKeys);
    gl.uniform3fv(location('u_tipTint'), tipTint(season));
    const viewProjectionLocation = location('u_viewProjection'), viewLocation = location('u_view');
    SetBladeShape(gl, Object.fromEntries(BladeUniformNames.map((name) => [name, location(name)])), tussocks.blade);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tussocks.organs);
    gl.uniform1i(location('u_organs'), 0);
    gl.uniform1i(location('u_rows'), tussocks.rows);
    gl.uniform1i(location('u_cols'), tussocks.cols);
    // A blade's grid: (rows + 1) x cols vertices, row by row.
    const grid: number[] = [];
    for (let s = 0; s < tussocks.rows; s++)
      for (let c = 0; c + 1 < tussocks.cols; c++) {
        const a = s * tussocks.cols + c, b = a + tussocks.cols;
        grid.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const indices = gl.createBuffer()!;

    // A clump per column (see ClumpSide), seeded
    // (the same each time, so a season's pictures line up with the last).
    let seed = 0x6c0b;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 8) / 16777216;
    };
    const projection = mat4.ortho(mat4.create(), -HalfWidth, HalfWidth, -HalfWidth, HalfWidth, 0.1, 30);
    const view = mat4.create(), viewProjection = mat4.create(), turn = mat3.create();
    const instances = gl.createBuffer()!;
    const arrays: WebGLVertexArrayObject[] = [];
    tussocks.counts.slice(0, Columns).forEach((blades, column) => {
      // (Laid out as GrassRenderer's instances: offset, up, yaw-scale-tint, slope: on flat ground.)
      const clump = new Float32Array(ClumpSize * 12);
      for (let t = 0; t < ClumpSize; t++) {
        // (As many to the square metre as (1 - (r / reach)²)², at r from the middle: evenly, one to each of as many equal
        // shares of that, and turned on by the golden angle, each a little off its place.)
        const share = (t + random()) / ClumpSize, distance = ClumpReach * Math.sqrt(1 - Math.cbrt(1 - share));
        const angle = (t * 2.399963 + (random() - 0.5) * 0.8);
        const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance;
        clump.set([x, 0, z, 0, 1, 0,
          random() * Math.PI * 2, scale[0] + (scale[1] - scale[0]) * random(), 0.85 + 0.3 * random(), 0, 0, 0], t * 12);
      }
      // The tussock's vertices with this clump's instances, in an array of the bake's own.
      const array = gl.createVertexArray()!;
      arrays.push(array);
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferData(gl.ARRAY_BUFFER, clump, gl.STATIC_DRAW);
      // (Each tussock's for each of its blades.)
      [[5, 0], [7, 6]].forEach(([at, offset]) => {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 12 * 4, offset * 4);
        gl.vertexAttribDivisor(at, blades);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(grid), gl.STATIC_DRAW);
      gl.uniform1i(location('u_firstRow'), tussocks.counts.slice(0, column).reduce((a, b) => a + b, 0));
      gl.uniform1i(location('u_blades'), blades);
      for (let row = 0; row < Rows; row++) {
        // Seen from `elevation` above the ground, as the cards face the camera (see cardVertexShader).
        const elevation = TopElevation * row / (Rows - 1);
        const toCamera = [0, Math.sin(elevation), Math.cos(elevation)] as const;
        const centre = [0, CentreHeight, 0] as const;
        const cardUp = [0, Math.cos(elevation), -Math.sin(elevation)] as const;
        mat4.lookAt(view, [centre[0] + toCamera[0] * 10, centre[1] + toCamera[1] * 10, centre[2] + toCamera[2] * 10], centre, cardUp);
        mat4.multiply(viewProjection, projection, view);
        gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
        gl.uniformMatrix3fv(viewLocation, false, mat3.fromMat4(turn, view));
        gl.viewport(column * CellPixels, row * CellPixels, CellPixels, CellPixels);
        gl.drawElementsInstanced(gl.TRIANGLES, grid.length, gl.UNSIGNED_SHORT, 0, ClumpSize * blades);
      }
      gl.bindVertexArray(null);
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.CULL_FACE);
    gl.deleteProgram(program);
    arrays.forEach((array) => gl.deleteVertexArray(array));
    gl.deleteBuffer(instances);
    gl.deleteBuffer(indices);
    // Their mipmaps, made on the GPU into the atlases (see MipCardAtlas).
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(depth);
    const [atlas, normals, shades] = [0, 1, 2].map(() => CreateCardAtlas(gl, size, height, MaxLevel + 1));
    await MipCardAtlas(gl, targets[0], size, height, atlas, 0, 0, Columns, Rows, CellPixels, MaxLevel, Background, 0, 0, false, true);
    await MipCardAtlas(gl, targets[1], size, height, normals, 0, 0, Columns, Rows, CellPixels, MaxLevel, Background, 0, 0, false, true);
    await MipCardAtlas(gl, targets[2], size, height, shades, 0, 0, Columns, Rows, CellPixels, MaxLevel, Background, 0, 0, false, true);
    targets.forEach((texture) => gl.deleteTexture(texture));
    if (this.atlas)
      gl.deleteTexture(this.atlas);
    if (this.normals)
      gl.deleteTexture(this.normals);
    if (this.shades)
      gl.deleteTexture(this.shades);
    this.shades = shades;
    this.atlas = atlas;
    this.normals = normals;
  }
  private normals: WebGLTexture | null = null;
  private shades: WebGLTexture | null = null;


  /**
   * Draws the cards round `around` (the player; world position, doubles).
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Heights?: TerrainHeights },
    around: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, deltaTime: number, wind: number) {
    this.CardsDrawn = 0;
    if (!this.atlas || !this.normals || !this.shades || HeightAboveGround(around) > Outer)
      return;
    const { gl } = this;
    this.time += deltaTime;

    // The player's cell on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;

    // Cut-outs: a depth prepass, which takes each clump's share of a pixel's samples (alpha to coverage, where the
    // canvas has samples: see the depth pass), then the colour pass (see CutOut).
    const drawPass = (pass: 'depth' | 'colour') => {
      gl.useProgram(this.programs[pass].program);
      const u = this.programs[pass].u;
      gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
      gl.uniform2f(u.u_playerCell, Math.round(pu / Spacing), Math.round(pv / Spacing));
      gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
      gl.uniform1f(u.u_time, this.time);
      gl.uniform1f(u.u_wind, wind);
      gl.uniform1f(u.u_logDepthFar, logDepthFar);
      SetChartUniforms(gl, u, eye, chart);
      chart.Heights?.Bind(u, 2);
      gl.uniform3fv(u.u_toSun, dayNight.ToSun);
      gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
      gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
      gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
      gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
      gl.uniform3fv(u.u_moonDirection, dayNight.MoonDirection);
      gl.uniform3fv(u.u_climateTint, ClimateTintAt(around));
      gl.uniform1f(u.u_grassTop, GrassTopAt(around));
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlas);
      gl.uniform1i(u.u_atlas, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.normals);
      gl.uniform1i(u.u_normals, 1);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.shades);
      gl.uniform1i(u.u_shades, 3);
      gl.uniform1i(u.u_dither, this.multisampled ? 0 : 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cellBuffer);

      // Runs of wedges on screen, each drawn from its place in the cell buffer.
      const visible = FindVisibleSectors(this.visible, viewProjection, Inner, Outer, around, eye, chart, -60, 60);
      const counts = this.offsets.counts;
      let first = 0;
      for (let sector = 0; sector < Sectors;) {
        if (!visible[sector]) {
          first += counts[sector++];
          continue;
        }
        let count = 0;
        while (sector < Sectors && visible[sector])
          count += counts[sector++];
        gl.vertexAttribPointer(1, 2, gl.SHORT, false, 4, first * 4);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        if (pass === 'colour')
          this.CardsDrawn += count;
        first += count;
      }
    };
    DrawCutOut(gl, false, (pass) => drawPass(pass === 'depth' ? 'depth' : 'colour'), true, this.multisampled);
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}
