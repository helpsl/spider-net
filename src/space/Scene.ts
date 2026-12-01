import { mat3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../core/GraphicsDevice";
import { UniformRing } from "../core/GraphicsDevice";
import UniformStruct from "../core/UniformStruct";
import { Exposure } from "./Atmosphere";
import type DayNight from "./DayNight";
import { Centre, Radius } from "./Planet";
import { TerrainNoiseWGSL } from "./TerrainNoise";

/**
 * What every shader drawing the planet's scene shares, set once a frame:
 * the camera, the sun and the light, and the terrain's chart (see
 * TerrainRenderer). Bound as group 0 by every scene pipeline (SceneWGSL
 * declares it as `scene`); each renderer's own uniforms and textures go
 * in groups 1 and up.
 *
 * Everything is camera-relative: the camera at the origin.
 */
export const Scene = new UniformStruct(`struct Scene {
  viewProjection: mat4x4f,         // camera-relative
  inverseViewProjection: mat4x4f,
  chart: mat3x3f,                  // the terrain's chart: columns its two axes, and up at the anchor
  centreFromCamera: vec3f,         // the planet's centre
  radius: f32,
  toSun: vec3f,                    // unit vector towards the sun
  logDepthFar: f32,                // farthest distance drawn; 0 for ordinary depth
  sunColor: vec3f,                 // the sunlight reaching the player (DayNight.SunColor)
  exposure: f32,                   // for toneMap (Atmosphere.Exposure)
  ambient: vec3f,                  // the sky's light (DayNight.Ambient)
  time: f32,                       // seconds, for things that move (wind, waves)
  moonColor: vec3f,                // the moon's light, at night (else 0)
  daylight: f32,                   // 0 night .. 1 day
  anchorFromCamera: vec3f,         // the chart's anchor: its surface point, relative to the camera
  pad0: f32,
  anchorBase: vec3f,               // ... from the planet's centre: whole metres...
  pad1: f32,
  anchorFraction: vec3f,           // ... and the rest
  pad2: f32,
  aroundFromCamera: vec3f,         // the player (the ship, or the walker)
  pad3: f32,
}`);

/** The scene's declaration and binding, for a shader's text. */
export const SceneWGSL = `
${Scene.WGSL}
@group(0) @binding(0) var<uniform> scene: Scene;
`;

/** The terrain's chart (see TerrainRenderer): a plane tangent to the planet at an anchor near the camera. */
export interface Chart {
  Anchor: ReadonlyVec3;
  AxisX: ReadonlyVec3;
  AxisZ: ReadonlyVec3;
  Version: number;
}

/** The scene's uniforms for a frame, bound once and shared (see Scene). */
export interface SceneBinding {
  group: GPUBindGroup;
  offset: number;
  /** The camera-relative view-projection (as in the uniforms), for culling on the CPU. */
  viewProjection: ReadonlyMat4;
}

const layouts = new WeakMap<GPUDevice, { layout: GPUBindGroupLayout, group: GPUBindGroup }>();

/** Group 0's layout, for every scene pipeline. */
export function SceneLayout(gpu: GraphicsDevice): GPUBindGroupLayout {
  return sceneGroup(gpu).layout;
}

function sceneGroup(gpu: GraphicsDevice) {
  let entry = layouts.get(gpu.Device);
  if (!entry) {
    const layout = gpu.Device.createBindGroupLayout({
      label: 'scene',
      entries: [UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE)],
    });
    entry = { layout, group: gpu.Device.createBindGroup({ layout, entries: [gpu.Uniforms.Binding(0, Scene.Size)] }) };
    layouts.set(gpu.Device, entry);
  }
  return entry;
}

