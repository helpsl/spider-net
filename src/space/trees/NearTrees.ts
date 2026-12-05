import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GetUniformLocation from "../../utils/GetUniformLocation";
import { CardMipsAsync, CreateCardAtlas, NextFrame, ReadPixelsAsync, UploadCardLevels } from "../CardAtlas";
import type DayNight from "../DayNight";
import { Centre, Position, Radius } from "../Planet";
import { NearFade, Settings } from "../Settings";
import { DrawCutOut, UniformsOf, type CutOutPass } from "../CutOut";
import { LogDepthGLSL } from "../TerrainRenderer";
import { Climate, TerrainHeight } from "../TerrainNoise";
import { DrawTreeCopies, DrawTreeOwn, ReleaseTree, ReleaseTreeTemplates, UploadTree, UploadTreeTemplates, type TemplatesOnGPU } from "./TreeDraw";
import { RoundTip, TubeRowRings, TubeTexels } from "./Tubes";
import { cellHash, forestLand, treeSpecies, TreeSpacing, wooded, woodsDensity } from "./Woods";
import { ClusterFloats, MaxClusters, DetailedChunks, DetailedInstanceBytes, DetailedRankGLSL, ThinBands, DetailedTemplateFloats, NearSwitch, TreeFloatsPerVertex, TreeInstanceGLSL, Variants, type TreeTemplate, type DetailedReply, type DetailedSetDecode, type DetailedTemplate, type DetailedTree, type TreeMesh } from "./TreeTypes";

/**
 * Trees close up (within Settings.TreeDistance3D), in 3D, as engines draw them between
 * their flat pictures and full models ("billboard clouds"): the trunk and
 * main limbs as real geometry, and the leaves and fine twigs as a couple of
 * dozen small pictures, each a cluster of the real tree's foliage, standing
 * where that cluster really is in the crown and turned to face the camera.
 * As the camera moves, clusters shift against each other and the trunk as
 * real foliage would, so a tree keeps its shape from every side: no
 * turning or sliding, as a single card does up close.
 *
 * - The same trees as the cards (TreeCards), at the same places: placed
 *   here on the CPU, for the hundred or so grid cells near the player, with
 *   the same hashes and rules as the cards' placement shader, and the
 *   terrain's own heights. Each switches from its card at its own distance
 *   (NearSwitch), whole.
 * - The clusters come from the tree worker (TreeWorker: k-means on where
 *   the leaves grow); each is rendered once into an atlas, seen from
 *   outside the crown, its mipmaps filling in as for the cards.
 * - Each cluster's picture is lit as part of a rounded crown (its normal
 *   points out from the crown's middle, towards its side of the tree), so
 *   the sunny side of a tree is brighter and the far side in shade.
 */

/** Pictures in the cluster atlas: across, and each this many pixels square. */
const AtlasColumns = 12, CellPixels = 128, MaxLevel = 5;
/** Rows of the atlas each tree has: room for its most clusters (MaxClusters), so each can be baked on its own (see BakeTree). */
const RowsPerTree = Math.ceil(MaxClusters / AtlasColumns);
/** Round the clusters (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];
/**
 * The trees' cells are worked out ahead of need, out to this many metres
 * beyond where they're drawn, PrefetchPerFrame a frame (see place), so
 * moving on seldom has to work any out at once.
 */
const Prefetch = 21, PrefetchPerFrame = 12;

/** Grid spacing, metres: as the cards' fine grid (TreeCards FineSpacing). */
const Spacing = TreeSpacing;

/** Floats per sprite vertex: the cluster's centre in the tree's frame (3), its reach, corner (2), atlas cell (2). */
const SpriteFloats = 8;
/**
 * Trees drawn whole (Settings.TreeDistance3D): every one whose bounding box
 * (oriented with it: see Placed.toTree) the camera or the player is in, or
 * within this many metres of. (Further out,
 * the 3D trunk and limbs with the foliage as pictures look the same, for a
 * small part of the cost: whole trees are 0.2 to 2 million triangles and
 * dozens of draws each, and phones slowed to a crawl with fifteen.)
 */
const DetailRange = 1.5;
/** A tree drawn whole stays so until this many metres past DetailRange (see Prepare). */
const StickyMetres = 1;
/** Whole trees the camera and the player aren't in leave out branches finer than this order (twigs: most of a broadleaf's wood, hardly seen from outside). */
const OutsideOrders = 2;
/** Kinds of tree whose whole buffers are kept (the ones drawn whole most recently): up to about 23 MB each; all eight can be drawn at once. */
const DetailedKept = 8;

/**
 * Trees drawn whole are thinned out further off (each part of the crown by
 * how far it is: see the template shader's u_thin): all their leaves and
 * needles within this many metres, and beyond it fewer, as the square of
 * the distance, each grown to make up their area, so as many to a part of
 * the screen as within it; down to ThinBands[0] of them.
 */
const ThinNear = 6;
/**
 * Twigs of trees drawn whole are left out further off too (by each part of
 * the crown's distance): branches of order OutsideOrders + 1 within this
 * many metres, the next order within half of it, and so on.
 */
const FineWoodNear = 6;
/**
 * The tubes' detail (the finer branches of trees drawn whole: see
 * TreeWorker's Detailed), as Verdant's reference renderer picks it
 * (docs/tubes.md): the fewest sides of these whose polygon stays within
 * half a pixel of the circle (one of S sides falls short by r (1 - cos(pi /
 * S))), at most 8 on the first branches and 6 on finer ones; and none at
 * all for branches under TubeMinPixels across (twigs: their leaves hide
 * them). Picked per order and part of the crown, by its thickest branch
 * and its nearest point.
 */
const TubeSides = [3, 4, 6, 8];
const TubeMinPixels = 0.6;
/** Sets of instances of fewer vertices than this in all are drawn whole (splitting them would cost more in draws than it saves). */
const MinSplitVertices = 30000;

/** Floats per tree drawn: its foot (relative to the camera, 3), up (3), heading, size, fade. */
const InstanceFloats = 9;

const shared = `
layout (location = 4) in vec3 a_base;   // instance: the tree's foot, relative to the camera
layout (location = 5) in vec3 a_up;
layout (location = 6) in vec3 a_tree;   // heading, size, fade (1 drawn, 0 gone)
uniform mat4 u_viewProjection;          // camera-relative
uniform vec3 u_chartX;                  // headings are from the chart's X axis (as the cards')

// A point in the tree's own frame (y up) in the world: turned by its heading
// as the cards' pictures are (see TreeCards), and sized.
vec3 treePoint(vec3 p, out vec3 x, out vec3 z) {
  x = normalize(u_chartX - a_up * dot(u_chartX, a_up));
  z = cross(x, a_up);
  float c = cos(a_tree.x), s = sin(a_tree.x);
  return a_base + (x * (p.x * c + p.z * s) + a_up * p.y + z * (p.z * c - p.x * s)) * a_tree.y;
}
${LogDepthGLSL}
`;

const lightingGLSL = `
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_moonColor;
uniform float u_coverage;   // 1: alpha to coverage (multisampled canvas), else a dither stands in
vec3 light(vec3 n, vec3 up, vec3 toEye) {
  float sun = max(dot(n, u_toSun) * 0.6 + 0.4, 0.0);
  float sky = 0.8 + 0.3 * dot(n, up);
  float through = pow(max(dot(-toEye, u_toSun), 0.0), 6.0) * 0.2;
  return u_ambient * sky + u_sunColor * (0.95 * sun + through) + u_moonColor * 0.6 * (0.5 + 0.5 * max(dot(n, up), 0.0));
}
bool covered(float alpha) {
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  return alpha >= (u_coverage > 0.5 ? 0.02 : dither);
}
`;

