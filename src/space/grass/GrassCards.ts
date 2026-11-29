import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GetUniformLocation from "../../utils/GetUniformLocation";
import type DayNight from "../DayNight";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, LogDepthGLSL, SetChartUniforms } from "../TerrainRenderer";
import { FindVisibleSectors, SectorOffsets, Sectors } from "./Sectors";

/**
 * The meadow further off, as cards: each a single quad (2 triangles) facing
 * the camera, showing a picture of a clump of the real Verdant tussocks,
 * so the grass can be dense out to a couple of hundred metres for a
 * fraction of the cost of 3D tussocks.
 *
 * - The pictures (an atlas: Columns clumps, each seen from Rows heights,
 *   from the side to nearly overhead) are rendered once at load from the
 *   near tier's tussock meshes (Bake). Their mipmaps are made here, with
 *   each level's alpha scaled so the clump covers as much as it did at full
 *   size (cut-out grass otherwise thins away with distance).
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

/** Grid spacing, metres: a card each (if the ground's grassy). */
const Spacing = 3;
/** Cards from this distance (arriving one by one over InnerBand) out to Outer (leaving over OuterBand). */
const Inner = 8, InnerBand = 4, Outer = 180, OuterBand = 55;
/** A card's half width, metres (it's square), and how high its centre is above the ground. */
const HalfWidth = 1.6;
const CentreHeight = 0.45;
/** Atlas layout: clump pictures across, view heights up; each cell this many pixels square. */
const Columns = 4, Rows = 4, CellPixels = 256;
/** The view heights the rows show: from the side (0) up to this many radians above the ground. */
const TopElevation = 80 * Math.PI / 180;
/** Tussocks in a clump. */
const ClumpSize = 6;
/** Most mip levels made (cells 256 pixels down to 4). */
const MaxLevel = 6;

const bakeVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 2) in vec3 a_color;
layout (location = 4) in float a_ao;
layout (location = 5) in vec3 a_offset;
layout (location = 7) in vec3 a_yawScaleTint;
uniform mat4 u_viewProjection;
uniform float u_bladeHeight;
out vec3 v_color;
out float v_ao;
out float v_height;
out float v_hue;
void main() {
  float c = cos(a_yawScaleTint.x), s = sin(a_yawScaleTint.x);
  vec3 p = a_position * a_yawScaleTint.y;
  vec3 world = a_offset + vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  v_color = a_color * a_yawScaleTint.z;
  v_ao = a_ao;
  v_height = clamp(a_position.y / u_bladeHeight, 0.0, 1.0);
  v_hue = fract(a_yawScaleTint.z * 37.0);
  gl_Position = u_viewProjection * vec4(world, 1.0);
}`;

// The same colouring as the 3D tussocks (GrassRenderer), unlit (the cards
// are lit when drawn), with their ambient occlusion folded in.
const bakeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
in float v_ao;
in float v_height;
in float v_hue;
out vec4 outColor;
void main() {
  vec3 tip = mix(vec3(0.42, 0.62, 0.22), vec3(0.68, 0.66, 0.30), v_hue);
  vec3 color = mix(v_color * 0.55, mix(v_color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, v_height));
  outColor = vec4(color * (0.6 + 0.4 * v_ao), 1.0);
}`;

const cardVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 0) in vec2 a_corner;   // -1..1 across the card
layout (location = 1) in vec2 a_cell;     // instance: the cell's offset from the player's
uniform mat4 u_viewProjection;            // camera-relative
uniform vec2 u_playerCell;
uniform vec3 u_aroundFromCamera;          // the player
uniform float u_time;
uniform float u_wind;
out vec2 v_uv;
out float v_row;
out float v_column;
out vec3 v_up;
out vec3 v_fromCamera;
${ChartGLSL}
${LogDepthGLSL}

float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}

