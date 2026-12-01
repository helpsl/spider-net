import { mat3, mat4, vec3, type ReadonlyMat4 } from "gl-matrix";
import type Color from "../types/Color";
import type GraphicsDevice from "./GraphicsDevice";
import { UniformRing } from "./GraphicsDevice";
import type PrimitiveMesh from "./PrimitiveMesh";
import UniformStruct from "./UniformStruct";

const Settings = new UniformStruct(`struct Settings {
  world: mat4x4f,
  viewProjection: mat4x4f,
  normalMatrix: mat3x3f,
  diffuseColor: vec4f,
  ambient: vec3f,
  logDepthFar: f32,     // > 0: logarithmic depth out to this distance (see LogDepthFar)
  eyePosition: vec3f,
  lightingEnabled: f32,
  // Three directional lights: direction the light travels, diffuse and specular colour (w: specular power, in the first).
  lightDirection: array<vec4f, 3>,
  lightDiffuse: array<vec4f, 3>,
  lightSpecular: array<vec4f, 3>,
  specularPower: f32,
}`);

const shader = `
${Settings.WGSL}
@group(0) @binding(0) var<uniform> u: Settings;

struct Out {
  @builtin(position) position: vec4f,
  @location(0) worldPosition: vec3f,
  @location(1) normal: vec3f,
};

@vertex fn vs(@location(0) position: vec3f, @location(1) normal: vec3f) -> Out {
  let world = u.world * vec4f(position, 1.0);
  var out: Out;
  out.worldPosition = world.xyz;
  out.normal = u.normalMatrix * normal;
  out.position = u.viewProjection * world;
  if (u.logDepthFar > 0.0) {
    out.position.z = log2(max(1e-6, 1.0 + out.position.w)) / log2(1.0 + u.logDepthFar) * out.position.w;
  }
  return out;
}

@fragment fn fs(in: Out, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  if (u.lightingEnabled < 0.5) {
    return u.diffuseColor;
  }
  // Back faces (e.g. inside an open model) are lit from their own side.
  let n = normalize(select(-in.normal, in.normal, front));
  let toEye = normalize(u.eyePosition - in.worldPosition);
  var diffuse = u.ambient;
  var specular = vec3f(0.0);
  for (var i = 0; i < 3; i++) {
    let toLight = -u.lightDirection[i].xyz;
    let d = max(dot(n, toLight), 0.0);
    diffuse += u.lightDiffuse[i].xyz * d;
    if (d > 0.0) {
      specular += u.lightSpecular[i].xyz * pow(max(dot(n, normalize(toLight + toEye)), 0.0), u.specularPower);
    }
  }
  return vec4f(u.diffuseColor.rgb * diffuse + specular, u.diffuseColor.a);
}`;

/**
 * A simple lit shader for 3D models, in the spirit of XNA's BasicEffect:
 * set World, View, Projection and DiffuseColor, then Draw meshes with it
 * (into the frame pass).
 */
export default class BasicEffect {
  World: ReadonlyMat4 = mat4.create();
  View: ReadonlyMat4 = mat4.create();
  Projection: ReadonlyMat4 = mat4.create();
  DiffuseColor: Color = [1, 1, 1, 1];
  LightingEnabled = true;
  SpecularPower = 16;
  AmbientLightColor = vec3.fromValues(0.05333332, 0.09882354, 0.1819608);
  /**
   * Logarithmic depth out to this distance, for scenes from metres to
   * thousands of kilometres (with shaders that do the same); 0 for ordinary depth.
   */
  LogDepthFar = 0;
  /** Key, fill and back light, matching XNA's default lighting rig. */
  readonly DirectionalLights = [
    { Direction: vec3.fromValues(-0.5265408, -0.5735765, -0.6275069), DiffuseColor: vec3.fromValues(1, 0.9607844, 0.8078432), SpecularColor: vec3.fromValues(1, 0.9607844, 0.8078432) },
    { Direction: vec3.fromValues(0.7198464, 0.3420201, 0.6040227), DiffuseColor: vec3.fromValues(0.9647059, 0.7607844, 0.4078432), SpecularColor: vec3.fromValues(0, 0, 0) },
    { Direction: vec3.fromValues(0.4545195, -0.7660444, 0.4545195), DiffuseColor: vec3.fromValues(0.3231373, 0.3607844, 0.3937255), SpecularColor: vec3.fromValues(0.3231373, 0.3607844, 0.3937255) },
  ];