const spriteVertexShader = `#version 300 es
precision highp float;
invariant gl_Position;   // the same in the depth prepass and the colour pass (see CutOut)
layout (location = 0) in vec3 a_centre;   // the cluster's centre, in the tree's frame
layout (location = 1) in float a_reach;
layout (location = 2) in vec2 a_corner;
layout (location = 3) in vec2 a_cell;
uniform float u_crownHeight;              // the crown's middle, in the tree's frame
uniform vec2 u_atlasCells;
out vec2 v_uv;
out vec2 v_texel;                          // v_uv in atlas pixels, for sharpening the cut-out
out vec3 v_normal;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
${shared}
void main() {
  vec3 x, z;
  vec3 centre = treePoint(a_centre, x, z);
  vec3 toCamera = normalize(-centre);
  vec3 right = cross(a_up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : x;
  // Upright, unless seen from well above (as the cards).
  float tilt = smoothstep(0.35, 0.75, dot(toCamera, a_up));
  vec3 cardUp = normalize(mix(a_up, cross(toCamera, right), tilt));
  vec3 world = centre + (right * a_corner.x + cardUp * a_corner.y) * a_reach * a_tree.y;
  // Lit as part of the crown: out from its middle, a little towards the camera.
  vec3 out_ = treePoint(a_centre, x, z) - treePoint(vec3(0.0, u_crownHeight, 0.0), x, z);
  v_normal = normalize(normalize(out_ + a_up * 1e-3) * 0.8 + toCamera * 0.4 + a_up * 0.2);
  v_uv = (a_cell + a_corner * 0.5 + 0.5) / u_atlasCells;
  v_texel = (a_corner * 0.5 + 0.5) * ${CellPixels.toFixed(1)};
  v_up = a_up;
  v_fromCamera = world;
  v_fade = a_tree.z;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const spriteFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_texel;
in vec3 v_normal;
in vec3 v_up;
in vec3 v_fromCamera;
in float v_fade;
uniform sampler2D u_atlas;
out vec4 outColor;
${lightingGLSL}
void main() {
  vec4 picture = texture(u_atlas, v_uv);
  // Leaves cut out sharply, about a pixel wide (antialiased by coverage).
  float texels = min(length(dFdx(v_texel)), length(dFdy(v_texel)));
  float edge = max(min(texels, 1.0) * 0.3, 1e-3);
  float alpha = clamp((picture.a - 0.5) / edge + 0.5, 0.0, 1.0) * v_fade;
  //CUT
  if (!covered(alpha))
    discard;
  //END
  // A touch darker: measured against the same trees as cards, the clusters
  // (each lit as facing out from the crown) came out about 4% brighter.
  vec3 colour = picture.rgb * 0.96 * light(normalize(v_normal), normalize(v_up), normalize(-v_fromCamera));
  outColor = vec4(colour, u_coverage > 0.5 ? alpha : 1.0);
}`;

/** The clusters' colour pass after a depth prepass (see CutOut): no discard. */
const spriteColourFragmentShader = spriteFragmentShader.replace(/\/\/CUT[\s\S]*?\/\/END\n/, '').replace('u_coverage > 0.5 ? alpha : 1.0', '1.0');

/** The clusters' depth prepass (see CutOut): only whether the picture covers the pixel. */
const spriteDepthFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_atlas;
out vec4 outColor;
void main() {
  if (texture(u_atlas, v_uv).a < 0.5)
    discard;
  outColor = vec4(0.0);
}`;

const woodVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
out vec3 v_color;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
${shared}
void main() {
  vec3 x, z;
  vec3 world = treePoint(a_position, x, z);
  v_color = a_color * (0.45 + 0.55 * a_ao);
  v_up = a_up;
  v_fromCamera = world;
  v_fade = a_tree.z;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

/**
 * A tree drawn whole (Settings.TreeDistance3D; see DetailedTree): placed by
 * uniforms (one tree a draw), its own meshes as the wood is, and its
 * templates' instances below.
 */
const detailShared = `
uniform mat4 u_viewProjection;   // camera-relative
uniform vec3 u_chartX;           // headings are from the chart's X axis (as the cards')
uniform vec3 u_base;             // the tree's foot, relative to the camera
uniform vec3 u_up;
uniform vec2 u_tree;             // heading, size
out vec3 v_color;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
${LogDepthGLSL}
vec3 treePoint(vec3 p) {
  vec3 x = normalize(u_chartX - u_up * dot(u_chartX, u_up));
  vec3 z = cross(x, u_up);
  float c = cos(u_tree.x), s = sin(u_tree.x);
  return u_base + (x * (p.x * c + p.z * s) + u_up * p.y + z * (p.z * c - p.x * s)) * u_tree.y;
}
void place(vec3 local, vec3 colour, float ao) {
  vec3 world = treePoint(local);
  v_color = colour * (0.45 + 0.55 * ao);
  v_up = u_up;
  v_fromCamera = world;
  v_fade = 1.0;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}
`;

const detailWoodVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
${detailShared}
void main() {
  place(a_position, a_color, a_ao);
}`;

// A tube's segment (two rings: gl_VertexID's ring and side), or its tip
// (a cone: a ring and its apex, a round end's 0.65 radii out), from the
// rings worked out in the tree worker (Tubes.ts).
const detailTubeVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 0) in uint a_ring;   // instance: the segment's first ring, or the tip's (RoundTip: a round end)
uniform highp sampler2D u_rings;
uniform int u_sides;
uniform int u_tip;
${detailShared}
vec4 ringTexel(int ring, int k) { return texelFetch(u_rings, ivec2((ring % ${TubeRowRings}) * ${TubeTexels} + k, ring / ${TubeRowRings}), 0); }
void main() {
  int along = gl_VertexID / u_sides, side = gl_VertexID - along * u_sides;
  int ring = int(a_ring & 0x7fffffffu) + (u_tip == 1 ? 0 : along);
  vec4 t0 = ringTexel(ring, 0), t1 = ringTexel(ring, 1), t2 = ringTexel(ring, 2);
  vec3 tangent = t2.xyz, n = t1.xyz, b = cross(tangent, n);
  float angle = 6.28318530718 * float(side) / float(u_sides);
  vec3 local = u_tip == 1 && along == 1
    ? t0.xyz + tangent * (t0.w * ((a_ring & ${RoundTip >>> 0}u) != 0u ? 0.65 : 0.0))
    : t0.xyz + (n * cos(angle) + b * sin(angle)) * t0.w;
  uint packed = uint(t2.w);
  vec3 colour = vec3(float((packed >> 16) & 255u), float((packed >> 8) & 255u), float(packed & 255u)) / 255.0;
  place(local, colour, t1.w);
}`;

const detailTemplateVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;     // the template's
layout (location = 1) in vec3 a_color;        // spring (fruit: unripe)
layout (location = 2) in vec3 a_color2;       // summer (fruit: ripe)
layout (location = 3) in vec3 a_color3;       // autumn
layout (location = 4) in float a_ao;
layout (location = 5) in vec4 a_timeline;     // its own (a twig cluster's leaves come and go)
// An instance, Verdant's 24 bytes (DetailedInstanceBytes), decoded by the set's uniforms:
// (Read as four-component formats on 4-byte boundaries, which every GPU
// fetches as they are: odd ones, such as three 16-bit values or a lone
// half float, can make the browser convert the whole buffer behind the
// scenes on phones.)
layout (location = 6) in uvec4 a_placing;     // where it is on the tree (xyz, over u_positionMin/Range); w: its scale, a half float
layout (location = 7) in vec4 a_turn;         // its rotation, a quaternion
layout (location = 8) in vec4 a_look;         // ambient occlusion, colour multiplier (over u_colorRange), size, ripeness
layout (location = 9) in uvec2 a_bend;        // Verdant's bend: x its direction (two signed bytes), y its curvature (times u_bendMax)
uniform float u_season;
uniform vec4 u_seasonKeys;
uniform float u_fruit;
uniform float u_tint;
uniform vec4 u_positionMin;                   // xyz; w: sizes times this
uniform vec4 u_positionRange;                 // xyz; w: u_bendMax
uniform vec2 u_colorRange;
uniform vec2 u_thin;                          // thinned beyond x metres, to no fewer than y of them (see ThinNear)
${detailShared}
${DetailedRankGLSL}
float ramp(float a, float b) {
  return b <= a ? step(a, u_season) : clamp((u_season - a) / (b - a), 0.0, 1.0);
}
// Verdant's bend (its bendLeafVertex): the centre line turns towards
// (bx, by, 0) by th radians per unit along +z, a circular arc.
vec3 bend(vec3 p, vec3 b) {
  if (b.z < 1e-6)
    return p;
  float ph = b.z * p.z, c = cos(ph), s = sin(ph);
  float h = p.x * b.x + p.y * b.y;
  vec2 r = p.xy - h * b.xy;
  return vec3(r + ((1.0 - c) / b.z + h * c) * b.xy, s / b.z - h * s);
}
void main() {
  float there = u_season < a_timeline.z ? ramp(a_timeline.x, a_timeline.y) : 1.0 - ramp(a_timeline.z, a_timeline.w);
  if (there <= 0.0) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // gone (or not out yet): outside the view
    return;
  }
  // Thinned out further off (as many to a part of the screen as within
  // u_thin.x), by its rank; those left grown to make up the area.
  vec3 anchor = u_positionMin.xyz + vec3(a_placing.xyz) / 65535.0 * u_positionRange.xyz;
  float far = length(treePoint(anchor));
  float keep = clamp(u_thin.x * u_thin.x / max(far * far, 1e-6), u_thin.y, 1.0);
  if (detailedRank(a_placing.xyz) >= keep) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  uvec2 bytes = uvec2(a_bend.x & 255u, a_bend.x >> 8u);
  vec2 to = vec2(ivec2(bytes)) - vec2(greaterThanEqual(bytes, uvec2(128u))) * 256.0;   // signed
  vec3 p = bend(a_position, vec3(max(to / 127.0, -1.0), float(a_bend.y) / 65535.0 * u_positionRange.w));
  vec4 q = normalize(a_turn);
  p += 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p);
  float scale = unpackHalf2x16(a_placing.w).x / sqrt(keep);
  vec3 local = anchor + p * (scale * a_look.z * u_positionMin.w);
  vec3 colour = u_fruit > 0.5 ? mix(a_color, a_color2, a_look.w)
    : u_season < u_seasonKeys.z ? mix(a_color, a_color2, ramp(u_seasonKeys.x, u_seasonKeys.y))
    : mix(a_color2, a_color3, ramp(u_seasonKeys.z, u_seasonKeys.w));
  float multiplier = mix(u_colorRange.x, u_colorRange.y, a_look.y);
  place(local, min(colour * multiplier, vec3(1.0)) * u_tint, a_look.x * a_ao);
}`;

