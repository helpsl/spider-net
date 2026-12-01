import { mat4, vec3, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../../core/GraphicsDevice";
import { UniformRing } from "../../core/GraphicsDevice";
import UniformStruct from "../../core/UniformStruct";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { ChartWGSL, LogDepthWGSL, SceneLayout, SceneWGSL, type SceneBinding } from "../Scene";
import { FindVisibleSectors, SectorOffsets, Sectors } from "./Sectors";
import UploadCardAtlas, { ReadPixelsAsync } from "../CardAtlas";
import { FloatsPerInstance, TussockInstanceLayout, TussockVertexLayout, type TussockMesh } from "./GrassTypes";

/**
 * The meadow further off, as cards: each a single quad (2 triangles) facing
 * the camera, showing a picture of a clump of the real Verdant tussocks,
 * so the grass can be dense out to a couple of hundred metres for a
 * fraction of the cost of 3D tussocks.
 *
 * - The pictures (an atlas: Columns clumps, each seen from Rows heights,
 *   from the side to nearly overhead) are rendered once at load from the
 *   near tier's tussock meshes (Bake). Their mipmaps are made by
 *   UploadCardAtlas, with each level's alpha scaled so the clump covers as
 *   much as it did at full size (cut-out grass otherwise thins away with
 *   distance).
 * - Everything about where a card goes is worked out on the GPU, in its
 *   vertex shader: a fixed grid of cells round the player (one instance
 *   each), each cell's jittered spot on the terrain's chart, the land
 *   height there (the terrain's own noise: ChartWGSL), whether it's grassy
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
const Inner = 8, InnerBand = 4, Outer = 180, OuterBand = 45;
/** How far a card at the far edge takes to shrink into the ground, metres (see the vertex shader). */
const OuterShrink = 30;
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
/** The colour round the clumps (transparent), so their edges blend to green, not black. */
const Background: [number, number, number] = [0.2, 0.32, 0.12];

/** The bake's uniforms, one set per picture (column and row). */
const Bake = new UniformStruct(`struct Bake {
  viewProjection: mat4x4f,
  bladeHeight: f32,
}`);

// The same colouring as the 3D tussocks (GrassRenderer), unlit (the cards
// are lit when drawn), with their ambient occlusion folded in.
const bakeShader = `
${Bake.WGSL}
@group(0) @binding(0) var<uniform> bake: Bake;

struct Out {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
  @location(1) ao: f32,
  @location(2) height: f32,
  @location(3) hue: f32,
};

@vertex fn vs(@location(0) position: vec3f, @location(2) color: vec3f, @location(4) ao: f32,
  @location(5) offset: vec3f, @location(7) yawScaleTint: vec3f) -> Out {
  let c = cos(yawScaleTint.x);
  let s = sin(yawScaleTint.x);
  let p = position * yawScaleTint.y;
  let world = offset + vec3f(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  var out: Out;
  out.color = color * yawScaleTint.z;
  out.ao = ao;
  out.height = clamp(position.y / bake.bladeHeight, 0.0, 1.0);
  out.hue = fract(yawScaleTint.z * 37.0);
  out.position = bake.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment fn fs(in: Out) -> @location(0) vec4f {
  let tip = mix(vec3f(0.42, 0.62, 0.22), vec3f(0.68, 0.66, 0.30), in.hue);
  let color = mix(in.color * 0.55, mix(in.color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, in.height));
  return vec4f(color * (0.6 + 0.4 * in.ao), 1.0);
}
`;

/** The cards' own uniforms (the rest are the scene's). */
const Cards = new UniformStruct(`struct Cards {
  aroundFromCamera: vec3f,   // the player
  time: f32,
  seasonTint: vec3f,         // GrassRenderer.SeasonTint
  wind: f32,
  playerCell: vec2f,
}`);

const cardShader = `
${SceneWGSL}
${Cards.WGSL}
@group(1) @binding(0) var<uniform> cards: Cards;
@group(1) @binding(1) var atlas: texture_2d<f32>;
@group(1) @binding(2) var atlasSampler: sampler;
${ChartWGSL}
${LogDepthWGSL}

struct Out {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) row: f32,
  @location(2) column: f32,
  @location(3) up: vec3f,
  @location(4) fromCamera: vec3f,
};

fn cardHash(c: vec2i, salt: i32) -> f32 {
  var h = (bitcast<u32>(c.x) * 0x27d4eb2du) ^ (bitcast<u32>(c.y) * 0x165667b1u) ^ (bitcast<u32>(salt) * 0x9e3779b9u);
  h ^= h >> 15u; h *= 0x85ebca6bu; h ^= h >> 13u; h *= 0xc2b2ae35u; h ^= h >> 16u;
  return f32(h) / 4294967296.0;
}

// corner (from the vertex index, a strip): -1..1 across the card;
// cellOffset (instance): the cell's offset from the player's.
@vertex fn vs(@builtin(vertex_index) vertex: u32, @location(0) cellOffset: vec2i) -> Out {
  var out: Out;
  let a_corner = vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
  let a_cell = vec2f(cellOffset);
  let cell = cards.playerCell + a_cell;
  let c = vec2i(cell);
  // Anywhere in its cell, so from afar they don't line up into a grid.
  let w = (cell + vec2f(cardHash(c, 1), cardHash(c, 2))) * ${Spacing.toFixed(1)};

  // The ground there, at about the detail the terrain's mesh shows at that
  // distance (so cards sit on it, and far ones cost less); grassy as the
  // 3D tussocks' rules: above the beach, below the snow, not steep.
  let detail = clamp(length(a_cell) * ${(Spacing * 0.05).toFixed(3)}, 1.0, 16.0);
  let broad = broadAt(w, detail);
  let here = landAtWith(broad, w, detail);
  let land = here.height;
  let up = here.up;
  let coarse = max(detail, 6.0);
  let slope = vec2f(landAtWith(broad, w + vec2f(3.0, 0.0), coarse).height - land, landAtWith(broad, w + vec2f(0.0, 3.0), coarse).height - land) / 3.0;
  let rise = length(slope);
  let base = scene.anchorFromCamera + here.offset + up * land;

  // Arriving and leaving one by one, each at its own place in the bands.
  let distance = length(base - cards.aroundFromCamera);
  let order = cardHash(c, 3);
  // At the far edge, each card shrinks into the ground over OuterShrink
  // metres, starting at its own distance in the band: shrinking over a few
  // metres, the cards at the edge sprang up all along a contour as the
  // player walked, which on a slope facing them swept down it like a wave.
  let leaves = ${Outer.toFixed(1)} - ${OuterBand.toFixed(1)} * order;
  let arrives = ${Inner.toFixed(1)} + ${InnerBand.toFixed(1)} * order;
  var size = smoothstep(leaves, leaves - ${OuterShrink.toFixed(1)}, distance) * smoothstep(arrives, arrives + 1.5, distance);
  if (land < 2.5 || land > 200.0 || rise > 1.1 || size <= 0.0) {
    out.position = vec4f(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
    return out;
  }
  size *= 0.85 + 0.3 * cardHash(c, 4);

  // Facing the camera; the picture for how high it's seen from. Brought a
  // little towards the camera (and shrunk to match), so the ground doesn't
  // cut through its lower half when seen from above.
  let centre = base + up * ${CentreHeight.toFixed(2)} * size;
  let toCentre = length(centre);
  let toCamera = -centre / toCentre;
  var right = cross(up, toCamera);
  if (length(right) > 1e-3) {
    right = normalize(right);
  } else {
    right = scene.chart[0];
  }
  let cardUp = cross(toCamera, right);
  let elevation = asin(clamp(dot(toCamera, up), 0.0, 1.0));
  out.row = min(elevation / ${(TopElevation / (Rows - 1)).toFixed(4)}, ${(Rows - 1).toFixed(1)});
  out.column = floor(cardHash(c, 5) * ${Columns.toFixed(1)});

  var corner = a_corner;
  // A gentle sway at the top.
  corner.x += step(0.0, corner.y) * sin(cards.time * 1.3 + order * 6.283) * 0.04 * cards.wind;
  let pull = min(1.5 * size, toCentre * 0.5);
  let shrink = (toCentre - pull) / toCentre;
  let across = right * corner.x * ${HalfWidth.toFixed(2)} * size * shrink;
  var world = centre + toCamera * pull + across + cardUp * corner.y * ${HalfWidth.toFixed(2)} * size * shrink;
  // Sheared to the slope (as the 3D tussocks): each side raised by the
  // ground's rise beneath it, so on a hillside the card's foot follows the
  // ground instead of standing out level from it like a ledge.
  world += up * dot(scene.chart[0] * slope.x + scene.chart[1] * slope.y, across);

  out.uv = a_corner * 0.5 + 0.5;
  out.up = up;
  out.fromCamera = world;
  out.position = logDepth(scene.viewProjection * vec4f(world, 1.0));
  return out;
}

@fragment fn fs(in: Out) -> @location(0) vec4f {
  // Between the two pictures nearest the height it's seen from.
  let row = floor(in.row);
  let blend = in.row - row;
  let cell = vec2f(1.0 / ${Columns.toFixed(1)}, 1.0 / ${Rows.toFixed(1)});
  let low = textureSample(atlas, atlasSampler, (vec2f(in.column, row) + in.uv) * cell);
  let high = textureSample(atlas, atlasSampler, (vec2f(in.column, min(row + 1.0, ${(Rows - 1).toFixed(1)})) + in.uv) * cell);
  let picture = mix(low, high, blend);
  if (picture.a < 0.5) {
    discard;
  }
  // Lit as a clump of blades: from all round, a little more from above,
  // glowing when the sun's behind it.
  let up = normalize(in.up);
  let toEye = normalize(-in.fromCamera);
  let direct = 0.25 + 0.5 * max(dot(up, scene.toSun), 0.0);
  let through = pow(max(dot(-toEye, scene.toSun), 0.0), 4.0) * 0.5;
  let light = scene.ambient * 0.85 + scene.sunColor * (0.78 * direct + through) + scene.moonColor * 0.35;
  // A little darker and less yellow than the pictures: from afar a clump is
  // mostly its shaded inside, not the lit tips the pictures show.
  return vec4f(picture.rgb * vec3f(0.8, 0.85, 0.8) * cards.seasonTint * light, 1.0);
}
`;

export { type TussockMesh };

export default class GrassCards {
  private readonly gpu: GraphicsDevice;
  private readonly pipeline: GPURenderPipeline;
  private readonly layout: GPUBindGroupLayout;
  private bindGroup: GPUBindGroup | null = null;
  /** The cells' offsets from the player's (instances), wedge by wedge. */
  private readonly cellBuffer: GPUBuffer;
  private readonly offsets = SectorOffsets(Spacing, Inner, Outer);
  private readonly visible = new Uint8Array(Sectors);
  private atlas: GPUTexture | null = null;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;

  constructor(gpu: GraphicsDevice) {
    this.gpu = gpu;
    const device = gpu.Device;
    this.layout = device.createBindGroupLayout({
      label: 'grass cards',
      entries: [
        UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT),
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const module = gpu.CreateShaderModule(cardShader, 'grass cards');
    this.pipeline = device.createRenderPipeline({
      label: 'grass cards',
      layout: device.createPipelineLayout({ bindGroupLayouts: [SceneLayout(gpu), this.layout] }),
      vertex: {
        module, entryPoint: 'vs',
        buffers: [{ arrayStride: 4, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'sint16x2' }] }],
      },
      fragment: { module, entryPoint: 'fs', targets: gpu.FrameTargets().targets },
      primitive: { topology: 'triangle-strip', cullMode: 'none' },
      depthStencil: gpu.FrameTargets().depthStencil,
      multisample: gpu.FrameTargets().multisample,
    });
    this.cellBuffer = gpu.CreateBuffer(this.offsets.cells, GPUBufferUsage.VERTEX, 'grass card cells');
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
   * seen from each row's height, then makes its mipmaps. Drawn offscreen,
   * with its own render target, submitted at once (RunNow).
   * @param bladeHeight A tall blade's height before scaling, metres (for the tip colouring).
   * @param scale Tussock scale range, as the near tier's.
   */
  async Bake(meshes: TussockMesh[], bladeHeight: number, scale: [number, number]) {
    const { gpu } = this;
    const device = gpu.Device;
    const size = CellPixels * Columns, height = CellPixels * Rows;
    const target = device.createTexture({
      label: 'grass card bake', size: [size, height], format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const depth = device.createTexture({ label: 'grass card bake depth', size: [size, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });

    const module = gpu.CreateShaderModule(bakeShader, 'grass card bake');
    const layout = device.createBindGroupLayout({ entries: [UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX)] });
    const pipeline = device.createRenderPipeline({
      label: 'grass card bake',
      layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module, entryPoint: 'vs', buffers: [TussockVertexLayout, TussockInstanceLayout] },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // A clump per column: tussocks scattered over a metre or so, seeded.
    let seed = 0x6c0b;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      return (seed >>> 8) / 16777216;
    };
    const columns = meshes.slice(0, Columns);
    // (Laid out as GrassRenderer's instances: offset, up, yaw-scale-tint, slope: on flat ground.)
    const clumps = new Float32Array(columns.length * ClumpSize * FloatsPerInstance);
    columns.forEach((_, column) => {
      for (let t = 0; t < ClumpSize; t++) {
        const angle = random() * Math.PI * 2, distance = (t === 0 ? 0 : 0.35 + 0.65 * Math.sqrt(random()));
        clumps.set([Math.cos(angle) * distance, 0, Math.sin(angle) * distance, 0, 1, 0,
          random() * Math.PI * 2, scale[0] + (scale[1] - scale[0]) * random(), 0.85 + 0.3 * random(), 0, 0, 0], (column * ClumpSize + t) * FloatsPerInstance);
      }
    });
    const instances = gpu.CreateBuffer(clumps, GPUBufferUsage.VERTEX, 'grass card clumps');

    // Each picture's view, seen from its row's elevation (as the cards face
    // the camera: see the card shader). Its y is flipped, as WebGPU's first
    // row is the top of the picture (WebGL's was the bottom): so each
    // picture is upright with v (the cards' corner.y) as before.
    const stride = UniformRing.Alignment;
    const uniforms = new Float32Array(Columns * Rows * stride / 4);
    const projection = mat4.orthoZO(mat4.create(), -HalfWidth, HalfWidth, -HalfWidth, HalfWidth, 0.1, 30);
    mat4.multiply(projection, mat4.fromScaling(mat4.create(), [1, -1, 1]), projection);
    const view = mat4.create(), viewProjection = mat4.create();
    for (let row = 0; row < Rows; row++) {
      const elevation = TopElevation * row / (Rows - 1);
      const toCamera = [0, Math.sin(elevation), Math.cos(elevation)] as const;
      const centre = [0, CentreHeight, 0] as const;
      const cardUp = [0, Math.cos(elevation), -Math.sin(elevation)] as const;
      mat4.lookAt(view, [centre[0] + toCamera[0] * 10, centre[1] + toCamera[1] * 10, centre[2] + toCamera[2] * 10], centre, cardUp);
      mat4.multiply(viewProjection, projection, view);
      for (let column = 0; column < Columns; column++)
        Bake.Write(uniforms.subarray((row * Columns + column) * stride / 4), { viewProjection, bladeHeight });
    }
    const uniformBuffer = gpu.CreateBuffer(uniforms, GPUBufferUsage.UNIFORM, 'grass card bake uniforms');
    const bindGroup = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: uniformBuffer, offset: 0, size: Bake.Size } }] });

    gpu.RunNow((encoder) => {
      // Transparent, but the grass's own colour, so edges blend to green, not black.
      const pass = encoder.beginRenderPass({
        label: 'grass card bake',
        colorAttachments: [{ view: target.createView(), clearValue: { r: Background[0], g: Background[1], b: Background[2], a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      pass.setPipeline(pipeline);
      pass.setVertexBuffer(1, instances);
      columns.forEach((mesh, column) => {
        pass.setVertexBuffer(0, mesh.vertices);
        pass.setIndexBuffer(mesh.indices, 'uint16');
        for (let row = 0; row < Rows; row++) {
          // Row 0 (from the side) in the atlas's first rows (v from 0), as before.
          pass.setViewport(column * CellPixels, row * CellPixels, CellPixels, CellPixels, 0, 1);
          pass.setBindGroup(0, bindGroup, [(row * Columns + column) * stride]);
          pass.drawIndexed(mesh.indexCount, ClumpSize, 0, 0, column * ClumpSize);
        }
      });
      pass.end();
    }, 'grass card bake');

    // Read back and made into mipmaps without holding up a frame.
    const [pixels] = await ReadPixelsAsync(gpu, [target]);
    target.destroy();
    depth.destroy();
    instances.destroy();
    uniformBuffer.destroy();

    this.atlas = await UploadCardAtlas(gpu, pixels, size, height, Columns, Rows, CellPixels, MaxLevel, Background);
    this.bindGroup = device.createBindGroup({
      label: 'grass cards',
      layout: this.layout,
      entries: [
        gpu.Uniforms.Binding(0, Cards.Size),
        { binding: 1, resource: this.atlas.createView() },
        { binding: 2, resource: gpu.Sampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' }) },
      ],
    });
  }

  /**
   * Draws the cards round `around` (the player; world position, doubles), in the frame pass.
   * @param eye The camera (world position, doubles), as the scene's.
   */
  Draw(scene: SceneBinding, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 },
    around: ReadonlyVec3, deltaTime: number, wind: number, seasonTint: ReadonlyVec3) {
    this.CardsDrawn = 0;
    if (!this.atlas || !this.bindGroup || HeightAboveGround(around) > Outer)
      return;
    const { gpu } = this;
    this.time += deltaTime;

    // The player's cell on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;

    const { offset, data } = gpu.Uniforms.Alloc(Cards.Size);
    Cards.Write(data, {
      aroundFromCamera: [around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]],
      time: this.time,
      seasonTint,
      wind,
      playerCell: [Math.round(pu / Spacing), Math.round(pv / Spacing)],
    });

    const pass = gpu.Pass;
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, scene.group, [scene.offset]);
    pass.setBindGroup(1, this.bindGroup, [offset]);
    pass.setVertexBuffer(0, this.cellBuffer);

    // Runs of wedges on screen, each drawn from its place in the cell buffer.
    const visible = FindVisibleSectors(this.visible, scene.viewProjection, Inner, Outer, around, eye, chart, -60, 60);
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
      if (count)
        pass.draw(4, count, 0, first);
      this.CardsDrawn += count;
      first += count;
    }
  }
}
