import { mat4, vec3, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../../core/GraphicsDevice";
import { UniformRing } from "../../core/GraphicsDevice";
import UniformStruct from "../../core/UniformStruct";
import UploadCardAtlas, { NextFrame, ReadPixelsAsync, UploadBufferAsync } from "../CardAtlas";
import { Centre, Position, Radius } from "../Planet";
import { LogDepthWGSL, SceneLayout, SceneWGSL, type SceneBinding } from "../Scene";
import { TerrainHeight } from "../TerrainNoise";
import { ClusterFloats, NearFadeEnd, NearSwitch, TreeFloatsPerVertex, type TreeMesh } from "./TreeTypes";

/**
 * Trees close up (within NearFadeEnd), in 3D, as engines draw them between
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
/** Round the clusters (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];
/** Grid spacing, metres: as the cards' fine grid (TreeCards FineSpacing). */
const Spacing = 9;

/** Floats per sprite vertex: the cluster's centre in the tree's frame (3), its reach, corner (2), atlas cell (2). */
const SpriteFloats = 8;
/** Floats per tree drawn: its foot (relative to the camera, 3), up (3), heading, size, fade. */
const InstanceFloats = 9;
/** Most trees of a species drawn at once. */
const MaxInstances = 256;

/** A tree mesh's vertices (TreeMesh.Vertices) as a vertex buffer: position, colour, ambient occlusion (locations 0-2). */
export const TreeVertexLayout: GPUVertexBufferLayout = {
  arrayStride: TreeFloatsPerVertex * 4,
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32' },
  ],
};
/** The trees drawn, one per instance (InstanceFloats; locations 4-6). */
const InstanceLayout: GPUVertexBufferLayout = {
  arrayStride: InstanceFloats * 4, stepMode: 'instance',
  attributes: [
    { shaderLocation: 4, offset: 0, format: 'float32x3' },
    { shaderLocation: 5, offset: 12, format: 'float32x3' },
    { shaderLocation: 6, offset: 24, format: 'float32x3' },
  ],
};

/**
 * Turns a bake's projection upside down. Pictures baked into an atlas are
 * sampled with their up towards larger v; WebGPU's first texel row (v = 0)
 * is the top of the viewport (clip y = +1), so without this they'd come
 * out upside down. With it, the atlases hold the same texels as WebGL's
 * bottom-up rows did, and the viewports are placed as they were.
 */
export const BakeFlipY = mat4.fromScaling(mat4.create(), [1, -1, 1]);

/** The near trees' own uniforms, per species. */
const Near = new UniformStruct(`struct Near {
  atlasCells: vec2f,
  crownHeight: f32,   // the crown's middle, in the tree's frame
}`);

const shared = `
${SceneWGSL}
${Near.WGSL}
@group(1) @binding(0) var<uniform> near: Near;
@group(1) @binding(1) var atlas: texture_2d<f32>;
@group(1) @binding(2) var linear: sampler;

// A tree drawn (an instance): its foot, relative to the camera; up; heading, size, fade (1 drawn, 0 gone).
struct Instance {
  @location(4) base: vec3f,
  @location(5) up: vec3f,
  @location(6) tree: vec3f,
};

// A point in the tree's own frame (y up) in the world: turned by its heading
// as the cards' pictures are (see TreeCards), and sized. Headings are from
// the chart's X axis (as the cards').
fn treePoint(t: Instance, p: vec3f) -> vec3f {
  let chartX = scene.chart[0];
  let x = normalize(chartX - t.up * dot(chartX, t.up));
  let z = cross(x, t.up);
  let c = cos(t.tree.x);
  let s = sin(t.tree.x);
  return t.base + (x * (p.x * c + p.z * s) + t.up * p.y + z * (p.z * c - p.x * s)) * t.tree.y;
}
// The tree's X axis (the chart's, along the ground there).
fn treeX(t: Instance) -> vec3f {
  let chartX = scene.chart[0];
  return normalize(chartX - t.up * dot(chartX, t.up));
}

fn light(n: vec3f, up: vec3f, toEye: vec3f) -> vec3f {
  let sun = max(dot(n, scene.toSun) * 0.6 + 0.4, 0.0);
  let sky = 0.8 + 0.3 * dot(n, up);
  let through = pow(max(dot(-toEye, scene.toSun), 0.0), 6.0) * 0.2;
  return scene.ambient * sky + scene.sunColor * (0.95 * sun + through) + scene.moonColor * 0.35 * (0.5 + 0.5 * max(dot(n, up), 0.0));
}
${LogDepthWGSL}
`;