/** Writes this frame's scene uniforms; bind the result as group 0 (pass.setBindGroup(0, group, [offset])). */
export function WriteScene(gpu: GraphicsDevice, view: {
  viewProjection: ReadonlyMat4, inverseViewProjection: ReadonlyMat4, eye: ReadonlyVec3, around: ReadonlyVec3,
  chart: Chart, dayNight: DayNight, logDepthFar: number, time: number, wind?: number,
}): SceneBinding {
  const { eye, chart, dayNight } = view;
  const a = chart.Anchor;
  // The anchor's surface point: from the centre (split into whole metres
  // and the rest, for exact noise) and from the camera (doubles, then small).
  const anchorFromCentre = [a[0] * Radius, a[1] * Radius, a[2] * Radius];
  const base = anchorFromCentre.map(Math.round);
  const { offset, data } = gpu.Uniforms.Alloc(Scene.Size);
  Scene.Write(data, {
    viewProjection: view.viewProjection,
    inverseViewProjection: view.inverseViewProjection,
    chart: mat3.fromValues(chart.AxisX[0], chart.AxisX[1], chart.AxisX[2], chart.AxisZ[0], chart.AxisZ[1], chart.AxisZ[2], a[0], a[1], a[2]),
    centreFromCamera: [Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]],
    radius: Radius,
    toSun: dayNight.ToSun,
    logDepthFar: view.logDepthFar,
    sunColor: dayNight.SunColor,
    exposure: Exposure(dayNight.SunColor),
    ambient: dayNight.Ambient,
    time: view.time,
    moonColor: dayNight.Daylight < 0.5 ? dayNight.LightColor : [0, 0, 0],
    daylight: dayNight.Daylight,
    anchorFromCamera: [Centre[0] + anchorFromCentre[0] - eye[0], Centre[1] + anchorFromCentre[1] - eye[1], Centre[2] + anchorFromCentre[2] - eye[2]],
    anchorBase: base,
    anchorFraction: [anchorFromCentre[0] - base[0], anchorFromCentre[1] - base[1], anchorFromCentre[2] - base[2]],
    aroundFromCamera: [view.around[0] - eye[0], view.around[1] - eye[1], view.around[2] - eye[2]],
  });
  return { group: sceneGroup(gpu).group, offset, viewProjection: view.viewProjection };
}

/**
 * Log depth: shared by every shader that draws into the scene's depth
 * buffer. Rewrites a clip-space position's depth (0..1) as log2 of its
 * distance, so precision is spread evenly from a metre to thousands of
 * kilometres.
 */
export const LogDepthWGSL = `
fn logDepth(clip: vec4f) -> vec4f {
  var out = clip;
  if (scene.logDepthFar > 0.0) {
    out.z = log2(max(1e-6, 1.0 + clip.w)) / log2(1.0 + scene.logDepthFar) * clip.w;
  }
  return out;
}
`;

/**
 * The chart in WGSL: a plane tangent to the planet at the anchor, where
 * the terrain (and things laid out on it, like grass cards) are placed;
 * land heights on it. Includes TerrainNoiseWGSL.
 */
export const ChartWGSL = `
${TerrainNoiseWGSL}

// The sphere's surface point under chart point w, relative to the anchor's
// surface point (in the chart's axes), and the up direction there. Worked
// out with small numbers only: q - 1 is computed without subtracting.
struct Surface {
  offset: vec3f,
  up: vec3f,
};

fn surfaceFromChart(w: vec2f) -> Surface {
  let r2 = dot(w, w) / (scene.radius * scene.radius);
  let root = sqrt(1.0 + r2);
  let q = 1.0 / root;
  let qMinusOne = -r2 / (root * (1.0 + root));
  return Surface(scene.chart * vec3f(w * q, scene.radius * qMinusOne), scene.chart * vec3f(w / scene.radius * q, q));
}

// Land height and the surface point (relative to the anchor) at chart point w.
struct Land {
  height: f32,
  offset: vec3f,
  up: vec3f,
};

fn landAt(w: vec2f, detail: f32) -> Land {
  let s = surfaceFromChart(w);
  return Land(terrainHeight(scene.anchorBase, scene.anchorFraction + s.offset, detail), s.offset, s.up);
}

// The same, given the land's broad parts (terrainBroad) from a point close by.
fn landAtWith(broad: TerrainBroad, w: vec2f, detail: f32) -> Land {
  let s = surfaceFromChart(w);
  return Land(terrainHeightWith(broad, scene.anchorBase, scene.anchorFraction + s.offset, detail), s.offset, s.up);
}

// The broad parts of the land's height at chart point w (see terrainBroad).
fn broadAt(w: vec2f, detail: f32) -> TerrainBroad {
  return terrainBroad(scene.anchorBase, scene.anchorFraction + surfaceFromChart(w).offset, detail);
}
`;

/** GLSL's mod (the result takes the sign of y), which WGSL's % doesn't do for negatives. */
export const ModWGSL = `
fn mod1(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn mod2(x: vec2f, y: f32) -> vec2f { return x - y * floor(x / y); }
fn mod3(x: vec3f, y: f32) -> vec3f { return x - y * floor(x / y); }
`;
