import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GetUniformLocation from "../../utils/GetUniformLocation";
import { AtmosphereGLSL, Exposure, ToneMapGLSL } from "../Atmosphere";
import UploadCardAtlas from "../CardAtlas";
import type DayNight from "../DayNight";
import { FindVisibleSectors, SectorOffsets, Sectors } from "../grass/Sectors";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, LogDepthGLSL, SetChartUniforms } from "../TerrainRenderer";
import TreeWorkerUrl from "./TreeWorker.ts?worker";
import { TreeFloatsPerVertex, type TreeMesh, type TreeReply, type TreeRequest, type TreeSpecies } from "./TreeTypes";

/**
 * Forests, as cards: each tree a single quad facing the camera, showing a
 * picture of a real Verdant tree, as the grass's far meadow is drawn
 * (GrassCards).
 *
 * - The trees are grown on a worker (TreeWorker), lighter than Verdant's
 *   presets (fewer branch orders and branches, coarse leaves: they're a few
 *   pixels in the pictures), then rendered once into an atlas: Species
 *   across, each seen from Rows heights, from the side to nearly overhead.
 *   Its mipmaps keep each tree's coverage (UploadCardAtlas).
 * - Where they grow is worked out on the GPU, in the vertex shader, as for
 *   the grass cards: a fixed grid of cells round the player, each cell's
 *   jittered spot on the terrain's chart, the land there (the terrain's own
 *   noise), and whether a tree stands there: on the forest-coloured land
 *   (from about 50 m above the sea up to the tree line, below the snow),
 *   not too steep, in woods with clearings (a slow noise), broadleaf lower
 *   down and conifers higher up. No CPU work per tree.
 * - Two rings: trees every few metres nearby, then sparser, larger cards
 *   (each standing in for a few trees) out to a kilometre and a half, as
 *   forests are seen from far off. Cards arrive and leave one by one across
 *   bands, so the rings hand over without a line.
 * - Seen through the air (aerial perspective) like the terrain, so distant
 *   woods fade into the haze with it.
 * - Only wedges on screen are drawn (see Sectors).
 */

/** The trees grown: two broadleaf, two conifers (columns 0-1 and 2-3 of the atlas; see the vertex shader). */
const Species: TreeSpecies[] = [
  { preset: 'oak', settings: { orders: 4, maxBranches: 1500, segsPerM: 2 }, leafScale: 1.5, tint: 1 },
  { preset: 'birch', settings: { orders: 4, maxBranches: 1500, segsPerM: 2 }, leafScale: 2, tint: 0.72 },
  { preset: 'pine', settings: { orders: 4, needlesPerM: 1200, segsPerM: 2 }, leafScale: 2.2, tint: 1 },
  { preset: 'spruce', settings: { orders: 3, needlesPerM: 800, segsPerM: 2 }, leafScale: 2.6, tint: 1 },
];
const Rows = 4, CellPixels = 256, MaxLevel = 6;
/** The view heights the rows show: from the side (0) up to this many radians above the ground. */
const TopElevation = 80 * Math.PI / 180;
/** Round the trees (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];

interface Ring {
  spacing: number;
  inner: number;
  innerBand: number;
  outer: number;
  outerBand: number;
  /** Card size, times the tree's. */
  scale: number;
}
const Rings: Ring[] = [
  { spacing: 9, inner: 0, innerBand: 0, outer: 450, outerBand: 70 },
  // Sparser, larger: each card stands in for a few trees.
  { spacing: 22, inner: 380, innerBand: 70, outer: 1600, outerBand: 350 },
].map((ring, i) => ({ ...ring, scale: i === 0 ? 1 : 1.45 }));

const bakeVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
uniform mat4 u_viewProjection;
out vec3 v_color;
void main() {
  // Unlit (the cards are lit when drawn), with Verdant's ambient occlusion:
  // the inside of the crown darker.
  v_color = a_color * (0.45 + 0.55 * a_ao);
  gl_Position = u_viewProjection * vec4(a_position, 1.0);
}`;

const bakeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
out vec4 outColor;
void main() {
  outColor = vec4(v_color, 1.0);
}`;

const cardVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 0) in vec2 a_corner;   // -1..1 across the card
layout (location = 1) in vec2 a_cell;     // instance: the cell's offset from the player's
uniform mat4 u_viewProjection;            // camera-relative
uniform vec2 u_playerCell;
uniform vec3 u_aroundFromCamera;          // the player
uniform float u_spacing;
uniform vec4 u_fade;                      // this ring's inner distance and band, outer distance and band
uniform float u_scale;
uniform vec3 u_trees[${Species.length}];  // per species: the card's half size, its centre's height, (unused)
uniform float u_time;
out vec2 v_uv;
out float v_row;
out float v_column;
out vec3 v_up;
out vec3 v_fromCamera;
out vec3 v_inscatter;
out vec3 v_transmittance;
${ChartGLSL}
${LogDepthGLSL}
${AtmosphereGLSL}

float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}

// Value noise over the chart (metres), on cells 'size' across: where the
// woods are (the same for both rings).
float woods(vec2 w, float size) {
  vec2 g = w / size, i = floor(g), f = g - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(cellHash(c, 41), cellHash(c + ivec2(1, 0), 41), f.x), mix(cellHash(c + ivec2(0, 1), 41), cellHash(c + ivec2(1, 1), 41), f.x), f.y);
}

void hide() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
  v_uv = vec2(0.0); v_row = 0.0; v_column = 0.0; v_up = vec3(0.0); v_fromCamera = vec3(0.0);
  v_inscatter = vec3(0.0); v_transmittance = vec3(0.0);
}

