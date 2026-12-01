import { vec3, vec4, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../core/GraphicsDevice";
import { UniformRing } from "../core/GraphicsDevice";
import UniformStruct from "../core/UniformStruct";
import { AtmosphereWGSL, ToneMapWGSL } from "./Atmosphere";
import { PlanetAxis } from "./DayNight";
import type DayNight from "./DayNight";
import { SceneLayout, SceneWGSL, type SceneBinding } from "./Scene";

/**
 * The sky behind everything: gradient, sun disc and stars, worked out per
 * pixel but only where nothing else was drawn. It's drawn after the scene,
 * at the far plane with the depth test, so terrain-covered pixels cost
 * nothing. A few dozen instructions per sky pixel, no textures, no extra
 * buffers: cheap on phones.
 *
 * Then the glare: a soft additive glow around the sun's position on screen,
 * over the scene too, faded out when terrain hides the sun.
 */

const SkySettings = new UniformStruct(`struct SkySettings {
  axis: vec3f,          // the planet's axis: the stars turn about it
  stars: f32,
  skyAngle: f32,
  pixelAngle: f32,      // radians per pixel, for star and sun edges
}`);

const skyShader = `
${SceneWGSL}
${SkySettings.WGSL}
@group(1) @binding(0) var<uniform> sky: SkySettings;
${AtmosphereWGSL}
${ToneMapWGSL}

struct Out { @builtin(position) position: vec4f, @location(0) ndc: vec2f };

@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0;
  var out: Out;
  out.ndc = corner;
  // At the far plane: drawn only where the depth buffer is still clear.
  out.position = vec4f(corner, 1.0, 1.0);
  return out;
}

fn hash(q: vec3f) -> f32 {
  var p = fract(q * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

@fragment fn fs(in: Out) -> @location(0) vec4f {
  // The ray through this pixel, from the camera (at the origin) through the
  // near plane: the far plane's point is lost to rounding when far / near is
  // huge (on foot, with a close near plane).
  let near = scene.inverseViewProjection * vec4f(in.ndc, 0.0, 1.0);
  let dir = normalize(near.xyz / near.w);

  // The air's light along this direction, and what gets through from beyond it.
  let air = scattering(dir, 1e12, 10);
  var color = toneMap(air.inscatter);

  // Sun disc, about 2 degrees across, with a soft edge one pixel wide;
  // seen through the air (red and dim at the horizon, white from space).
  let sunAngle = acos(clamp(dot(dir, scene.toSun), -1.0, 1.0));
  let disc = 1.0 - smoothstep(0.017, 0.017 + sky.pixelAngle, sunAngle);
  color += toneMap(air.transmittance * 12.0) * disc;

  // Stars: one possible star per cell of a grid over directions, turning
  // with the planet. A few cells in a hundred hold one; each is a dot a few
  // pixels wide, so it survives the canvas being scaled down to fit a page.
  // They show through dark, clear sky only.
  let skyBrightness = dot(color, vec3f(0.3, 0.5, 0.2));
  if (sky.stars > 0.0 && skyBrightness < 0.3) {
    // Turned back by the planet's turn about its axis, so the stars stay fixed in space.
    let c = cos(sky.skyAngle);
    let s = sin(sky.skyAngle);
    let d = dir * c + cross(sky.axis, dir) * s + sky.axis * dot(sky.axis, dir) * (1.0 - c);
    let scale = 1.0 / (sky.pixelAngle * 8.0);
    let p = d * scale;
    let cell = floor(p);
    let h = hash(cell);
    if (h > 0.955) {
      let centre = cell + 0.5 + (vec3f(hash(cell + 1.7), hash(cell + 3.1), hash(cell + 5.3)) - 0.5) * 0.5;
      let dist = length(p - centre);
      let brightness = (h - 0.955) / 0.045;
      let star = (1.0 - smoothstep(0.06 + 0.1 * brightness, 0.2 + 0.12 * brightness, dist)) * (0.55 + 0.75 * brightness * brightness);
      color += vec3f(0.9, 0.93, 1.0) * star * sky.stars * air.transmittance * (1.0 - skyBrightness / 0.3);
    }
  }
  return vec4f(color, 1.0);
}`;

const Glare = new UniformStruct(`struct Glare {
  color: vec3f,
  pad: f32,
  centre: vec2f,   // the sun on screen, in clip space
  size: vec2f,     // the glow's half size, in clip space
}`);

const glareShader = `
${Glare.WGSL}
@group(0) @binding(0) var<uniform> glare: Glare;

struct Out { @builtin(position) position: vec4f, @location(0) offset: vec2f };

@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let corner = vec2f(f32(i >> 1u), f32(i & 1u)) * 2.0 - 1.0;
  var out: Out;
  out.offset = corner;
  out.position = vec4f(glare.centre + corner * glare.size, 0.0, 1.0);
  return out;
}

@fragment fn fs(in: Out) -> @location(0) vec4f {
  let r = length(in.offset);
  // A bright core and a wide, faint halo.
  var glow = exp(-r * r * 60.0) * 0.6 + exp(-r * 5.0) * 0.18;
  glow *= 1.0 - smoothstep(0.8, 1.0, r);
  return vec4f(glare.color * glow, 0.0);
}`;

export default class SkyRenderer {
  private readonly sky: GPURenderPipeline;
  private readonly glare: GPURenderPipeline;
  private readonly skyGroup: GPUBindGroup;
  private readonly glareGroup: GPUBindGroup;
  /** How much of the sun is visible (0..1), eased so glare doesn't flicker. */
  private sunVisibility = 1;

  constructor(private readonly gpu: GraphicsDevice) {
    const device = gpu.Device;
    const uniformLayout = device.createBindGroupLayout({ entries: [UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT)] });
    const skyModule = gpu.CreateShaderModule(skyShader, 'sky');
    const targets = gpu.FrameTargets({ depthWrite: false, depthCompare: 'less-equal' });
    this.sky = device.createRenderPipeline({
      label: 'sky',
      layout: device.createPipelineLayout({ bindGroupLayouts: [SceneLayout(gpu), uniformLayout] }),
      vertex: { module: skyModule, entryPoint: 'vs' },
      fragment: { module: skyModule, entryPoint: 'fs', targets: targets.targets },
      depthStencil: targets.depthStencil,
      multisample: targets.multisample,
    });
    this.skyGroup = device.createBindGroup({ layout: uniformLayout, entries: [gpu.Uniforms.Binding(0, SkySettings.Size)] });
    const glareModule = gpu.CreateShaderModule(glareShader, 'glare');
    const additive = gpu.FrameTargets({
      depthWrite: false, depthCompare: 'always',
      blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } },
    });
    this.glare = device.createRenderPipeline({
      label: 'glare',
      layout: device.createPipelineLayout({ bindGroupLayouts: [uniformLayout] }),
      vertex: { module: glareModule, entryPoint: 'vs' },
      fragment: { module: glareModule, entryPoint: 'fs', targets: additive.targets },
      primitive: { topology: 'triangle-strip' },
      depthStencil: additive.depthStencil,
      multisample: additive.multisample,
    });
    this.glareGroup = device.createBindGroup({ layout: uniformLayout, entries: [gpu.Uniforms.Binding(0, Glare.Size)] });
  }

  /**
   * Draws the sky where the depth buffer is still clear. Call after the
   * opaque scene.
   * @param space How far into space the camera is (SpaceFactor): the stars are out there, day or night.
   * @param fieldOfView Vertical field of view, radians.
   */
  DrawSky(scene: SceneBinding, dayNight: DayNight, space: number, fieldOfView: number) {
    const { offset, data } = this.gpu.Uniforms.Alloc(SkySettings.Size);
    SkySettings.Write(data, { axis: PlanetAxis, stars: Math.max(dayNight.Stars, space), skyAngle: dayNight.SkyAngle, pixelAngle: fieldOfView / this.gpu.Height });
    const pass = this.gpu.Pass;
    pass.setPipeline(this.sky);
    pass.setBindGroup(0, scene.group, [scene.offset]);
    pass.setBindGroup(1, this.skyGroup, [offset]);
    pass.draw(3);
  }

  /**
   * Adds the sun's glare over the scene. `sunVisible` says whether the sun
   * can be seen from the eye (not behind terrain); the glare eases towards it.
   * @param viewProjection Camera-relative (the camera at the origin).
   */
  DrawGlare(viewProjection: ReadonlyMat4, up: ReadonlyVec3, dayNight: DayNight, space: number, sunVisible: boolean, deltaTime: number) {
    this.sunVisibility += ((sunVisible ? 1 : 0) - this.sunVisibility) * Math.min(deltaTime * 8, 1);
    const sunHeight = vec3.dot(dayNight.ToSun, up);
    const strength = this.sunVisibility * Math.max(smoothstep(-0.04, 0.05, sunHeight), space);
    if (strength < 0.01)
      return;
    // The sun's position on screen (camera-relative): a point far away in its direction.
    const far = vec3.scale(vec3.create(), dayNight.ToSun, 10000);
    const clip = vec4.transformMat4(vec4.create(), [far[0], far[1], far[2], 1], viewProjection);
    if (clip[3] <= 0)
      return;
    const aspect = this.gpu.Width / this.gpu.Height;
    // The glare is the colour of the sunlight reaching the camera (orange through thick air).
    const sun = dayNight.SunColor;
    const brightest = Math.max(sun[0], sun[1], sun[2], 1e-6);
    const glow = strength * Math.min(1, brightest);
    const { offset, data } = this.gpu.Uniforms.Alloc(Glare.Size);
    Glare.Write(data, {
      centre: [clip[0] / clip[3], clip[1] / clip[3]], size: [0.9 / aspect, 0.9],
      color: [glow * sun[0] / brightest, glow * sun[1] / brightest, glow * sun[2] / brightest],
    });
    const pass = this.gpu.Pass;
    pass.setPipeline(this.glare);
    pass.setBindGroup(0, this.glareGroup, [offset]);
    pass.draw(4);
  }
}

/** 0 in the atmosphere, rising to 1 by 40 km above the sea: how much of the sky is space. */
export function SpaceFactor(height: number) {
  return smoothstep(4000, 40000, height);
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