void main() {
  vec2 cell = u_playerCell + a_cell;
  ivec2 c = ivec2(cell);
  vec2 w = (cell + 0.15 + 0.7 * vec2(cellHash(c, 1), cellHash(c, 2))) * ${Spacing.toFixed(1)};

  // The ground there, at about the detail the terrain's mesh shows at that
  // distance (so cards sit on it, and far ones cost less); grassy as the
  // 3D tussocks' rules: above the beach, below the snow, not steep.
  float detail = clamp(length(a_cell) * ${(Spacing * 0.05).toFixed(3)}, 1.0, 16.0);
  vec3 offset, up, o, u;
  float land = landAt(w, detail, offset, up);
  float coarse = max(detail, 6.0);
  float rise = length(vec2(landAt(w + vec2(3.0, 0.0), coarse, o, u) - land, landAt(w + vec2(0.0, 3.0), coarse, o, u) - land)) / 3.0;
  vec3 base = u_anchorFromCamera + offset + up * land;

  // Arriving and leaving one by one, each at its own place in the bands.
  float distance = length(base - u_aroundFromCamera);
  float order = cellHash(c, 3);
  float leaves = ${Outer.toFixed(1)} - ${OuterBand.toFixed(1)} * order;
  float arrives = ${Inner.toFixed(1)} + ${InnerBand.toFixed(1)} * order;
  float size = smoothstep(leaves, leaves - 3.0, distance) * smoothstep(arrives, arrives + 1.5, distance);
  if (land < 2.5 || land > 200.0 || rise > 1.1 || size <= 0.0) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
    return;
  }
  size *= 0.85 + 0.3 * cellHash(c, 4);

  // Facing the camera; the picture for how high it's seen from. Brought a
  // little towards the camera (and shrunk to match), so the ground doesn't
  // cut through its lower half when seen from above.
  vec3 centre = base + up * ${CentreHeight.toFixed(2)} * size;
  float toCentre = length(centre);
  vec3 toCamera = -centre / toCentre;
  vec3 right = cross(up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : u_chart[0];
  vec3 cardUp = cross(toCamera, right);
  float elevation = asin(clamp(dot(toCamera, up), 0.0, 1.0));
  v_row = min(elevation / ${(TopElevation / (Rows - 1)).toFixed(4)}, ${(Rows - 1).toFixed(1)});
  v_column = floor(cellHash(c, 5) * ${Columns.toFixed(1)});

  vec2 corner = a_corner;
  // A gentle sway at the top.
  corner.x += step(0.0, corner.y) * sin(u_time * 1.3 + order * 6.283) * 0.04 * u_wind;
  float pull = min(1.5 * size, toCentre * 0.5);
  float shrink = (toCentre - pull) / toCentre;
  vec3 world = centre + toCamera * pull + (right * corner.x + cardUp * corner.y) * ${HalfWidth.toFixed(2)} * size * shrink;

  v_uv = a_corner * 0.5 + 0.5;
  v_up = up;
  v_fromCamera = world;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const cardFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_row;
in float v_column;
in vec3 v_up;
in vec3 v_fromCamera;
uniform sampler2D u_atlas;
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_moonColor;
out vec4 outColor;
void main() {
  // Between the two pictures nearest the height it's seen from.
  float row = floor(v_row), blend = v_row - row;
  vec2 cell = vec2(1.0 / ${Columns.toFixed(1)}, 1.0 / ${Rows.toFixed(1)});
  vec4 low = texture(u_atlas, (vec2(v_column, row) + v_uv) * cell);
  vec4 high = texture(u_atlas, (vec2(v_column, min(row + 1.0, ${(Rows - 1).toFixed(1)})) + v_uv) * cell);
  vec4 picture = mix(low, high, blend);
  if (picture.a < 0.5)
    discard;
  // Lit as a clump of blades: from all round, a little more from above,
  // glowing when the sun's behind it.
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  float direct = 0.25 + 0.5 * max(dot(up, u_toSun), 0.0);
  float through = pow(max(dot(-toEye, u_toSun), 0.0), 4.0) * 0.5;
  vec3 light = u_ambient * 0.85 + u_sunColor * (0.78 * direct + through) + u_moonColor * 0.35;
  outColor = vec4(picture.rgb * light, 1.0);
}`;

/** A tussock mesh as GrassRenderer keeps them: its vertex array (instance attributes at 5-7, from `instances`). */
export interface TussockMesh { vao: WebGLVertexArrayObject, instances: WebGLBuffer, indexCount: number }

export default class GrassCards {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation>;
  private readonly vao: WebGLVertexArrayObject;
  private readonly cellBuffer: WebGLBuffer;
  private readonly offsets = SectorOffsets(Spacing, Inner, Outer);
  private readonly visible = new Uint8Array(Sectors);
  private atlas: WebGLTexture | null = null;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, cardVertexShader, cardFragmentShader);
    this.uniforms = Object.fromEntries(['u_viewProjection', 'u_playerCell', 'u_aroundFromCamera', 'u_time', 'u_wind', 'u_logDepthFar',
      ...ChartUniformNames, 'u_atlas', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonColor']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));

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
   * Renders the atlas: clumps of the given tussocks (one mesh per column),
   * seen from each row's height, then makes its mipmaps. Uses (and
   * overwrites) each mesh's instance buffer, so call it before they're
   * filled for drawing. Leaves the default framebuffer and viewport bound.
   * @param bladeHeight A tall blade's height before scaling, metres (for the tip colouring).
   * @param scale Tussock scale range, as the near tier's.
   */
  Bake(meshes: TussockMesh[], bladeHeight: number, scale: [number, number]) {
    const { gl } = this;
    const size = CellPixels * Columns, height = CellPixels * Rows;
    const target = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, height);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);

    // Transparent, but the grass's own colour, so edges blend to green, not black.
    gl.clearColor(0.2, 0.32, 0.12, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const program = CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader);
    gl.useProgram(program);
    gl.uniform1f(GetUniformLocation(gl, program, 'u_bladeHeight'), bladeHeight);
    const viewProjectionLocation = GetUniformLocation(gl, program, 'u_viewProjection');

    // A clump per column: tussocks scattered over a metre or so, seeded.
    let seed = 0x6c0b;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 8) / 16777216;
    };
    const projection = mat4.ortho(mat4.create(), -HalfWidth, HalfWidth, -HalfWidth, HalfWidth, 0.1, 30);
    const view = mat4.create(), viewProjection = mat4.create();
    meshes.slice(0, Columns).forEach((mesh, column) => {
      const clump = new Float32Array(ClumpSize * 9);
      for (let t = 0; t < ClumpSize; t++) {
        const angle = random() * Math.PI * 2, distance = (t === 0 ? 0 : 0.35 + 0.65 * Math.sqrt(random()));
        clump.set([Math.cos(angle) * distance, 0, Math.sin(angle) * distance, 0, 1, 0,
          random() * Math.PI * 2, scale[0] + (scale[1] - scale[0]) * random(), 0.85 + 0.3 * random()], t * 9);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
      gl.bufferData(gl.ARRAY_BUFFER, clump, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(mesh.vao);
      for (let row = 0; row < Rows; row++) {
        // Seen from `elevation` above the ground, as the cards face the camera (see cardVertexShader).
        const elevation = TopElevation * row / (Rows - 1);
        const toCamera = [0, Math.sin(elevation), Math.cos(elevation)] as const;
        const centre = [0, CentreHeight, 0] as const;
        const cardUp = [0, Math.cos(elevation), -Math.sin(elevation)] as const;
        mat4.lookAt(view, [centre[0] + toCamera[0] * 10, centre[1] + toCamera[1] * 10, centre[2] + toCamera[2] * 10], centre, cardUp);
        mat4.multiply(viewProjection, projection, view);
        gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
        gl.viewport(column * CellPixels, row * CellPixels, CellPixels, CellPixels);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0, ClumpSize);
      }
    });
    gl.bindVertexArray(null);

    const pixels = new Uint8Array(size * height * 4);
    gl.readPixels(0, 0, size, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.CULL_FACE);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(depth);
    gl.deleteTexture(target);
    gl.deleteProgram(program);

    this.atlas = this.upload(pixels, size, height);
  }

  /**
   * Uploads the atlas with mipmaps made here: each level averaged from the
   * one above (colour weighted by coverage), then each cell's alpha scaled
   * so that as much of it passes the cut-out test (0.5) as at full size.
   */
  private upload(pixels: Uint8Array, width: number, height: number) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, MaxLevel);

    // Premultiplied colour and alpha, 0..1, for averaging.
    let w = width, h = height;
    let level = new Float32Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const a = pixels[i * 4 + 3] / 255;
      for (let c = 0; c < 3; c++)
        level[i * 4 + c] = pixels[i * 4 + c] / 255 * a;
      level[i * 4 + 3] = a;
    }
    // Each cell's coverage at full size: the share of it the cut-out keeps.
    const coverage = (data: Float32Array, lw: number, cell: number, cx: number, cy: number, scale: number) => {
      let kept = 0;
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell; x++)
          if (data[((cy * cell + y) * lw + cx * cell + x) * 4 + 3] * scale >= 0.5)
            kept++;
      return kept / (cell * cell);
    };
    const target: number[] = [];
    for (let cy = 0; cy < Rows; cy++)
      for (let cx = 0; cx < Columns; cx++)
        target.push(coverage(level, w, CellPixels, cx, cy, 1));

    for (let l = 0; l <= MaxLevel; l++) {
      const cell = CellPixels >> l;
      // Each cell's alpha scale: found by bisection to keep its coverage.
      const scales = target.map((wanted, k) => {
        if (l === 0)
          return 1;
        const cx = k % Columns, cy = Math.floor(k / Columns);
        let lo = 0.5, hi = 8;
        for (let step = 0; step < 14; step++) {
          const mid = (lo + hi) / 2;
          if (coverage(level, w, cell, cx, cy, mid) < wanted) lo = mid; else hi = mid;
        }
        return (lo + hi) / 2;
      });
      const out = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const a = level[i + 3];
          const scale = scales[Math.floor(y / cell) * Columns + Math.floor(x / cell)];
          for (let c = 0; c < 3; c++)
            out[i + c] = a > 1e-4 ? Math.min(255, Math.round(level[i + c] / a * 255)) : Math.round([0.2, 0.32, 0.12][c] * 255);
          out[i + 3] = Math.min(255, Math.round(a * scale * 255));
        }
      gl.texImage2D(gl.TEXTURE_2D, l, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
      if (l === MaxLevel)
        break;
      // The next level: 2x2 averages (of premultiplied values).
      const nw = w >> 1, nh = h >> 1;
      const next = new Float32Array(nw * nh * 4);
      for (let y = 0; y < nh; y++)
        for (let x = 0; x < nw; x++)
          for (let c = 0; c < 4; c++)
            next[(y * nw + x) * 4 + c] = (level[((2 * y) * w + 2 * x) * 4 + c] + level[((2 * y) * w + 2 * x + 1) * 4 + c]
              + level[((2 * y + 1) * w + 2 * x) * 4 + c] + level[((2 * y + 1) * w + 2 * x + 1) * 4 + c]) / 4;
      level = next;
      w = nw;
      h = nh;
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
  }

  /**
   * Draws the cards round `around` (the player; world position, doubles).
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 },
    around: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, deltaTime: number, wind: number) {
    this.CardsDrawn = 0;
    if (!this.atlas || HeightAboveGround(around) > Outer)
      return;
    const { gl, uniforms: u } = this;
    this.time += deltaTime;

    // The player's cell on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform2f(u.u_playerCell, Math.round(pu / Spacing), Math.round(pv / Spacing));
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_wind, wind);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    SetChartUniforms(gl, u, eye, chart);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.SunColor);
    gl.uniform3fv(u.u_ambient, dayNight.Ambient);
    gl.uniform3fv(u.u_moonColor, dayNight.Daylight < 0.5 ? dayNight.LightColor : [0, 0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(u.u_atlas, 0);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cellBuffer);

    // Runs of wedges on screen, each drawn from its place in the cell buffer.
    const visible = FindVisibleSectors(this.visible, viewProjection, Inner, Outer, around, eye, chart);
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
      this.CardsDrawn += count;
      first += count;
    }
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }
}