void main() {
  vec2 cell = u_playerCell + a_cell;
  ivec2 c = ivec2(cell);
  vec2 w = (cell + 0.1 + 0.8 * vec2(cellHash(c, 1), cellHash(c, 2))) * u_spacing;

  // Woods with clearings, on forest land: from about 50 m above the sea up
  // to the tree line, below the snow.
  float wooded = smoothstep(0.25, 0.42, woods(w, 160.0)) * (0.8 + 0.2 * smoothstep(0.3, 0.7, woods(w, 45.0)));
  if (cellHash(c, 6) > wooded) { hide(); return; }
  float detail = clamp(length(a_cell) * u_spacing * 0.04, 1.0, 32.0);
  vec3 offset, up, o, u;
  float land = landAt(w, detail, offset, up);
  float forest = smoothstep(45.0, 70.0, land) * (1.0 - smoothstep(170.0, 190.0, land));
  if (cellHash(c, 7) > forest) { hide(); return; }
  float coarse = max(detail, 8.0);
  float rise = length(vec2(landAt(w + vec2(6.0, 0.0), coarse, o, u) - land, landAt(w + vec2(0.0, 6.0), coarse, o, u) - land)) / 6.0;
  if (rise > 0.6) { hide(); return; }
  vec3 base = u_anchorFromCamera + offset + up * land;

  // Arriving and leaving one by one, each at its own place in the bands.
  float distance = length(base - u_aroundFromCamera);
  float order = cellHash(c, 3);
  float leaves = u_fade.z - u_fade.w * order;
  float arrives = u_fade.x + u_fade.y * order;
  float size = smoothstep(leaves, leaves - 6.0, distance);
  if (u_fade.x > 0.0)
    size *= smoothstep(arrives, arrives + 6.0, distance);
  if (size <= 0.0) { hide(); return; }
  size *= u_scale * (0.9 + 0.45 * cellHash(c, 4));

  // Broadleaf lower down, conifers higher up (mixed between).
  float conifer = smoothstep(85.0, 140.0, land + (cellHash(c, 8) - 0.5) * 50.0);
  v_column = (conifer > 0.5 ? 2.0 : 0.0) + step(0.5, cellHash(c, 5));
  vec3 tree = u_trees[int(v_column)];

  // Facing the camera; the picture for how high it's seen from. Brought
  // towards the camera (and shrunk to match), so the ground doesn't cut
  // through its lower half when seen from above.
  vec3 centre = base + up * tree.y * size;
  float toCentre = length(centre);
  vec3 toCamera = -centre / toCentre;
  vec3 right = cross(up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : u_chart[0];
  vec3 cardUp = cross(toCamera, right);
  float elevation = asin(clamp(dot(toCamera, up), 0.0, 1.0));
  v_row = min(elevation / ${(TopElevation / (Rows - 1)).toFixed(4)}, ${(Rows - 1).toFixed(1)});
  vec2 corner = a_corner;
  // Swaying a little at the top.
  corner.x += step(0.0, corner.y) * sin(u_time * 0.8 + order * 6.283) * 0.012;
  float pull = min(tree.x * size, toCentre * 0.5);
  float shrink = (toCentre - pull) / toCentre;
  vec3 world = centre + toCamera * pull + (right * corner.x + cardUp * corner.y) * tree.x * size * shrink;

  v_uv = a_corner * 0.5 + 0.5;
  v_up = up;
  v_fromCamera = world;
  // The air between: per vertex, as the terrain's.
  float far = length(world);
  v_inscatter = scattering(world / far, far, 4, v_transmittance);
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const cardFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_row;
in float v_column;
in vec3 v_up;
in vec3 v_fromCamera;
in vec3 v_inscatter;
in vec3 v_transmittance;
uniform sampler2D u_atlas;
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_moonColor;
out vec4 outColor;
${ToneMapGLSL}
void main() {
  // Between the two pictures nearest the height it's seen from.
  float row = floor(v_row), blend = v_row - row;
  vec2 cell = vec2(1.0 / ${Species.length.toFixed(1)}, 1.0 / ${Rows.toFixed(1)});
  vec4 low = texture(u_atlas, (vec2(v_column, row) + v_uv) * cell);
  vec4 high = texture(u_atlas, (vec2(v_column, min(row + 1.0, ${(Rows - 1).toFixed(1)})) + v_uv) * cell);
  vec4 picture = mix(low, high, blend);
  if (picture.a < 0.5)
    discard;
  // Lit as a crown of leaves: from all round, more from above, a little
  // glow when the sun's behind it; seen through the air.
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  float direct = 0.3 + 0.55 * max(dot(up, u_toSun), 0.0);
  float through = pow(max(dot(-toEye, u_toSun), 0.0), 6.0) * 0.25;
  vec3 light = u_ambient * 0.9 + u_sunColor * (0.78 * direct + through) + u_moonColor * 0.35;
  outColor = vec4(picture.rgb * light * v_transmittance + toneMap(v_inscatter), 1.0);
}`;

export default class TreeCards {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation>;
  private readonly rings = Rings.map((ring) => ({ ring, offsets: SectorOffsets(ring.spacing, ring.inner, ring.outer), vao: null as WebGLVertexArrayObject | null, buffer: null as WebGLBuffer | null }));
  private readonly visible = new Uint8Array(Sectors);
  private atlas: WebGLTexture | null = null;
  /** Per species: card half size, centre height, unused (u_trees). */
  private readonly trees = new Float32Array(Species.length * 3);
  private worker: Worker | null = null;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, cardVertexShader, cardFragmentShader);
    this.uniforms = Object.fromEntries(['u_viewProjection', 'u_playerCell', 'u_aroundFromCamera', 'u_spacing', 'u_fade', 'u_scale', 'u_trees', 'u_time',
      'u_logDepthFar', 'u_centreFromCamera', 'u_exposure', ...ChartUniformNames, 'u_atlas', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonColor']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));
    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    for (const r of this.rings) {
      r.vao = gl.createVertexArray()!;
      gl.bindVertexArray(r.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      r.buffer = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, r.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, r.offsets.cells, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.SHORT, false, 4, 0);
      gl.vertexAttribDivisor(1, 1);
    }
    gl.bindVertexArray(null);
  }

  /** How far the trees reach from the player, metres: none are drawn from higher above the ground than this. */
  static get Reach() {
    return Rings[Rings.length - 1].outer;
  }

  /** Starts growing the trees on a worker (once); the pictures are rendered when they arrive. */
  private startGrowing() {
    if (this.worker)
      return;
    this.worker = new Worker(TreeWorkerUrl);
    this.worker.onmessage = (event: MessageEvent<TreeReply>) => {
      this.bake(event.data.trees);
      this.worker?.terminate();
    };
    const request: TreeRequest = { species: Species };
    this.worker.postMessage(request);
  }

  /**
   * Renders the atlas: each tree (a column) seen from each row's height,
   * framed by its size; then its mipmaps. Leaves the default framebuffer
   * and viewport bound.
   */
  private bake(trees: TreeMesh[]) {
    const { gl } = this;
    const width = CellPixels * Species.length, height = CellPixels * Rows;
    const target = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.clearColor(Background[0], Background[1], Background[2], 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const program = CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader);
    gl.useProgram(program);
    const viewProjectionLocation = GetUniformLocation(gl, program, 'u_viewProjection');
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();

    trees.forEach((tree, column) => {
      // The card: square, round the tree's middle, big enough for its crown.
      const half = Math.max(tree.Height / 2, tree.Radius) * 1.06;
      const centreHeight = tree.Height / 2;
      this.trees.set([half, centreHeight, 0], column * 3);
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const vertices = gl.createBuffer()!, indices = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, tree.Vertices, gl.STATIC_DRAW);
      const stride = TreeFloatsPerVertex * 4;
      [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([location, size, offset]) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tree.Indices, gl.STATIC_DRAW);
      mat4.ortho(projection, -half, half, -half, half, 0.1, half * 6);
      for (let row = 0; row < Rows; row++) {
        // Seen from `elevation` above the ground, as the cards face the camera (see cardVertexShader).
        const elevation = TopElevation * row / (Rows - 1);
        const toCamera = [0, Math.sin(elevation), Math.cos(elevation)];
        const centre = [0, centreHeight, 0] as const;
        const cardUp = [0, Math.cos(elevation), -Math.sin(elevation)] as const;
        const distance = half * 3;
        mat4.lookAt(view, [centre[0] + toCamera[0] * distance, centre[1] + toCamera[1] * distance, centre[2] + toCamera[2] * distance], centre, cardUp);
        mat4.multiply(viewProjection, projection, view);
        gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
        gl.viewport(column * CellPixels, row * CellPixels, CellPixels, CellPixels);
        gl.drawElements(gl.TRIANGLES, tree.Indices.length, gl.UNSIGNED_INT, 0);
      }
      gl.bindVertexArray(null);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(indices);
    });

    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.CULL_FACE);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(depth);
    gl.deleteTexture(target);
    gl.deleteProgram(program);
    this.atlas = UploadCardAtlas(gl, pixels, width, height, Species.length, Rows, CellPixels, MaxLevel, Background);
  }

  /**
   * Draws the trees round `around` (the player; world position, doubles).
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 },
    around: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, deltaTime: number) {
    this.CardsDrawn = 0;
    if (HeightAboveGround(around) > TreeCards.Reach)
      return;
    this.startGrowing();
    if (!this.atlas)
      return;
    const { gl, uniforms: u } = this;
    this.time += deltaTime;

    // The player on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform3fv(u.u_trees, this.trees);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform1f(u.u_exposure, Exposure(dayNight.SunColor));
    SetChartUniforms(gl, u, eye, chart);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.SunColor);
    gl.uniform3fv(u.u_ambient, dayNight.Ambient);
    gl.uniform3fv(u.u_moonColor, dayNight.Daylight < 0.5 ? dayNight.LightColor : [0, 0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(u.u_atlas, 0);
    gl.disable(gl.CULL_FACE);

    for (const { ring, offsets, vao, buffer } of this.rings) {
      gl.uniform2f(u.u_playerCell, Math.round(pu / ring.spacing), Math.round(pv / ring.spacing));
      gl.uniform1f(u.u_spacing, ring.spacing);
      gl.uniform4f(u.u_fade, ring.inner, ring.innerBand, ring.outer, ring.outerBand);
      gl.uniform1f(u.u_scale, ring.scale);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      // Runs of wedges on screen, each drawn from its place in the cell buffer.
      const visible = FindVisibleSectors(this.visible, viewProjection, ring.inner, ring.outer, around, eye, chart, 30);
      let first = 0;
      for (let sector = 0; sector < Sectors;) {
        if (!visible[sector]) {
          first += offsets.counts[sector++];
          continue;
        }
        let count = 0;
        while (sector < Sectors && visible[sector])
          count += offsets.counts[sector++];
        gl.vertexAttribPointer(1, 2, gl.SHORT, false, 4, first * 4);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        this.CardsDrawn += count;
        first += count;
      }
    }
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}