const spriteShader = `
${shared}
struct SpriteOut {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) texel: vec2f,   // uv in atlas pixels, for sharpening the cut-out
  @location(2) normal: vec3f,
  @location(3) up: vec3f,
  @location(4) fromCamera: vec3f,
  @location(5) fade: f32,
};

@vertex fn vs(
  @location(0) clusterCentre: vec3f,   // the cluster's centre, in the tree's frame
  @location(1) reach: f32,
  @location(2) corner: vec2f,
  @location(3) cell: vec2f,
  t: Instance,
) -> SpriteOut {
  let centre = treePoint(t, clusterCentre);
  let toCamera = normalize(-centre);
  var right = cross(t.up, toCamera);
  right = select(treeX(t), normalize(right), length(right) > 1e-3);
  // Upright, unless seen from well above (as the cards).
  let tilt = smoothstep(0.35, 0.75, dot(toCamera, t.up));
  let cardUp = normalize(mix(t.up, cross(toCamera, right), tilt));
  let world = centre + (right * corner.x + cardUp * corner.y) * reach * t.tree.y;
  var out: SpriteOut;
  // Lit as part of the crown: out from its middle, a little towards the camera.
  let outward = centre - treePoint(t, vec3f(0.0, near.crownHeight, 0.0));
  out.normal = normalize(normalize(outward + t.up * 1e-3) * 0.8 + toCamera * 0.4 + t.up * 0.2);
  out.uv = (cell + corner * 0.5 + 0.5) / near.atlasCells;
  out.texel = (corner * 0.5 + 0.5) * ${CellPixels.toFixed(1)};
  out.up = t.up;
  out.fromCamera = world;
  out.fade = t.tree.z;
  out.position = logDepth(scene.viewProjection * vec4f(world, 1.0));
  return out;
}

@fragment fn fs(in: SpriteOut) -> @location(0) vec4f {
  let picture = textureSample(atlas, linear, in.uv);
  // Leaves cut out sharply, about a pixel wide (antialiased by coverage).
  let texels = min(length(dpdx(in.texel)), length(dpdy(in.texel)));
  let edge = max(min(texels, 1.0) * 0.3, 1e-3);
  let alpha = clamp((picture.a - 0.5) / edge + 0.5, 0.0, 1.0) * in.fade;
  if (alpha < 0.02) {
    discard;
  }
  // A touch darker: measured against the same trees as cards, the clusters
  // (each lit as facing out from the crown) came out about 4% brighter.
  let colour = picture.rgb * 0.96 * light(normalize(in.normal), normalize(in.up), normalize(-in.fromCamera));
  return vec4f(colour, alpha);
}`;

const woodShader = `
${shared}
struct WoodOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
  @location(1) up: vec3f,
  @location(2) fromCamera: vec3f,
  @location(3) fade: f32,
};

@vertex fn vs(@location(0) position: vec3f, @location(1) color: vec3f, @location(2) ao: f32, t: Instance) -> WoodOut {
  let world = treePoint(t, position);
  var out: WoodOut;
  out.color = color * (0.45 + 0.55 * ao);
  out.up = t.up;
  out.fromCamera = world;
  out.fade = t.tree.z;
  out.position = logDepth(scene.viewProjection * vec4f(world, 1.0));
  return out;
}

@fragment fn fs(in: WoodOut) -> @location(0) vec4f {
  // Faceted: the normal from how the surface turns across the pixel.
  var n = normalize(cross(dpdx(in.fromCamera), dpdy(in.fromCamera)));
  if (in.fade < 0.02) {
    discard;
  }
  let toEye = normalize(-in.fromCamera);
  if (dot(n, toEye) < 0.0) {
    n = -n;
  }
  return vec4f(in.color * light(n, normalize(in.up), toEye), in.fade);
}`;