// Trees drawn whole are solid: no discard (nor alpha to coverage), so the
// GPU can skip pixels hidden behind nearer leaves before shading them (a
// shader that can discard turns that off, and a crown is many layers deep).
const detailFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
in vec3 v_up;
in vec3 v_fromCamera;
in float v_fade;
out vec4 outColor;
${lightingGLSL}
void main() {
  // Faceted: the normal from how the surface turns across the pixel.
  vec3 n = normalize(cross(dFdx(v_fromCamera), dFdy(v_fromCamera)));
  vec3 toEye = normalize(-v_fromCamera);
  if (dot(n, toEye) < 0.0) n = -n;
  outColor = vec4(v_color * light(n, normalize(v_up), toEye), 1.0);
}`;

const bakeVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
uniform mat4 u_viewProjection;
out vec3 v_color;
${TreeInstanceGLSL}
void main() {
  vec3 position, colour;
  float ao;
  treeVertex(a_position, a_color, a_ao, position, colour, ao);
  v_color = colour * (0.45 + 0.55 * ao);
  gl_Position = u_viewProjection * vec4(position, 1.0);
}`;

const bakeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
out vec4 outColor;
void main() { outColor = vec4(v_color, 1.0); }`;

/** A tree placed near the player. */
interface Placed {
  /** Its foot (world position, doubles), and up there. */
  base: vec3;
  up: vec3;
  species: number;
  yaw: number;
  size: number;
  /** Its own number (as the cards'): where it switches between card and 3D. */
  order: number;
  /**
   * World to the tree's own frame (metres before its size; y up, turned by
   * its heading): its bounding box there is its species' Box, so a point is
   * tested against that (oriented) box with one transform. In doubles, for
   * world positions.
   */
  toTree: mat4;
}

/** A point in a tree's own frame (see Placed.toTree), reused. */
const inTree = new Float64Array(3) as unknown as vec3;

/** How far `point` (world, doubles) is outside the tree's bounding box, metres (0 inside it). */
function OutsideTree(tree: Placed, box: TreeMesh['Box'], point: ReadonlyVec3) {
  const p = vec3.transformMat4(inTree, point, tree.toTree);
  const dx = Math.max(box[0] - p[0], 0, p[0] - box[3]);
  const dy = Math.max(box[1] - p[1], 0, p[1] - box[4]);
  const dz = Math.max(box[2] - p[2], 0, p[2] - box[5]);
  return Math.hypot(dx, dy, dz) * tree.size;
}

/** The matrix from the world to a tree's own frame (Placed.toTree): the inverse of how it's drawn (the shaders' treePoint). */
function ToTree(base: ReadonlyVec3, up: ReadonlyVec3, chartX: ReadonlyVec3, yaw: number, size: number): mat4 {
  const along = vec3.dot(chartX, up);
  const x = vec3.normalize(vec3.create(), [chartX[0] - up[0] * along, chartX[1] - up[1] * along, chartX[2] - up[2] * along]);
  const z = vec3.cross(vec3.create(), x, up);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // The tree's own axes in the world (each a row: they're at right angles).
  const axes = [
    [x[0] * c - z[0] * s, x[1] * c - z[1] * s, x[2] * c - z[2] * s],
    [up[0], up[1], up[2]],
    [x[0] * s + z[0] * c, x[1] * s + z[1] * c, x[2] * s + z[2] * c],
  ];
  const m = new Float64Array(16) as unknown as mat4;
  axes.forEach((axis, row) => {
    for (let k = 0; k < 3; k++)
      m[k * 4 + row] = axis[k] / size;
    m[12 + row] = -(axis[0] * base[0] + axis[1] * base[1] + axis[2] * base[2]) / size;
  });
  m[15] = 1;
  return m;
}

export default class NearTrees {
  private readonly gl: WebGL2RenderingContext;
  /** The clusters' programs for each pass (see CutOut), and their uniforms. */
  private readonly spritePrograms: Record<CutOutPass, { program: WebGLProgram, u: Record<string, WebGLUniformLocation | null> }>;
  private readonly woodProgram: WebGLProgram;
  private readonly woodUniforms: Record<string, WebGLUniformLocation>;
  /** Per tree, once baked: sprite and wood (trunk and limbs) vertex arrays, counts, instances buffer, crown height, buffers. */
  private species: ({ sprites: WebGLVertexArrayObject, spriteCount: number, wood: WebGLVertexArrayObject, woodCount: number,
    instances: WebGLBuffer, crownHeight: number, height: number, radius: number, box: TreeMesh['Box'], buffers: WebGLBuffer[] } | undefined)[] = [];
  private atlas: WebGLTexture | null = null;
  private atlasCells: [number, number] = [1, 1];
  private placed: Placed[] = [];
  /** Each grid cell's tree (or none), as place found it, for the chart's version `cacheFor` (so moving on only works out the cells newly in reach). */
  private readonly cache = new Map<string, Placed | null>();
  private cacheFor = NaN;
  /** Whether cells ahead are still to be worked out (see Prefetch). */
  private prefetching = false;
  private placedFor = '';
  private readonly instanceData = new Float32Array(1024 * InstanceFloats);
  /** Trees drawn last frame. */
  TreesDrawn = 0;

  /**
   * Whether the canvas is multisampled (for alpha to coverage). Asked once:
   * a query like getParameter makes the page wait for the GPU process to
   * catch up, which on some phones cost most of a frame when done each one.
   */
  private readonly multisampled: boolean;

  /**
   * Trees drawn whole (Settings.TreeDistance3D): the trees as the tree
   * worker sent them for a season (asked for with RequestDetailed); their
   * templates' and each tree's buffers, uploaded the first time a tree of
   * that kind is drawn whole, and let go when the setting goes off or the
   * season moves on; and this frame's (see Prepare).
   */
  private detailed: { season: number, trees: DetailedTree[] } | null = null;
  private detailedRequested = NaN;
  private readonly templates = new Map<string, DetailedTemplate>();
  private readonly templateBuffers = new Map<string, { fruit: boolean, parts: { vertices: WebGLBuffer, indices: WebGLBuffer, count: number }[] }>();
  private readonly detailedBuffers = new Map<number, {
    wood: WebGLVertexArrayObject, woodCount: number, orderCounts: number[], seasonKeys: number[], tint: number,
    sets: DetailedSetBuffers[], buffers: WebGLBuffer[], chunks: Float32Array, woodChunks: Float32Array, woodRanges: Uint32Array,
    tubes: TubeBuffers,
  }>();
  /** Per side count (TubeSides): a segment's triangles (two rings), and a tip's (a ring and its apex). */
  private readonly tubeGrids: { segment: WebGLBuffer, segmentCount: number, tip: WebGLBuffer, tipCount: number }[];
  /** The trees drawn whole this frame, and how many of their own meshes' indices (OrderCounts: all, for the ones the camera or player is in). */
  /** Trees drawn whole this frame: where, and per set the runs of its instances drawn (first, count, ...: see Prepare). */
  private detailedNow: { tree: number, base: number[], up: ReadonlyVec3, yaw: number, size: number, inside: boolean, runs: number[][], woodRuns: number[], tubeRuns: TubeRuns }[] = [];
  /** Tube segments and tips drawn last frame (for checking the cost), and their triangles. */
  readonly TubesDrawn = [0, 0];
  /** Whether trees drawn whole leave out the parts of their crowns off screen, and thin out those further off (for measuring). */
  Cull = true;
  Thin = true;
  /** Instances of templates drawn whole this frame, and in those trees in all. */
  readonly DetailedInstances = [0, 0];
  /** The trees drawn whole last frame, by where they stand (`placed` is worked out again as the player moves). */
  private wholeLast = new Set<string>();
  private readonly detailWoodProgram: WebGLProgram;
  private readonly detailTemplateProgram: WebGLProgram;
  private readonly detailWoodUniforms: Record<string, WebGLUniformLocation>;
  private readonly detailTubeProgram: WebGLProgram;
  private readonly detailTubeUniforms: Record<string, WebGLUniformLocation>;
  private readonly detailTemplateUniforms: Record<string, WebGLUniformLocation>;
  /** Asks for the trees whole in a season (TreeCards: from the tree worker; the reply comes to SetDetailed). */
  RequestDetailed: ((season: number, only?: number) => void) | null = null;

  constructor(gl: WebGL2RenderingContext) {
    this.multisampled = !!gl.getContextAttributes()?.antialias;
    this.gl = gl;
    // (The trunk and limbs are solid: no discard, so the early depth test works.)
    this.woodProgram = CreateShaderProgram(gl, woodVertexShader, detailFragmentShader);
    this.detailWoodProgram = CreateShaderProgram(gl, detailWoodVertexShader, detailFragmentShader);
    this.detailTemplateProgram = CreateShaderProgram(gl, detailTemplateVertexShader, detailFragmentShader);
    const common = ['u_viewProjection', 'u_chartX', 'u_logDepthFar', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonColor', 'u_coverage'];
    // (Whole trees are solid: no u_coverage.)
    const detail = [...common.filter((name) => name !== 'u_coverage'), 'u_base', 'u_up', 'u_tree'];
    this.detailWoodUniforms = Object.fromEntries(detail.map((name) => [name, GetUniformLocation(gl, this.detailWoodProgram, name)]));
    this.detailTubeProgram = CreateShaderProgram(gl, detailTubeVertexShader, detailFragmentShader);
    this.detailTubeUniforms = Object.fromEntries([...detail, 'u_rings', 'u_sides', 'u_tip'].map((name) => [name, GetUniformLocation(gl, this.detailTubeProgram, name)]));
    this.tubeGrids = TubeSides.map((sides) => {
      const segment: number[] = [], tip: number[] = [];
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides;
        segment.push(i, next, sides + next, i, sides + next, sides + i);
        tip.push(i, next, sides);
      }
      const buffer = (data: number[]) => {
        const b = gl.createBuffer()!;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint16Array.from(data), gl.STATIC_DRAW);
        return b;
      };
      return { segment: buffer(segment), segmentCount: segment.length, tip: buffer(tip), tipCount: tip.length };
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.detailTemplateUniforms = Object.fromEntries([...detail, 'u_season', 'u_seasonKeys', 'u_fruit', 'u_tint', 'u_positionMin', 'u_positionRange', 'u_colorRange', 'u_thin']
      .map((name) => [name, GetUniformLocation(gl, this.detailTemplateProgram, name)]));
    const spriteNames = [...common, 'u_crownHeight', 'u_atlasCells', 'u_atlas'];
    const sprite = (fragment: string) => {
      const program = CreateShaderProgram(gl, spriteVertexShader, fragment);
      return { program, u: UniformsOf(gl, program, spriteNames) };
    };
    this.spritePrograms = { smooth: sprite(spriteFragmentShader), depth: sprite(spriteDepthFragmentShader), colour: sprite(spriteColourFragmentShader) };
    this.woodUniforms = Object.fromEntries(common.filter((name) => name !== 'u_coverage').map((name) => [name, GetUniformLocation(gl, this.woodProgram, name)]));
  }

  /**
   * Bakes the cluster pictures and uploads each tree's trunk and limbs,
   * from the tree worker's meshes (in TreeCards.Trees order), a tree a
   * frame, into new ones; the trees drawn meanwhile are the ones before.
   * Resolves to a function that swaps the new ones in and lets the old
   * ones go, for TreeCards to call when its pictures of the same trees are
   * ready too. Leaves the default framebuffer and viewport bound.
   */
  async Bake(trees: TreeMesh[], templates: TreeTemplate[]): Promise<() => void> {
    const { gl } = this;
    const gpuTemplates = await UploadTreeTemplates(gl, templates);
    const species: NearTrees['species'] = [];
    let atlas: WebGLTexture | null = null;
    for (let t = 0; t < trees.length; t++) {
      const { entry, levels } = await this.bakeTree(trees[t], gpuTemplates, t);
      atlas ??= CreateCardAtlas(gl, AtlasColumns * CellPixels, trees.length * RowsPerTree * CellPixels, levels.length);
      await UploadCardLevels(gl, atlas, levels, 0, t * RowsPerTree * CellPixels, AtlasColumns * CellPixels, RowsPerTree * CellPixels);
      species[t] = entry;
    }
    ReleaseTreeTemplates(gl, gpuTemplates);
    return () => {
      this.species.forEach((old) => old && this.releaseSpecies(old));
      if (this.atlas)
        gl.deleteTexture(this.atlas);
      this.species = species;
      this.atlas = atlas;
      this.atlasCells = [AtlasColumns, trees.length * RowsPerTree];
    };
  }

  /**
   * Bakes tree `index` (of `count`: TreeCards.Trees) alone, as it's grown
   * (see TreeCards.startGrowing), and draws it from then on: the trees
   * close up come in one by one, as the cards do (a tree not ready yet
   * drawn as its species' first, if that is: see Prepare).
   */
  async BakeTree(index: number, count: number, tree: TreeMesh, templates: TreeTemplate[]) {
    const { gl } = this;
    const gpuTemplates = await UploadTreeTemplates(gl, templates);
    const { entry, levels } = await this.bakeTree(tree, gpuTemplates, index);
    ReleaseTreeTemplates(gl, gpuTemplates);
    if (!this.atlas) {
      this.atlas = CreateCardAtlas(gl, AtlasColumns * CellPixels, count * RowsPerTree * CellPixels, levels.length);
      this.atlasCells = [AtlasColumns, count * RowsPerTree];
    }
    await UploadCardLevels(gl, this.atlas, levels, 0, index * RowsPerTree * CellPixels, AtlasColumns * CellPixels, RowsPerTree * CellPixels);
    const old = this.species[index];
    if (old)
      this.releaseSpecies(old);
    this.species[index] = entry;
  }

  /** Whether tree `index` (TreeCards.Trees) is drawn close up yet (see BakeTree). */
  Ready(index: number) {
    return !!this.atlas && !!this.species[index];
  }

  private releaseSpecies(old: NonNullable<NearTrees['species'][number]>) {
    const { gl } = this;
    gl.deleteVertexArray(old.sprites);
    gl.deleteVertexArray(old.wood);
    old.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  }

  /**
   * A tree's cluster pictures, as its block of the atlas (`slot`: its
   * RowsPerTree rows, from slot * RowsPerTree) and their mipmaps, ready to
   * upload there; and the tree's trunk and limbs uploaded, with its
   * sprites pointing at that block.
   */
  private async bakeTree(tree: TreeMesh, gpuTemplates: TemplatesOnGPU, slot: number) {
    const { gl } = this;
    const width = AtlasColumns * CellPixels, height = RowsPerTree * CellPixels;
    const target = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.clearColor(Background[0], Background[1], Background[2], 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const bake = CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader);
    const viewProjectionLocation = GetUniformLocation(gl, bake, 'u_viewProjection');
    const instancedLocation = GetUniformLocation(gl, bake, 'u_instanced');
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();

    // The whole tree: its own meshes (its trunk and limbs, and its clusters, by index ranges) and its copies of templates.
    const onGPU = await UploadTree(gl, tree, gpuTemplates);
    await NextFrame();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(bake);
    gl.uniform1i(instancedLocation, 0);

    // Each cluster seen from outside the crown, framed by its reach.
    const sprites: number[] = [];
    for (let k = 0, cell = 0; k < tree.Clusters.length && cell < AtlasColumns * RowsPerTree; k += ClusterFloats, cell++) {
      const [cx, cy, cz, reach, ox, oz, first, count] = tree.Clusters.subarray(k, k + ClusterFloats);
      const column = cell % AtlasColumns, row = Math.floor(cell / AtlasColumns);
      mat4.ortho(projection, -reach, reach, -reach, reach, 0.05, reach * 8);
      mat4.lookAt(view, [cx + ox * reach * 4, cy, cz + oz * reach * 4], [cx, cy, cz], [0, 1, 0]);
      mat4.multiply(viewProjection, projection, view);
      gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
      gl.viewport(column * CellPixels, row * CellPixels, CellPixels, CellPixels);
      DrawTreeOwn(gl, onGPU, first, count);
      const cluster = k / ClusterFloats;
      for (const set of onGPU.sets)
        DrawTreeCopies(gl, set, set.runs[cluster * 2], set.runs[cluster * 2 + 1], instancedLocation);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
        sprites.push(cx, cy, cz, reach, x, y, column, slot * RowsPerTree + row);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.CULL_FACE);
    gl.deleteProgram(bake);
    ReleaseTree(gl, onGPU);

    // Only the trunk and limbs are drawn from here on (the rest is in the
    // pictures): just their vertices (the first ones: the wood mesh comes
    // first) and triangles are kept.
    const woodIndices = tree.Indices.subarray(0, tree.WoodIndexCount);
    const woodVertexCount = woodIndices.reduce((most, i) => Math.max(most, i + 1), 0);
    const woodVertexBuffer = gl.createBuffer()!, woodIndexBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, woodVertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, tree.Vertices.subarray(0, woodVertexCount * TreeFloatsPerVertex), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woodIndexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, woodIndices, gl.STATIC_DRAW);

    const instances = gl.createBuffer()!, spriteVertices = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);
    const spriteArray = gl.createVertexArray()!;
    gl.bindVertexArray(spriteArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteVertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sprites), gl.STATIC_DRAW);
    const stride = SpriteFloats * 4;
    [[0, 3, 0], [1, 1, 3], [2, 2, 4], [3, 2, 6]].forEach(([location, size, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
    });
    this.bindInstances(instances);
    const wood = gl.createVertexArray()!;
    gl.bindVertexArray(wood);
    gl.bindBuffer(gl.ARRAY_BUFFER, woodVertexBuffer);
    const woodStride = TreeFloatsPerVertex * 4;
    [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([location, size, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, woodStride, offset * 4);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woodIndexBuffer);
    this.bindInstances(instances);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const entry = {
      sprites: spriteArray, spriteCount: sprites.length / SpriteFloats,
      wood, woodCount: tree.WoodIndexCount,
      instances, crownHeight: tree.Height * 0.6, height: tree.Height, radius: tree.Radius, box: tree.Box,
      buffers: [woodVertexBuffer, woodIndexBuffer, instances, spriteVertices],
    };

    // Read back and made into mipmaps without holding up a frame.
    const [pixels] = await ReadPixelsAsync(gl, framebuffer, 1, width, height);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(depth);
    gl.deleteTexture(target);
    const levels = await CardMipsAsync(pixels, width, height, AtlasColumns, RowsPerTree, CellPixels, MaxLevel, Background, 0.6);
    return { entry, levels };
  }

  /**
   * The trees whole in a season, from the tree worker (see RequestDetailed;
   * or one of them: see RequestDetailedTree): kept, and uploaded tree by
   * tree as they're drawn.
   */
  SetDetailed(reply: DetailedReply) {
    if (reply.detailedSeason !== this.detailedRequested || Settings.TreeDistance3D <= 0)
      return;
    for (const template of reply.templates)
      this.templates.set(template.Id, template);
    if (reply.only !== undefined && this.detailed?.season === reply.detailedSeason) {
      this.detailed.trees[reply.only] = reply.trees[0];
      return;
    }
    this.dropDetailed(false);
    const trees: DetailedTree[] = [];
    if (reply.only !== undefined)
      trees[reply.only] = reply.trees[0];
    this.detailed = { season: reply.detailedSeason, trees: reply.only !== undefined ? trees : reply.trees };
  }

  /**
   * Asks for tree `index` whole in `season` alone, as it's grown (see
   * TreeCards.startGrowing), so it can be drawn whole before the rest are
   * (if trees are drawn in 3D at all).
   */
  RequestDetailedTree(season: number, index: number) {
    if (Settings.TreeDistance3D <= 0 || !this.RequestDetailed)
      return;
    this.detailedRequested = season;
    this.RequestDetailed(season, index);
  }

  /** Uploads tree `index`'s meshes and instances (and any templates of its not yet uploaded), if they aren't already. */
  private uploadDetailed(index: number) {
    const tree = this.detailed?.trees[index];
    const kept = this.detailedBuffers.get(index);
    if (kept) {
      // Most recently used last (a Map keeps insertion order).
      this.detailedBuffers.delete(index);
      this.detailedBuffers.set(index, kept);
      return;
    }
    if (!tree)
      return;
    const { gl } = this;
    // Room for it: the kind drawn whole longest ago goes (not one drawn now).
    while (this.detailedBuffers.size >= DetailedKept) {
      const [oldest, old] = this.detailedBuffers.entries().next().value!;
      this.detailedBuffers.delete(oldest);
      this.releaseDetailed(old);
    }
    // (Buffers are made with no vertex array bound: binding an index buffer
    // would otherwise change that array's.)
    const buffer = (target: number, data: ArrayBufferView) => {
      gl.bindVertexArray(null);
      const b = gl.createBuffer()!;
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return b;
    };
    const buffers: WebGLBuffer[] = [];
    // Its own meshes: as the wood (position, colour, ambient occlusion).
    const woodVertices = buffer(gl.ARRAY_BUFFER, tree.Vertices), woodIndices = buffer(gl.ELEMENT_ARRAY_BUFFER, tree.Indices);
    buffers.push(woodVertices, woodIndices);
    const wood = gl.createVertexArray()!;
    gl.bindVertexArray(wood);
    gl.bindBuffer(gl.ARRAY_BUFFER, woodVertices);
    [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([at, size, offset]) => {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, TreeFloatsPerVertex * 4, offset * 4);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woodIndices);
    gl.bindVertexArray(null);
    const sets: DetailedSetBuffers[] = [];
    for (const set of tree.Sets) {
      let template = this.templateBuffers.get(set.Template);
      if (!template) {
        const data = this.templates.get(set.Template);
        if (!data)
          continue;
        template = {
          fruit: data.Fruit,
          parts: data.Parts.map((part) => ({ vertices: buffer(gl.ARRAY_BUFFER, part.Vertices), indices: buffer(gl.ELEMENT_ARRAY_BUFFER, part.Indices), count: part.Indices.length })),
        };
        this.templateBuffers.set(set.Template, template);
      }
      const instances = buffer(gl.ARRAY_BUFFER, set.Instances);
      buffers.push(instances);
      const arrays = template.parts.map((part) => {
        const array = gl.createVertexArray()!;
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.vertices);
        [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9], [4, 1, 12], [5, 4, 13]].forEach(([at, size, offset]) => {
          gl.enableVertexAttribArray(at);
          gl.vertexAttribPointer(at, size, gl.FLOAT, false, DetailedTemplateFloats * 4, offset * 4);
        });
        this.instanceAttributes(instances, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.indices);
        return array;
      });
      sets.push({ arrays, pointedAt: arrays.map(() => 0), counts: template.parts.map((part) => part.count), instances: set.Count, buffer: instances, ranges: set.Ranges, fruit: template.fruit, decode: set.Decode });
    }
    // Its finer branches as tubes: the rings as a texture, and the segments
    // and tips as instances (each a vertex array, pointed at a run's first
    // as drawn: see pointTubes).
    const rings = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, rings);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const ringRows = Math.max(1, tree.TubeRings.length / (TubeRowRings * TubeTexels * 4));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TubeRowRings * TubeTexels, ringRows, 0, gl.RGBA, gl.FLOAT, tree.TubeRings.length ? tree.TubeRings : new Float32Array(TubeRowRings * TubeTexels * 4));
    gl.bindTexture(gl.TEXTURE_2D, null);
    const instanceArray = (data: Uint32Array) => {
      const instances = buffer(gl.ARRAY_BUFFER, data.length ? data : new Uint32Array(1));
      buffers.push(instances);
      const array = gl.createVertexArray()!;
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 4, 0);
      gl.vertexAttribDivisor(0, 1);
      return { array, instances };
    };
    const tubes: TubeBuffers = {
      rings, segments: instanceArray(tree.TubeSegments), tips: instanceArray(tree.TubeTips),
      segmentRanges: tree.TubeRanges, tipRanges: tree.TipRanges, radii: tree.TubeRadii,
    };
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.detailedBuffers.set(index, { wood, woodCount: tree.Indices.length, orderCounts: tree.OrderCounts, seasonKeys: tree.SeasonKeys, tint: tree.Tint, sets, buffers, chunks: tree.Chunks,
      woodChunks: tree.WoodChunks, woodRanges: tree.WoodRanges, tubes });
  }

  /** Lets go of the trees' whole buffers (the season's moved on), and with `all` their data and templates too (the setting's off). */
  private dropDetailed(all: boolean) {
    const { gl } = this;
    for (const tree of this.detailedBuffers.values())
      this.releaseDetailed(tree);
    this.detailedBuffers.clear();
    if (!all)
      return;
    for (const template of this.templateBuffers.values())
      template.parts.forEach((part) => { gl.deleteBuffer(part.vertices); gl.deleteBuffer(part.indices); });
    this.templateBuffers.clear();
    this.templates.clear();
    this.detailed = null;
    this.detailedRequested = NaN;
  }

  private releaseDetailed(tree: NearTrees['detailedBuffers'] extends Map<number, infer T> ? T : never) {
    const { gl } = this;
    gl.deleteVertexArray(tree.wood);
    gl.deleteVertexArray(tree.tubes.segments.array);
    gl.deleteVertexArray(tree.tubes.tips.array);
    gl.deleteTexture(tree.tubes.rings);
    tree.sets.forEach((set) => set.arrays.forEach((array) => gl.deleteVertexArray(array)));
    tree.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  }

  /**
   * A template's instance attributes (locations 6-9) from `instances`, from
   * instance `first` on, in the vertex array bound. (See
   * DetailedInstanceBytes and the shader's a_placing..a_bend: whole vectors
   * of four 16-bit or 8-bit values, or two 16-bit, each on a 4-byte
   * boundary.)
   */
  private instanceAttributes(instances: WebGLBuffer, first: number) {
    const { gl } = this, at0 = first * DetailedInstanceBytes;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    ([[6, 4, gl.UNSIGNED_SHORT, 0, true], [7, 4, gl.SHORT, 8, false], [8, 4, gl.UNSIGNED_BYTE, 16, false], [9, 2, gl.UNSIGNED_SHORT, 20, true]] as const)
      .forEach(([at, size, type, offset, integer]) => {
        gl.enableVertexAttribArray(at);
        if (integer)
          gl.vertexAttribIPointer(at, size, type, DetailedInstanceBytes, at0 + offset);
        else
          gl.vertexAttribPointer(at, size, type, true, DetailedInstanceBytes, at0 + offset);
        gl.vertexAttribDivisor(at, 1);
      });
  }

  /** Points a set's part's vertex array (bound) at its instances from `first` on (see instanceAttributes), if it isn't already. */
  private pointInstances(set: DetailedSetBuffers, part: number, first: number) {
    if (set.pointedAt[part] === first)
      return;
    this.instanceAttributes(set.buffer, first);
    set.pointedAt[part] = first;
  }

  /** Per-tree attributes (locations 4-6) from `instances`, one per instance. */
  private bindInstances(instances: WebGLBuffer) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    const stride = InstanceFloats * 4;
    [[4, 0], [5, 3], [6, 6]].forEach(([location, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, stride, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    });
  }

  /**
   * The trees near the player's spot on the chart, as the cards' placement
   * shader places them (TreeCards placeVertexShader, its finest ring).
   */
  private place(pu: number, pv: number, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }) {
    const { Anchor: a, AxisX: ax, AxisZ: az } = chart;
    const ci = Math.round(pu / Spacing), cj = Math.round(pv / Spacing);
    const nearFadeEnd = NearFade()[1];
    const reach = Math.ceil((nearFadeEnd + Prefetch) / Spacing) + 1;
    const landAt = (u: number, v: number) => {
      const d = [0, 1, 2].map((k) => a[k] * Radius + ax[k] * u + az[k] * v);
      const length = Math.hypot(d[0], d[1], d[2]);
      const up = d.map((x) => x / length) as [number, number, number];
      return { up, land: TerrainHeight(up[0] * Radius, up[1] * Radius, up[2] * Radius) };
    };
    if (this.cacheFor !== chart.Version || this.cache.size > 6000) {
      this.cache.clear();
      this.cacheFor = chart.Version;
    }
    this.placed = [];
    let budget = PrefetchPerFrame, pending = false;
    for (let j = cj - reach; j <= cj + reach; j++)
      for (let i = ci - reach; i <= ci + reach; i++) {
        const u = (i + 0.1 + 0.8 * cellHash(i, j, 1)) * Spacing, v = (j + 0.1 + 0.8 * cellHash(i, j, 2)) * Spacing;
        const distance = Math.hypot(u - pu, v - pv);
        if (distance > nearFadeEnd + 6 + Prefetch)
          continue;
        const key = `${i} ${j}`;
        let tree = this.cache.get(key);
        if (tree === undefined) {
          // Those further out (ahead of where they're needed) a few at a time.
          if (distance > nearFadeEnd + 6 && budget-- <= 0) {
            pending = true;
            continue;
          }
          tree = this.treeAt(i, j, u, v, landAt, ax);
          this.cache.set(key, tree);
        }
        if (tree && distance <= nearFadeEnd + 6)
          this.placed.push(tree);
      }
    return pending;
  }

  /** The tree in grid cell (i, j), at (u, v) on the chart, as the cards' placement shader places it; or none. */
  private treeAt(i: number, j: number, u: number, v: number, landAt: (u: number, v: number) => { up: [number, number, number], land: number }, ax: ReadonlyVec3): Placed | null {
    const woods = wooded(u, v);
    if (cellHash(i, j, 6) > woods)
      return null;
    const { up, land } = landAt(u, v);
    const climate = Climate(up[0] * Radius, up[1] * Radius, up[2] * Radius);
    if (cellHash(i, j, 6) > woods * woodsDensity(climate) || cellHash(i, j, 7) > forestLand(land))
      return null;
    const rise = Math.hypot(landAt(u + 6, v).land - land, landAt(u, v + 6).land - land) / 6;
    if (rise > 0.6)
      return null;
    const species = treeSpecies(land, climate, cellHash(i, j, 8), cellHash(i, j, 5), cellHash(i, j, 11));
    const r = Radius + land - 0.4;
    const base = Position(Centre[0] + up[0] * r, Centre[1] + up[1] * r, Centre[2] + up[2] * r);
    const yaw = cellHash(i, j, 9) * Math.PI * 2, size = 0.9 + 0.45 * cellHash(i, j, 4);
    return {
      base, up: vec3.fromValues(up[0], up[1], up[2]),
      // The tree (species and variant) as the cards' placement shader picks it.
      species: species * Variants + Math.min(Math.floor(cellHash(i, j, 10) * Variants), Variants - 1),
      yaw, size,
      order: cellHash(i, j, 3),
      toTree: ToTree(base, up, ax, yaw, size),
    };
  }

  /** Each species' trees in reach this frame (see Prepare). */
  private readonly drawCounts: number[] = [];

  /** The crowns of the trees near the player this frame, for the exposure (AutoExposure): spheres, 4 numbers each (centre relative to the camera, radius). */
  readonly Crowns: number[] = [];

  /**
   * Places the trees near `around` (the player) and uploads them, relative
   * to the camera at `eye`: before the frame's drawing begins (see
   * Game.PrepareDraw), so no buffer changes while the frame is drawn.
   */
  Prepare(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }, around: ReadonlyVec3, season: number) {
    this.drawCounts.length = 0;
    this.detailedNow = [];
    this.Crowns.length = 0;
    if (!this.atlas)
      return;
    const { gl } = this;
    // Trees whole: their data for the season the pictures are of (asked for
    // once; until it comes, the last season's), or all let go when the
    // trees aren't drawn in 3D at all (Settings.TreeDistance3D 0).
    const detailedOn = Settings.TreeDistance3D > 0;
    if (!detailedOn) {
      if (this.detailed)
        this.dropDetailed(true);
    } else if (this.detailed?.season !== season && this.detailedRequested !== season && this.RequestDetailed && !Number.isNaN(season)) {
      this.detailedRequested = season;
      this.RequestDetailed(season);
    }
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;
    const key = `${chart.Version} ${Math.round(pu / Spacing)} ${Math.round(pv / Spacing)} ${Settings.TreeDistance3D}`;
    if (key !== this.placedFor || this.prefetching) {
      this.prefetching = this.place(pu, pv, chart);
      this.placedFor = key;
    }

    // Each tree as the one drawn for it: while they're still coming in one
    // by one, its species' first until its own is ready (as the cards do:
    // see TreeCards' u_trees); or none yet.
    const ready = (s: number) => this.species[s] ? s : this.species[s - s % Variants] ? s - s % Variants : -1;
    const placed = this.placed.flatMap((tree) => {
      const species = ready(tree.species);
      return species < 0 ? [] : species === tree.species ? [tree] : [{ ...tree, species }];
    });

    // The crowns, for the exposure: each a sphere round the upper part of
    // its box, relative to the camera.
    for (const tree of placed) {
      const kind = this.species[tree.species];
      if (!kind)
        continue;
      const box = kind.box, m = tree.toTree, size = tree.size;
      const local = [(box[0] + box[3]) / 2, box[4] * 0.6, (box[2] + box[5]) / 2];
      const radius = Math.max((box[3] - box[0]) / 2, (box[5] - box[2]) / 2, box[4] * 0.3) * size;
      // (The rows of toTree are the tree's axes over its size.)
      const centre = [0, 1, 2].map((k) => tree.base[k] - eye[k] + (m[k * 4] * local[0] + m[k * 4 + 1] * local[1] + m[k * 4 + 2] * local[2]) * size * size);
      this.Crowns.push(centre[0], centre[1], centre[2], radius);
    }

    // Each tree's bounds (a sphere round its crown, relative to the camera),
    // and whether any of it is on screen: trees off screen aren't drawn.
    const bounds = new Map<Placed, { centre: number[], radius: number, onScreen: boolean }>();
    for (const tree of placed) {
      const kind = this.species[tree.species];
      if (!kind)
        continue;
      const half = kind.height / 2 * tree.size, radius = Math.max(half, kind.radius * tree.size) * 1.1;
      const centre = [0, 1, 2].map((k) => tree.base[k] + tree.up[k] * half - eye[k]);
      bounds.set(tree, { centre, radius, onScreen: SphereOnScreen(viewProjection, centre, radius) });
    }
    // Every tree on screen whose crown is within DetailRange of the camera
    // or the player (the ship, or on foot: the chase camera is well behind
    // the ship), drawn whole (if there's data for it), nearest first; those
    // the camera or the player is inside first of all. One drawn whole last
    // frame stays so until StickyMetres further out, so one at the edge of
    // the range doesn't switch back and forth.
    const whole = new Set<Placed>();
    if (detailedOn && this.detailed) {
      const trees = this.detailed.trees;
      const wasWhole = this.wholeLast;
      // How far the camera and the player are outside the tree's bounding
      // box (0 inside it).
      const rank = (tree: Placed) => {
        const box = this.species[tree.species]!.box;
        const fromCrown = Math.min(OutsideTree(tree, box, eye), OutsideTree(tree, box, around));
        const toTrunk = Math.min(vec3.distance(tree.base, eye), vec3.distance(tree.base, around));
        if (fromCrown === 0)
          return -100 + toTrunk * 0.01;   // inside it: first
        return fromCrown + toTrunk * 0.01 - (wasWhole.has(TreeKey(tree)) ? StickyMetres : 0);
      };
      const ranks = new Map(placed.map((tree) => [tree, bounds.has(tree) ? rank(tree) : Infinity]));
      const candidates = placed.filter((tree) => trees[tree.species] && bounds.get(tree)?.onScreen && ranks.get(tree)! < DetailRange)
        .sort((a, b) => ranks.get(a)! - ranks.get(b)!);
      for (const tree of candidates) {
        whole.add(tree);
        this.uploadDetailed(tree.species);
        const base = [tree.base[0] - eye[0], tree.base[1] - eye[1], tree.base[2] - eye[2]];
        const buffers = this.detailedBuffers.get(tree.species);
        const inside = ranks.get(tree)! < 0;
        const { runs, woodRuns, tubeRuns } = buffers ? this.detailedRuns(buffers, viewProjection, chart.AxisX, base, tree.up, tree.yaw, tree.size, inside)
          : { runs: [], woodRuns: [], tubeRuns: { segments: [], tips: [] } };
        this.detailedNow.push({ tree: tree.species, base, up: tree.up, yaw: tree.yaw, size: tree.size, inside, runs, woodRuns, tubeRuns });
      }
    }
    this.wholeLast = new Set([...whole].map(TreeKey));

    // Each species' trees in reach, relative to the camera, with their fades.
    const counts = Array.from(this.species, () => 0);
    const lists = Array.from(this.species, () => [] as number[]);
    const nearFade = NearFade(), fade = 1;
    for (const tree of placed) {
      if (whole.has(tree) || vec3.distance(tree.base, around) >= NearSwitch(tree.order, nearFade) || !bounds.get(tree)?.onScreen)
        continue;
      lists[tree.species].push(tree.base[0] - eye[0], tree.base[1] - eye[1], tree.base[2] - eye[2], tree.up[0], tree.up[1], tree.up[2], tree.yaw, tree.size, fade);
      counts[tree.species]++;
    }
    this.species.forEach((species, s) => {
      if (!species)
        return;
      this.drawCounts[s] = Math.min(counts[s], this.instanceData.length / InstanceFloats);
      if (!counts[s])
        return;
      this.instanceData.set(lists[s].slice(0, this.instanceData.length));
      gl.bindBuffer(gl.ARRAY_BUFFER, species.instances);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instanceData, 0, Math.min(lists[s].length, this.instanceData.length));
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /**
   * What of a tree to draw whole (relative to the camera, as in the
   * shaders), as runs (first, count, ...), runs next to each other joined:
   * - Per set, its instances in the parts of its crown on screen (Cull),
   *   and of those only the bands a part keeps at its distance (Thin: see
   *   ThinBands; the shader thins them finer). Small sets are drawn whole.
   * - Its wood (in indices): in the parts on screen, the orders a part
   *   keeps at its distance (see FineWoodNear), and no finer than
   *   OutsideOrders unless the camera or the player is in the tree.
   * A tree all on screen and near is a draw a set and part, as before.
   */
  private detailedRuns(tree: { sets: DetailedSetBuffers[], chunks: Float32Array, woodChunks: Float32Array, woodRanges: Uint32Array, tubes: TubeBuffers },
    viewProjection: ReadonlyMat4, chartX: ReadonlyVec3, base: number[], up: ReadonlyVec3, yaw: number, size: number, inside: boolean) {
    const x = vec3.scaleAndAdd(vec3.create(), chartX, up, -vec3.dot(chartX, up));
    vec3.normalize(x, x);
    const z = vec3.cross(vec3.create(), x, up);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    /** How far the part `k` of `chunks` is from the camera (to its nearest), or -1 off screen (or none). */
    const distance = (chunks: Float32Array, k: number) => {
      const o = k * 4, radius = chunks[o + 3] * size;
      if (radius < 0)
        return -1;
      const px = chunks[o], py = chunks[o + 1], pz = chunks[o + 2];
      const centre = [0, 1, 2].map((a) => base[a] + (x[a] * (px * c + pz * s) + up[a] * py + z[a] * (pz * c - px * s)) * size);
      if (this.Cull && !SphereOnScreen(viewProjection, centre, radius))
        return -1;
      return Math.max(Math.hypot(centre[0], centre[1], centre[2]) - radius, 1e-3);
    };
    /** Joins slot runs: those of `ranges` (slots of DetailedChunks each) whose `wanted` says so. */
    const joined = (ranges: Uint32Array, wanted: (group: number, k: number) => boolean) => {
      const runs: number[] = [];
      for (let slot = 0; slot + 1 < ranges.length; slot++) {
        const first = ranges[slot], count = ranges[slot + 1] - first;
        if (!count || !wanted(Math.floor(slot / DetailedChunks), slot % DetailedChunks))
          continue;
        if (runs.length && runs[runs.length - 2] + runs[runs.length - 1] === first)
          runs[runs.length - 1] += count;
        else
          runs.push(first, count);
      }
      return runs;
    };
    // Per part of the crown, the bands it keeps (0: off screen).
    const bands: number[] = [];
    for (let k = 0; k < DetailedChunks; k++) {
      const near = distance(tree.chunks, k);
      const keep = near < 0 ? 0 : this.Thin ? Math.min(1, (ThinNear / near) ** 2) : 1;
      // The bands below what it keeps, and the one it's in.
      let kept = keep > 0 ? 1 : 0;
      while (kept && kept < ThinBands.length && ThinBands[kept - 1] < keep)
        kept++;
      bands.push(kept);
    }
    const runs = tree.sets.map((set) => set.instances * set.counts.reduce((a, b) => a + b, 0) < MinSplitVertices ? (bands.some((b) => b > 0) ? [0, set.instances] : [])
      : joined(set.ranges, (band, k) => band < bands[k]));
    // Per part of the wood, the orders it keeps.
    const orders: number[] = [];
    for (let k = 0; k < DetailedChunks; k++) {
      const near = distance(tree.woodChunks, k);
      let order = near < 0 ? -1 : OutsideOrders;
      if (inside && near >= 0)
        while (near < (this.Thin ? FineWoodNear / (order + 1 - OutsideOrders) : Infinity) && order < 32)
          order++;
      orders.push(order);
    }
    // Per order and part of the tubes, its sides (0: none): by the thickest
    // branch's size on screen at the part's nearest (see TubeSides).
    // (Metres a pixel at a metre: the projection's vertical scale is the
    // length of the view-projection's second row.)
    const scaleY = Math.hypot(viewProjection[1], viewProjection[5], viewProjection[9]);
    const pixel = 2 / (scaleY * this.gl.drawingBufferHeight);
    const nears = Array.from({ length: DetailedChunks }, (_, k) => distance(tree.woodChunks, k));
    const radii = tree.tubes.radii;
    const sidesOf = (order: number, k: number) => {
      const near = nears[k], radius = radii[order * DetailedChunks + k] * size;
      if (near < 0 || !(radius > 0))
        return 0;
      const across = near * pixel;   // metres a pixel there
      if (radius * 2 < across * TubeMinPixels)
        return 0;
      const most = order <= 1 ? 8 : 6;
      return TubeSides.find((sides) => sides === most || radius * (1 - Math.cos(Math.PI / sides)) < across * 0.5) ?? most;
    };
    const sides = Array.from({ length: radii.length }, (_, slot) => sidesOf(Math.floor(slot / DetailedChunks), slot % DetailedChunks));
    const tubeRuns: TubeRuns = {
      segments: TubeSides.map((count) => joined(tree.tubes.segmentRanges, (order, k) => sides[order * DetailedChunks + k] === count)),
      tips: TubeSides.map((count) => joined(tree.tubes.tipRanges, (order, k) => sides[order * DetailedChunks + k] === count)),
    };
    return { runs, woodRuns: joined(tree.woodRanges, (order, k) => order <= orders[k]), tubeRuns };
  }

  /**
   * Draws the trees near the player (placed by Prepare this frame, for the
   * same camera), fading in as the cards fade out.
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, chart: { AxisX: ReadonlyVec3 }, dayNight: DayNight, logDepthFar: number) {
    this.TreesDrawn = 0;
    if (!this.atlas || (!this.drawCounts.some((n) => n > 0) && !this.detailedNow.length))
      return;
    const { gl } = this;
    const smooth = Settings.SmoothFoliage && this.multisampled;
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, false);
    const setCommon = (u: Record<string, WebGLUniformLocation | null>) => {
      gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
      gl.uniform3fv(u.u_chartX, chart.AxisX);
      gl.uniform1f(u.u_logDepthFar, logDepthFar);
      gl.uniform3fv(u.u_toSun, dayNight.ToSun);
      gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
      gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
      gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
      gl.uniform1f(u.u_coverage ?? null, smooth ? 1 : 0);
    };
    // The trees drawn whole (nearest first): each its own meshes, then each
    // of its templates once for all its instances. Solid (see detailFragmentShader).
    this.DetailedInstances[0] = this.DetailedInstances[1] = 0;
    this.TubesDrawn[0] = this.TubesDrawn[1] = 0;
    for (const { tree, base, up, yaw, size, runs, woodRuns, tubeRuns } of this.detailedNow) {
      const buffers = this.detailedBuffers.get(tree);
      if (!buffers)
        continue;
      this.TreesDrawn++;
      const placeTree = (u: Record<string, WebGLUniformLocation | null>) => {
        setCommon(u);
        gl.uniform3f(u.u_base, base[0], base[1], base[2]);
        gl.uniform3fv(u.u_up, up);
        gl.uniform2f(u.u_tree, yaw, size);
      };
      gl.useProgram(this.detailWoodProgram);
      placeTree(this.detailWoodUniforms);
      gl.bindVertexArray(buffers.wood);
      for (let r = 0; r < woodRuns.length; r += 2)
        gl.drawElements(gl.TRIANGLES, woodRuns[r + 1], gl.UNSIGNED_INT, woodRuns[r] * 4);
      // Its finer branches: each run of segments (then tips) with the sides it has.
      const tu = this.detailTubeUniforms;
      gl.useProgram(this.detailTubeProgram);
      placeTree(tu);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, buffers.tubes.rings);
      gl.uniform1i(tu.u_rings, 0);
      for (const tip of [0, 1]) {
        const { array, instances } = tip ? buffers.tubes.tips : buffers.tubes.segments;
        gl.uniform1i(tu.u_tip, tip);
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        TubeSides.forEach((count, k) => {
          const runs = (tip ? tubeRuns.tips : tubeRuns.segments)[k];
          if (!runs.length)
            return;
          const grid = this.tubeGrids[k];
          gl.uniform1i(tu.u_sides, count);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tip ? grid.tip : grid.segment);
          for (let r = 0; r < runs.length; r += 2) {
            // (No base instance in WebGL 2: the instances are pointed at from the run's first.)
            gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 4, runs[r] * 4);
            gl.drawElementsInstanced(gl.TRIANGLES, tip ? grid.tipCount : grid.segmentCount, gl.UNSIGNED_SHORT, 0, runs[r + 1]);
            this.TubesDrawn[0] += runs[r + 1];
            this.TubesDrawn[1] += runs[r + 1] * (tip ? grid.tipCount : grid.segmentCount) / 3;
          }
        });
      }
      const u = this.detailTemplateUniforms;
      gl.useProgram(this.detailTemplateProgram);
      placeTree(u);
      gl.uniform1f(u.u_season, this.detailed?.season ?? 0.35);
      gl.uniform4fv(u.u_seasonKeys, buffers.seasonKeys);
      gl.uniform1f(u.u_tint, buffers.tint);
      gl.uniform2f(u.u_thin, ThinNear, this.Thin ? ThinBands[0] : 1);
      buffers.sets.forEach((set, s) => {
        const drawn = runs[s] ?? [];
        this.DetailedInstances[1] += set.instances;
        if (!drawn.length)
          return;
        gl.uniform1f(u.u_fruit, set.fruit ? 1 : 0);
        const d = set.decode;
        gl.uniform4f(u.u_positionMin, d.positionMin[0], d.positionMin[1], d.positionMin[2], d.scale);
        gl.uniform4f(u.u_positionRange, d.positionRange[0], d.positionRange[1], d.positionRange[2], d.bendMax);
        gl.uniform2f(u.u_colorRange, d.colorRange[0], d.colorRange[1]);
        set.arrays.forEach((array, part) => {
          gl.bindVertexArray(array);
          for (let r = 0; r < drawn.length; r += 2) {
            // (No base instance in WebGL 2: the instances are pointed at from the run's first.)
            this.pointInstances(set, part, drawn[r]);
            gl.drawElementsInstanced(gl.TRIANGLES, set.counts[part], gl.UNSIGNED_INT, 0, drawn[r + 1]);
            if (part === 0)
              this.DetailedInstances[0] += drawn[r + 1];
          }
        });
      });
    }

    // The other trees: their trunks and limbs (solid), then their clusters'
    // pictures (cut-outs: see CutOut).
    gl.useProgram(this.woodProgram);
    setCommon(this.woodUniforms);
    this.species.forEach((species, s) => {
      const count = this.drawCounts[s] ?? 0;
      if (!count || !species)
        return;
      this.TreesDrawn += count;
      gl.bindVertexArray(species.wood);
      gl.drawElementsInstanced(gl.TRIANGLES, species.woodCount, gl.UNSIGNED_INT, 0, count);
    });
    DrawCutOut(gl, smooth, (pass) => {
      const { program, u } = this.spritePrograms[pass];
      gl.useProgram(program);
      setCommon(u);
      gl.uniform2f(u.u_atlasCells, this.atlasCells[0], this.atlasCells[1]);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlas);
      gl.uniform1i(u.u_atlas, 0);
      this.species.forEach((species, s) => {
        const count = this.drawCounts[s] ?? 0;
        if (!count || !species)
          return;
        gl.uniform1f(u.u_crownHeight, species.crownHeight);
        gl.bindVertexArray(species.sprites);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, species.spriteCount, count);
      });
    });
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}

/**
 * Whether any of the sphere at `centre` (relative to the camera), `radius`
 * across, can be on screen: against the sides and near plane of the view
 * (camera-relative viewProjection; WebGL's clip depth is -w..w).
 */
/** A tree drawn whole's set of instances of a template, uploaded: a vertex array per part of the template, each pointed at its instances from `pointedAt` on. */
interface DetailedSetBuffers {
  arrays: WebGLVertexArrayObject[];
  pointedAt: number[];
  counts: number[];
  instances: number;
  buffer: WebGLBuffer;
  /** See DetailedTree.Sets' Ranges. */
  ranges: Uint32Array;
  fruit: boolean;
  decode: DetailedSetDecode;
}

function SphereOnScreen(m: ReadonlyMat4, centre: readonly number[], radius: number) {
  const [x, y, z] = centre;
  // Each plane from the matrix's rows: w + x, w - x, w + y, w - y, w + z.
  for (const [row, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) {
    const a = m[3] + sign * m[row], b = m[7] + sign * m[4 + row], c = m[11] + sign * m[8 + row], d = m[15] + sign * m[12 + row];
    if ((a * x + b * y + c * z + d) / Math.hypot(a, b, c) < -radius)
      return false;
  }
  return true;
}

/** Which tree this is (where it stands, to the decimetre: the same however often the trees round the player are placed again). */
function TreeKey(tree: { base: ArrayLike<number> }) {
  return `${Math.round(tree.base[0] * 10)} ${Math.round(tree.base[1] * 10)} ${Math.round(tree.base[2] * 10)}`;
}

/** A tree's tubes on the GPU (see uploadDetailed): its rings' texture, its segments' and tips' instances (each a vertex array), and the runs of each order and part (DetailedTree's). */
interface TubeBuffers {
  rings: WebGLTexture;
  segments: { array: WebGLVertexArrayObject, instances: WebGLBuffer };
  tips: { array: WebGLVertexArrayObject, instances: WebGLBuffer };
  segmentRanges: Uint32Array;
  tipRanges: Uint32Array;
  radii: Float32Array;
}

/** Per side count (TubeSides), the runs (first, count, ...) of a tree's tube segments, and of its tips, drawn with it this frame. */
interface TubeRuns {
  segments: number[][];
  tips: number[][];
}
