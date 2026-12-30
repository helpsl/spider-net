import { vec3, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import { ChartGLSL, ChartUniformNames, SetChartUniforms } from "../Chart";
import { Centre, Position, Radius } from "../Planet";
import TerrainHeights, { HeightsGLSL } from "../TerrainHeights";
import { BedrockGLSL, SiteGLSL } from "../trees/Woods";
import { OpenGLSL } from "./OpenLand";
import { StandGLSL, type Stand } from "../trees/Stand";
import { LitterCells } from "../trees/Litter";
import { Slots, StandSizeMost } from "../trees/TreeTypes";
import { TreeSpacing } from "../trees/Woods";

/**
 * How much of the ground is grass round the player (OpenLand's
 * openGrassShare): the 3D grass and its cards grow only as thick as it,
 * so where the open land is heath or bog or bare the grass drawn near
 * thins as the ground's colour (the terrain's openTint) says it should.
 *
 * A texture over the chart (Cells across, Cell metres a texel, wrapped:
 * a texel holds whichever cell was last worked out for it), worked out on
 * the GPU whenever the player's moved Step texels, the chart's moved or
 * the land's heights changed: not in every vertex of every tussock.
 *
 * And under the trees' crowns (the crown floor): the grass the light
 * through them leaves, from the trees as they stand round the player
 * (NearTrees.Stand): thin under a dense crown, gone under the densest
 * (beech, spruce), the forest floor showing; worked out again as they're
 * placed. Finer (FloorCell metres a texel), read between texels.
 */
const Cell = 4, Cells = 128, Step = 4;
const FloorCell = 2, FloorCells = 256;
/** How far from where it was worked out (the player) the crown floor holds (less than half its width, the cells it's worked out for moving by steps). */
const FloorReach = FloorCell * FloorCells / 2 - FloorCell * Step;

/**
 * Reading it: grassShareAt(w), the grass's share of the ground at chart
 * point w (1 till it's worked out); crownFloorAt(w), its share under the
 * trees' crowns alone, and crownFloorNear(w, fromCamera) with
 * litterNear(...), that and the fallen leaves there (CrownFloorGLSL: within
 * FloorReach of the player). The crown floor is two layers: the grass's
 * share and the litter's cover (R, G); and the litter's colour times its
 * cover (sqrt-coded linear albedo), so it's read between texels as it
 * should be, the cover and the colour together.
 */
export const CrownFloorGLSL = `
uniform lowp sampler2DArray u_crownFloor;
uniform bool u_crownFloorReady;
uniform vec3 u_crownFloorCentre;   // where the player was when it was worked out, from the camera
float crownFloorAt(vec2 w) {
  return u_crownFloorReady ? texture(u_crownFloor, vec3(w / ${(FloorCell * FloorCells).toFixed(1)}, 0.0)).r : 1.0;
}
// How far towards the edge of where it holds a point fromCamera from the camera is: 0 well within, 1 past it.
float crownFloorEdge(vec3 fromCamera) {
  return u_crownFloorReady ? smoothstep(${(FloorReach - 60).toFixed(1)}, ${FloorReach.toFixed(1)}, length(fromCamera - u_crownFloorCentre)) : 1.0;
}
// The grass's share at chart point w, fading to 1 (the open's) towards the edge of where it holds.
float crownFloorNear(vec2 w, vec3 fromCamera) {
  float edge = crownFloorEdge(fromCamera);
  return edge < 1.0 ? mix(crownFloorAt(w), 1.0, edge) : 1.0;
}
// The fallen leaves at chart point w: their colour (linear albedo) and how much of the ground they cover, fading out as crownFloorNear.
vec4 litterNear(vec2 w, vec3 fromCamera) {
  float edge = crownFloorEdge(fromCamera);
  if (edge >= 1.0)
    return vec4(0.0);
  vec2 uv = w / ${(FloorCell * FloorCells).toFixed(1)};
  float cover = texture(u_crownFloor, vec3(uv, 0.0)).g;
  vec3 coded = texture(u_crownFloor, vec3(uv, 1.0)).rgb;
  return cover > 0.004 ? vec4(coded * coded / cover, cover * (1.0 - edge)) : vec4(0.0);
}
`;
export const OpenMapGLSL = `
uniform lowp sampler2D u_openMap;
uniform bool u_openMapReady;
${CrownFloorGLSL}
float grassShareAt(vec2 w) {
  return (u_openMapReady ? texelFetch(u_openMap, ivec2(floor(w / ${Cell.toFixed(1)})) & ${Cells - 1}, 0).r : 1.0) * crownFloorAt(w);
}
`;

const vertexShader = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const fragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform ivec2 u_firstCell;   // the cell at the least indices of those round the player
out vec4 outShare;
${ChartGLSL}
${HeightsGLSL}
${SiteGLSL}
${BedrockGLSL}
${OpenGLSL}
void main() {
  ivec2 id = u_firstCell + ((ivec2(gl_FragCoord.xy) - u_firstCell) & ${Cells - 1});
  vec2 w = (vec2(id) + 0.5) * ${Cell.toFixed(1)};
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  vec4 ground;
  vec2 gradient;
  float land, climate;
  if (groundAt(w, ground, gradient)) {
    land = ground.x;
    climate = ground.w;
  } else {
    land = terrainHeight(u_anchorBase, u_anchorFraction + offset, ${Cell.toFixed(1)});
    climate = climateAt(u_anchorBase, u_anchorFraction + offset, ${Cell.toFixed(1)});
  }
  Site site = siteAt(up, land, climate, w, bedrockAt(u_anchorBase, u_anchorFraction + offset, ${Cell.toFixed(1)}));
  outShare = vec4(openGrassShare(site, w), 0.0, 0.0, 1.0);
}`;

// The grass under the crowns at each texel (OpenMapGLSL's crownFloorAt):
// each tree in the cells round it (the trees' grid; u_span each way, as far
// as the widest crown standing reaches) shades it as CanopyAt
// has its crown (NearTrees: full within 0.6 of its radius, none past it),
// letting through what its leaves do (u_crownLight: as through a cloud of
// them, at their leafiest); the grass as thick as that light lets it grow
// (most grasses want half the open sky's; under a tenth, none). And each
// one's fallen leaves (u_litter: a layer a slot, lying where u_litterFrames
// says in the tree's frame at size 1), turned and sized as the tree is
// (its yaw as PlaceTrees has it; the frame's z the chart's x across up,
// u_zSign whether that's the chart's z or against it): where they overlap,
// covering the ground as Verdant has them (1 - the product of what each
// leaves open), the colour their mean by cover; read at the floor's own
// scale (their pictures' mipmaps). Their fruit as well, while it lies
// (u_fruit: its colour, and the years it lies from its fall; u_season, the
// season here): where most of it fell up to that long ago.
const floorFragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform ivec2 u_firstCell;
uniform float u_crownLight[${Slots}];
uniform int u_span;
uniform lowp sampler2DArray u_litter;
uniform vec4 u_litterFrames[${Slots}];
uniform vec4 u_fruit[${Slots}];
uniform float u_season;
uniform float u_zSign;
layout(location = 0) out vec4 outFloor;
layout(location = 1) out vec4 outLitter;
float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}
${StandGLSL}
void main() {
  ivec2 id = u_firstCell + ((ivec2(gl_FragCoord.xy) - u_firstCell) & ${FloorCells - 1});
  vec2 w = (vec2(id) + 0.5) * ${FloorCell.toFixed(1)};
  ivec2 c0 = ivec2(floor(w / ${TreeSpacing.toFixed(1)})) - u_span;
  int side = 2 * u_span + 1;
  float light = 1.0, open = 1.0, weight = 0.0;
  vec3 colour = vec3(0.0);
  for (int k = 0; k < side * side; k++) {
    ivec2 c = c0 + ivec2(k % side, k / side);
    vec2 at, crown;
    int slot;
    if (!standing(c, at, crown, slot))
      continue;
    float cover = 1.0 - clamp((length(w - at) - 0.6 * crown.y) / (0.4 * crown.y), 0.0, 1.0);
    light *= 1.0 - cover * (1.0 - u_crownLight[slot]);
    vec4 frame = u_litterFrames[slot];
    if (frame.z <= 0.0)
      continue;
    // Into the tree's frame: its size (its crown's radius over its kind's), and its yaw.
    float size = crown.y / u_crowns[slot].y, yaw = cellHash(c, 9) * 6.2831853, co = cos(yaw), si = sin(yaw);
    vec2 d = (w - at) / size;
    d.y *= u_zSign;
    vec2 local = vec2(d.x * co - d.y * si, d.x * si + d.y * co);
    vec2 uv = (local - frame.xy) / (2.0 * frame.z) + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))))
      continue;
    // (The picture's texels to the floor's: its side 2 frame.z at size 1.)
    float lod = log2(${FloorCell.toFixed(1)} * ${LitterCells.toFixed(1)} / (2.0 * frame.z * size));
    vec4 fallen = textureLod(u_litter, vec3(uv, float(2 * slot)), lod);
    open *= 1.0 - fallen.a;
    colour += fallen.rgb * fallen.rgb * fallen.a;
    weight += fallen.a;
    vec4 fruit = u_fruit[slot];
    if (fruit.w < 0.0)
      continue;
    vec3 lying = textureLod(u_litter, vec3(uv, float(2 * slot + 1)), lod).rgb;
    vec2 fell = lying.gb * 2.0 - 1.0;
    // (Lying all year, or since it fell: the season since its fall, 0 to 1, under the years it lies.)
    float since = fract(u_season - atan(fell.y, fell.x) / 6.2831853);
    float lies = fruit.w <= 0.0 ? 1.0 : 1.0 - smoothstep(fruit.w * 0.8, fruit.w, since);
    float fruitCover = lying.r * lies;
    open *= 1.0 - fruitCover;
    colour += fruit.rgb * fruitCover;
    weight += fruitCover;
  }
  float covered = 1.0 - open;
  outFloor = vec4(smoothstep(0.1, 0.5, light), covered, 0.0, 1.0);
  outLitter = vec4(sqrt(weight > 0.0 ? colour / weight * covered : vec3(0.0)), 1.0);
}`;

type Chart = { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights };

export default class OpenMap {
  private readonly gl: WebGL2RenderingContext;
  private readonly texture: WebGLTexture;
  private readonly framebuffer: WebGLFramebuffer;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly uniforms: Record<string, WebGLUniformLocation>;
  /** What it was worked out for (the player's cell, the chart, the heights); '' none yet. */
  private key = '';
  /** The crown floor (see FloorCell): its texture, and what it was worked out for (the player's cell, the chart, the stand). */
  private readonly floor: { texture: WebGLTexture, framebuffer: WebGLFramebuffer, program: WebGLProgram, uniforms: Record<string, WebGLUniformLocation | null>, key: string, centre: vec3 };

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, Cells, Cells);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.vao = gl.createVertexArray()!;
    this.uniforms = Object.fromEntries(['u_firstCell', ...ChartUniformNames, ...TerrainHeights.UniformNames]
      .map((name) => [name, gl.getUniformLocation(this.program, name)])) as Record<string, WebGLUniformLocation>;

    const floor = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, floor);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, FloorCells, FloorCells, 2);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    // (Both layers in one pass: see CrownFloorGLSL.)
    const floorFramebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, floorFramebuffer);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, floor, 0, 0);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, floor, 0, 1);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const floorProgram = CreateShaderProgram(gl, vertexShader, floorFragmentShader);
    this.floor = {
      texture: floor, framebuffer: floorFramebuffer, program: floorProgram, key: '', centre: vec3.create(),
      uniforms: Object.fromEntries(['u_firstCell', 'u_stand', 'u_crowns', 'u_crownLight', 'u_span', 'u_litter', 'u_litterFrames', 'u_fruit', 'u_season', 'u_zSign'].map((name) => [name, gl.getUniformLocation(floorProgram, name)])),
    };
  }

  /** OpenMapGLSL's uniform names. */
  static readonly UniformNames = ['u_openMap', 'u_openMapReady', 'u_crownFloor', 'u_crownFloorReady'] as const;

  /** Works it out again round `around` (the player), if they've moved far enough or the land's changed, and the crown floor if the trees standing round them (`stand`) have: before the frame's drawing. */
  Update(eye: ReadonlyVec3, chart: Chart, around: ReadonlyVec3, stand: Stand, season: number) {
    const { gl } = this;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, chart.Anchor);
    this.updateFloor(chart, stand, [vec3.dot(fromCentre, chart.AxisX), vec3.dot(fromCentre, chart.AxisZ)].map((x) => Math.round(Radius * x / along / (FloorCell * Step)) * Step), around, season);
    if (!chart.Heights?.Ready)
      return;
    const cell = [vec3.dot(fromCentre, chart.AxisX), vec3.dot(fromCentre, chart.AxisZ)].map((x) => Math.round(Radius * x / along / (Cell * Step)) * Step);
    const key = `${cell[0]} ${cell[1]} ${chart.Version} ${chart.Heights.Stamp}`;
    if (key === this.key)
      return;
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, Cells, Cells);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    SetChartUniforms(gl, this.uniforms, eye, chart);
    chart.Heights.Bind(this.uniforms, 2);
    gl.uniform2i(this.uniforms.u_firstCell, cell[0] - Cells / 2, cell[1] - Cells / 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend)
      gl.enable(gl.BLEND);
    if (scissor)
      gl.enable(gl.SCISSOR_TEST);
    this.key = key;
  }

  /** The crown floor round the player's cell (on the floor's grid), worked out again if it or the stand has changed. */
  private updateFloor(chart: Chart, stand: Stand, cell: number[], around: ReadonlyVec3, season: number) {
    const { gl, floor } = this;
    // (Again as the season moves on, for the fruit: by a hundredth of a year, about four days.)
    season = Math.round(season * 100) / 100;
    const key = `${cell[0]} ${cell[1]} ${chart.Version} ${stand.Stamp} ${season}`;
    if (key === floor.key)
      return;
    // (Trees placed on another chart (it's just moved): none till they're placed again.)
    if (stand.Chart !== chart.Version) {
      floor.key = '';
      return;
    }
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, floor.framebuffer);
    gl.viewport(0, 0, FloorCells, FloorCells);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(floor.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, stand.Texture);
    gl.uniform1i(floor.uniforms.u_stand, 0);
    gl.uniform2fv(floor.uniforms.u_crowns, stand.Crowns);
    gl.uniform1fv(floor.uniforms.u_crownLight, stand.Light);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, stand.Litter);
    gl.uniform1i(floor.uniforms.u_litter, 1);
    gl.uniform4fv(floor.uniforms.u_litterFrames, stand.LitterFrames);
    gl.uniform4fv(floor.uniforms.u_fruit, stand.Fruit);
    gl.uniform1f(floor.uniforms.u_season, season);
    const across = vec3.cross(vec3.create(), chart.AxisX, chart.Anchor);
    gl.uniform1f(floor.uniforms.u_zSign, vec3.dot(across, chart.AxisZ) < 0 ? -1 : 1);
    // (Cells each way, as far as the widest crown or litter standing reaches: a tree stands at least 0.1 of one in from its cell's edge.)
    let widest = 0;
    for (let slot = 0; slot < Slots; slot++) {
      const frame = stand.LitterFrames.subarray(slot * 4, slot * 4 + 4);
      widest = Math.max(widest, stand.Crowns[slot * 2 + 1] * StandSizeMost, frame[2] > 0 ? (Math.hypot(frame[0], frame[1]) + frame[2] * Math.SQRT2) * StandSizeMost : 0);
    }
    gl.uniform1i(floor.uniforms.u_span, Math.min(4, Math.ceil(widest / TreeSpacing - 0.1)));
    gl.uniform2i(floor.uniforms.u_firstCell, cell[0] - FloorCells / 2, cell[1] - FloorCells / 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend)
      gl.enable(gl.BLEND);
    if (scissor)
      gl.enable(gl.SCISSOR_TEST);
    floor.key = key;
    vec3.copy(floor.centre, around);
  }

  /** CrownFloorGLSL's uniform names. */
  static readonly FloorUniformNames = ['u_crownFloor', 'u_crownFloorReady', 'u_crownFloorCentre'] as const;

  /** Sets CrownFloorGLSL's uniforms (in the current program; `eye` the camera's position), its texture on texture unit `unit`. */
  BindFloor(u: Record<string, WebGLUniformLocation | null>, unit: number, eye: ReadonlyVec3) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.floor.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_crownFloor, unit);
    gl.uniform1i(u.u_crownFloorReady, this.floor.key ? 1 : 0);
    const c = this.floor.centre;
    gl.uniform3f(u.u_crownFloorCentre, c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]);
  }

  /** Sets OpenMapGLSL's uniforms (in the current program): its texture on texture unit `unit`, the crown floor's on `floorUnit`. */
  Bind(u: Record<string, WebGLUniformLocation | null>, unit: number, floorUnit: number) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE0 + floorUnit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.floor.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_openMap, unit);
    gl.uniform1i(u.u_openMapReady, this.key ? 1 : 0);
    gl.uniform1i(u.u_crownFloor, floorUnit);
    gl.uniform1i(u.u_crownFloorReady, this.floor.key ? 1 : 0);
  }
}