/** A cluster's view while baking (one per cluster, in one buffer, each at its own 256-byte step). */
const BakeViewStep = 256;

const bakeShader = `
@group(0) @binding(0) var<uniform> viewProjection: mat4x4f;
struct BakeOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
};
@vertex fn vs(@location(0) position: vec3f, @location(1) color: vec3f, @location(2) ao: f32) -> BakeOut {
  return BakeOut(viewProjection * vec4f(position, 1.0), color * (0.45 + 0.55 * ao));
}
@fragment fn fs(in: BakeOut) -> @location(0) vec4f {
  return vec4f(in.color, 1.0);
}`;

/** The shaders, for checking they compile. */
export const NearTreesShaders = { spriteShader, woodShader, bakeShader };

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
}

/** A hash of a cell and a salt to [0, 1): the same as the cards' placement shader's cellHash. */
function cellHash(i: number, j: number, salt: number) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** WoodsWGSL's woodsNoise, wooded and forestLand, on the CPU. */
function woodsNoise(u: number, v: number, size: number) {
  const gu = u / size, gv = v / size, i = Math.floor(gu), j = Math.floor(gv);
  let fu = gu - i, fv = gv - j;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const a = cellHash(i, j, 41), b = cellHash(i + 1, j, 41), c = cellHash(i, j + 1, 41), d = cellHash(i + 1, j + 1, 41);
  return (a + (b - a) * fu) + ((c + (d - c) * fu) - (a + (b - a) * fu)) * fv;
}
const wooded = (u: number, v: number) => smoothstep(0.25, 0.42, woodsNoise(u, v, 160)) * (0.8 + 0.2 * smoothstep(0.3, 0.7, woodsNoise(u, v, 45)));
const forestLand = (land: number) => smoothstep(45, 70, land) * (1 - smoothstep(170, 190, land));


export default class NearTrees {
  private readonly gpu: GraphicsDevice;
  private readonly spritePipeline: GPURenderPipeline;
  private readonly woodPipeline: GPURenderPipeline;
  private readonly layout: GPUBindGroupLayout;
  private group: GPUBindGroup | null = null;
  /** Per species, once baked: sprite vertices and count, the tree's vertices and indices and wood index count, instances buffer, crown height. */
  private species: { sprites: GPUBuffer, spriteCount: number, vertices: GPUBuffer, indices: GPUBuffer, woodCount: number,
    instances: GPUBuffer, crownHeight: number }[] = [];
  private atlas: GPUTexture | null = null;
  private atlasCells: [number, number] = [1, 1];
  private placed: Placed[] = [];
  private placedFor = '';
  private readonly instanceData = new Float32Array(MaxInstances * InstanceFloats);
  /** Trees drawn last frame. */
  TreesDrawn = 0;