  /** Which faces are left out ('none' for open models seen from inside). */
  CullMode: GPUCullMode = 'back';
  /** Whether it's hidden behind what's nearer (and hides what's further). */
  DepthTest = true;

  private readonly layout: GPUBindGroupLayout;
  private readonly pipelineLayout: GPUPipelineLayout;
  private readonly module: GPUShaderModule;
  private readonly bindGroup: GPUBindGroup;
  private readonly pipelines = new Map<string, GPURenderPipeline>();
  private readonly viewProjection = mat4.create();
  private readonly normalMatrix = mat3.create();
  private readonly inverseView = mat4.create();

  constructor(private readonly gpu: GraphicsDevice) {
    const device = gpu.Device;
    this.module = gpu.CreateShaderModule(shader, 'basic effect');
    this.layout = device.createBindGroupLayout({ entries: [UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT)] });
    this.pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [this.layout] });
    this.bindGroup = device.createBindGroup({ layout: this.layout, entries: [gpu.Uniforms.Binding(0, Settings.Size)] });
  }

  private pipeline(geometry: { layout: GPUVertexBufferLayout, topology: GPUPrimitiveTopology }) {
    const key = `${geometry.topology} ${this.CullMode} ${this.DepthTest} ${JSON.stringify(geometry.layout)}`;
    let pipeline = this.pipelines.get(key);
    if (!pipeline) {
      const targets = this.gpu.FrameTargets({ depthWrite: this.DepthTest, depthCompare: this.DepthTest ? 'less' : 'always' });
      // Only the position and normal (locations 0 and 1) are read.
      const layout = { ...geometry.layout, attributes: [...geometry.layout.attributes].filter((a) => a.shaderLocation <= 1) };
      pipeline = this.gpu.Device.createRenderPipeline({
        label: 'basic effect',
        layout: this.pipelineLayout,
        vertex: { module: this.module, entryPoint: 'vs', buffers: [layout] },
        fragment: { module: this.module, entryPoint: 'fs', targets: targets.targets },
        primitive: { topology: geometry.topology, cullMode: this.CullMode },
        depthStencil: targets.depthStencil,
        multisample: targets.multisample,
      });
      this.pipelines.set(key, pipeline);
    }
    return pipeline;
  }

  /** Draws `mesh` (solid, or its wireframe) with the current settings, into the frame pass. */
  Draw(mesh: PrimitiveMesh, wireframe = false) {
    mat4.multiply(this.viewProjection, this.Projection, this.View);
    mat3.normalFromMat4(this.normalMatrix, this.World);
    mat4.invert(this.inverseView, this.View);
    const directions: number[] = [], diffuse: number[] = [], specular: number[] = [];
    for (const light of this.DirectionalLights) {
      directions.push(...vec3.normalize(vec3.create(), light.Direction), 0);
      diffuse.push(...light.DiffuseColor, 0);
      specular.push(...light.SpecularColor, 0);
    }
    const { offset, data } = this.gpu.Uniforms.Alloc(Settings.Size);
    Settings.Write(data, {
      world: this.World, viewProjection: this.viewProjection, normalMatrix: this.normalMatrix,
      diffuseColor: this.DiffuseColor, ambient: this.AmbientLightColor, logDepthFar: this.LogDepthFar,
      eyePosition: [this.inverseView[12], this.inverseView[13], this.inverseView[14]], lightingEnabled: this.LightingEnabled,
      lightDirection: directions, lightDiffuse: diffuse, lightSpecular: specular, specularPower: this.SpecularPower,
    });
    const pass = this.gpu.Pass;
    pass.setPipeline(this.pipeline(wireframe ? mesh.Wire : mesh.Solid));
    pass.setBindGroup(0, this.bindGroup, [offset]);
    mesh.Draw(pass, wireframe);
  }
}