  constructor(gpu: GraphicsDevice) {
    this.gpu = gpu;
    const device = gpu.Device;
    this.layout = device.createBindGroupLayout({
      label: 'near trees',
      entries: [
        UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT),
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [SceneLayout(gpu), this.layout] });
    // Alpha to coverage: smooth cut-out edges. (The alpha isn't written: it's coverage, not see-through.)
    const targets = gpu.FrameTargets({ alphaToCoverage: true, writeMask: GPUColorWrite.RED | GPUColorWrite.GREEN | GPUColorWrite.BLUE });
    const pipeline = (label: string, code: string, buffers: GPUVertexBufferLayout[]) => {
      const module = gpu.CreateShaderModule(code, label);
      return device.createRenderPipeline({
        label, layout,
        vertex: { module, entryPoint: 'vs', buffers },
        fragment: { module, entryPoint: 'fs', targets: targets.targets },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: targets.depthStencil,
        multisample: targets.multisample,
      });
    };
    this.spritePipeline = pipeline('near tree sprites', spriteShader, [{
      arrayStride: SpriteFloats * 4,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32' },
        { shaderLocation: 2, offset: 16, format: 'float32x2' },
        { shaderLocation: 3, offset: 24, format: 'float32x2' },
      ],
    }, InstanceLayout]);
    this.woodPipeline = pipeline('near tree wood', woodShader, [TreeVertexLayout, InstanceLayout]);
  }

  /**
   * Bakes the cluster pictures and uploads each tree's trunk and limbs,
   * from the tree worker's meshes (in Species order), a tree a frame; the
   * trees drawn meanwhile are the ones before (if any). Resolves to a
   * function that swaps the new ones in and lets the old ones go, for
   * TreeCards to call when its pictures of the same trees are ready too.
   *
   * The atlas is laid out as the sprites sample it: cluster (column, row)
   * from texel (0, 0) (u, v = 0), each picture's up towards larger v (the
   * bake's projection flipped: see BakeFlipY).
   */
  async Bake(trees: TreeMesh[]): Promise<() => void> {
    const { gpu } = this;
    const device = gpu.Device;
    const total = trees.reduce((n, t) => n + t.Clusters.length / ClusterFloats, 0);
    const rows = Math.ceil(total / AtlasColumns);
    const width = AtlasColumns * CellPixels, height = rows * CellPixels;
    const target = device.createTexture({ label: 'cluster bake', size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const depth = device.createTexture({ label: 'cluster bake depth', size: [width, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const attachments = (load: GPULoadOp): GPURenderPassDescriptor => ({
      label: 'cluster bake',
      colorAttachments: [{ view: target.createView(), loadOp: load, storeOp: 'store', clearValue: [...Background, 0] }],
      depthStencilAttachment: { view: depth.createView(), depthLoadOp: load, depthStoreOp: 'store', depthClearValue: 1 },
    });
    gpu.RunNow((encoder) => encoder.beginRenderPass(attachments('clear')).end(), 'cluster bake clear');
    const viewLayout = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform', hasDynamicOffset: true } }],
    });
    const module = gpu.CreateShaderModule(bakeShader, 'cluster bake');
    const pipeline = device.createRenderPipeline({
      label: 'cluster bake',
      layout: device.createPipelineLayout({ bindGroupLayouts: [viewLayout] }),
      vertex: { module, entryPoint: 'vs', buffers: [TreeVertexLayout] },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });
    // Each cluster's view, worked out up front into one buffer.
    const viewData = new Float32Array(Math.max(1, total) * BakeViewStep / 4);
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();
    let cell = 0;
    for (const tree of trees)
      for (let k = 0; k < tree.Clusters.length; k += ClusterFloats) {
        // Each cluster seen from outside the crown, framed by its reach.
        const [cx, cy, cz, reach, ox, oz] = tree.Clusters.subarray(k, k + ClusterFloats);
        mat4.orthoZO(projection, -reach, reach, -reach, reach, 0.05, reach * 8);
        mat4.multiply(projection, BakeFlipY, projection);
        mat4.lookAt(view, [cx + ox * reach * 4, cy, cz + oz * reach * 4], [cx, cy, cz], [0, 1, 0]);
        mat4.multiply(viewProjection, projection, view);
        viewData.set(viewProjection, cell++ * BakeViewStep / 4);
      }
    const viewBuffer = gpu.CreateBuffer(viewData, GPUBufferUsage.UNIFORM, 'cluster bake views');
    const viewGroup = device.createBindGroup({ layout: viewLayout, entries: [{ binding: 0, resource: { buffer: viewBuffer, size: 64 } }] });

    cell = 0;
    const species: NearTrees['species'] = [];
    for (const tree of trees) {
      // The whole tree's vertices; its trunk and limbs (and, for baking, its clusters) by index ranges.
      const vertices = await UploadBufferAsync(gpu, tree.Vertices, GPUBufferUsage.VERTEX);
      const indices = await UploadBufferAsync(gpu, tree.Indices, GPUBufferUsage.INDEX);
      await NextFrame();
      const sprites: number[] = [];
      gpu.RunNow((encoder) => {
        const pass = encoder.beginRenderPass(attachments('load'));
        pass.setPipeline(pipeline);
        pass.setVertexBuffer(0, vertices);
        pass.setIndexBuffer(indices, 'uint32');
        for (let k = 0; k < tree.Clusters.length; k += ClusterFloats) {
          const [cx, cy, cz, reach, , , first, count] = tree.Clusters.subarray(k, k + ClusterFloats);
          const column = cell % AtlasColumns, row = Math.floor(cell / AtlasColumns);
          pass.setBindGroup(0, viewGroup, [cell * BakeViewStep]);
          pass.setViewport(column * CellPixels, row * CellPixels, CellPixels, CellPixels, 0, 1);
          pass.setScissorRect(column * CellPixels, row * CellPixels, CellPixels, CellPixels);
          if (count > 0)
            pass.drawIndexed(count, 1, first);
          for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
            sprites.push(cx, cy, cz, reach, x, y, column, row);
          cell++;
        }
        pass.end();
      }, 'cluster bake');
      await device.queue.onSubmittedWorkDone();
      species.push({
        sprites: gpu.CreateBuffer(new Float32Array(sprites), GPUBufferUsage.VERTEX, 'cluster sprites'), spriteCount: sprites.length / SpriteFloats,
        vertices, indices, woodCount: tree.WoodIndexCount,
        instances: device.createBuffer({ label: 'near tree instances', size: this.instanceData.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }),
        crownHeight: tree.Height * 0.6,
      });
    }
    viewBuffer.destroy();
    // Read back (rows top first: texture order) and made into mipmaps without holding up a frame.
    const [pixels] = await ReadPixelsAsync(gpu, [target]);
    target.destroy();
    depth.destroy();
    const atlas = await UploadCardAtlas(gpu, pixels, width, height, AtlasColumns, rows, CellPixels, MaxLevel, Background, 0.6);
    return () => {
      for (const old of this.species)
        [old.sprites, old.vertices, old.indices, old.instances].forEach((buffer) => buffer.destroy());
      this.atlas?.destroy();
      this.species = species;
      this.atlas = atlas;
      this.atlasCells = [AtlasColumns, rows];
      this.group = device.createBindGroup({
        label: 'near trees',
        layout: this.layout,
        entries: [
          gpu.Uniforms.Binding(0, Near.Size),
          { binding: 1, resource: atlas.createView() },
          { binding: 2, resource: gpu.Sampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' }) },
        ],
      });
    };
  }

  /**
   * The trees near the player's spot on the chart, as the cards' placement
   * shader places them (TreeCards placeShader, its finest ring).
   */
  private place(pu: number, pv: number, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }) {
    const { Anchor: a, AxisX: ax, AxisZ: az } = chart;
    const ci = Math.round(pu / Spacing), cj = Math.round(pv / Spacing);
    const reach = Math.ceil(NearFadeEnd / Spacing) + 1;
    const landAt = (u: number, v: number) => {
      const d = [0, 1, 2].map((k) => a[k] * Radius + ax[k] * u + az[k] * v);
      const length = Math.hypot(d[0], d[1], d[2]);
      const up = d.map((x) => x / length) as [number, number, number];
      return { up, land: TerrainHeight(up[0] * Radius, up[1] * Radius, up[2] * Radius) };
    };
    this.placed = [];
    for (let j = cj - reach; j <= cj + reach; j++)
      for (let i = ci - reach; i <= ci + reach; i++) {
        const u = (i + 0.1 + 0.8 * cellHash(i, j, 1)) * Spacing, v = (j + 0.1 + 0.8 * cellHash(i, j, 2)) * Spacing;
        if (Math.hypot(u - pu, v - pv) > NearFadeEnd + 6 || cellHash(i, j, 6) > wooded(u, v))
          continue;
        const { up, land } = landAt(u, v);
        if (cellHash(i, j, 7) > forestLand(land))
          continue;
        const rise = Math.hypot(landAt(u + 6, v).land - land, landAt(u, v + 6).land - land) / 6;
        if (rise > 0.6)
          continue;
        const conifer = smoothstep(85, 140, land + (cellHash(i, j, 8) - 0.5) * 50);
        const r = Radius + land - 0.4;
        this.placed.push({
          base: Position(Centre[0] + up[0] * r, Centre[1] + up[1] * r, Centre[2] + up[2] * r),
          up: vec3.fromValues(up[0], up[1], up[2]),
          species: (conifer > 0.5 ? 2 : 0) + (cellHash(i, j, 5) >= 0.5 ? 1 : 0),
          yaw: cellHash(i, j, 9) * Math.PI * 2,
          size: 0.9 + 0.45 * cellHash(i, j, 4),
          order: cellHash(i, j, 3),
        });
      }
  }

  /**
   * Draws the trees near `around` (the player; world position, doubles),
   * into the frame pass, each switching from its card at its own distance.
   * @param scene This frame's scene uniforms (the camera at `eye`).
   */
  Draw(scene: SceneBinding, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    around: ReadonlyVec3) {
    this.TreesDrawn = 0;
    if (!this.atlas || !this.group)
      return;
    const { gpu } = this;
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;
    const key = `${chart.Version} ${Math.round(pu / Spacing)} ${Math.round(pv / Spacing)}`;
    if (key !== this.placedFor) {
      this.place(pu, pv, chart);
      this.placedFor = key;
    }

    // Each species' trees in reach, relative to the camera, with their fades.
    const counts = this.species.map(() => 0);
    const lists = this.species.map(() => [] as number[]);
    for (const tree of this.placed) {
      const fade = 1;
      if (vec3.distance(tree.base, around) >= NearSwitch(tree.order) || !this.species[tree.species])
        continue;
      lists[tree.species].push(tree.base[0] - eye[0], tree.base[1] - eye[1], tree.base[2] - eye[2], tree.up[0], tree.up[1], tree.up[2], tree.yaw, tree.size, fade);
      counts[tree.species]++;
    }

    const pass = gpu.Pass;
    pass.setBindGroup(0, scene.group, [scene.offset]);
    this.species.forEach((species, s) => {
      if (!counts[s])
        return;
      const count = Math.min(counts[s], MaxInstances);
      this.instanceData.set(lists[s].slice(0, count * InstanceFloats));
      gpu.Device.queue.writeBuffer(species.instances, 0, this.instanceData, 0, count * InstanceFloats);
      this.TreesDrawn += count;
      const { offset, data } = gpu.Uniforms.Alloc(Near.Size);
      Near.Write(data, { atlasCells: this.atlasCells, crownHeight: species.crownHeight });
      pass.setBindGroup(1, this.group!, [offset]);

      pass.setPipeline(this.woodPipeline);
      pass.setVertexBuffer(0, species.vertices);
      pass.setVertexBuffer(1, species.instances);
      pass.setIndexBuffer(species.indices, 'uint32');
      pass.drawIndexed(species.woodCount, count);

      pass.setPipeline(this.spritePipeline);
      pass.setVertexBuffer(0, species.sprites);
      pass.draw(species.spriteCount, count);
    });
  }
}
