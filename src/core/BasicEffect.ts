import { mat3, mat4, vec3, type ReadonlyMat4 } from "gl-matrix";
import type Color from "../types/Color";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import GetUniformLocation from "../utils/GetUniformLocation";

const vertexShader = `#version 300 es
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_normal;

uniform mat4 u_world;
uniform mat4 u_viewProjection;
uniform mat3 u_normalMatrix;
uniform float u_logDepthFar;   // > 0: logarithmic depth out to this distance (see LogDepthFar)

out vec3 v_worldPosition;
out vec3 v_normal;

void main() {
  vec4 world = u_world * vec4(a_position, 1.0);
  v_worldPosition = world.xyz;
  v_normal = u_normalMatrix * a_normal;
  gl_Position = u_viewProjection * world;
  if (u_logDepthFar > 0.0)
    gl_Position.z = (2.0 * log2(max(1e-6, 1.0 + gl_Position.w)) / log2(1.0 + u_logDepthFar) - 1.0) * gl_Position.w;
}`;

const fragmentShader = `#version 300 es
precision highp float;

in vec3 v_worldPosition;
in vec3 v_normal;

uniform vec4 u_diffuseColor;
uniform vec3 u_ambient;
uniform vec3 u_eyePosition;
uniform bool u_lightingEnabled;
// Three directional lights: direction the light travels, diffuse and specular colour.
uniform vec3 u_lightDirection[3];
uniform vec3 u_lightDiffuse[3];
uniform vec3 u_lightSpecular[3];
uniform float u_specularPower;

out vec4 outColor;

void main() {
  if (!u_lightingEnabled) {
    outColor = u_diffuseColor;
    return;
  }
  // Back faces (e.g. inside an open model) are lit from their own side.
  vec3 n = normalize(gl_FrontFacing ? v_normal : -v_normal);
  vec3 toEye = normalize(u_eyePosition - v_worldPosition);
  vec3 diffuse = u_ambient;
  vec3 specular = vec3(0.0);
  for (int i = 0; i < 3; ++i) {
    vec3 toLight = -u_lightDirection[i];
    float d = max(dot(n, toLight), 0.0);
    diffuse += u_lightDiffuse[i] * d;
    if (d > 0.0)
      specular += u_lightSpecular[i] * pow(max(dot(n, normalize(toLight + toEye)), 0.0), u_specularPower);
  }
  outColor = vec4(u_diffuseColor.rgb * diffuse + specular, u_diffuseColor.a);
}`;

/**
 * A simple lit shader for 3D models, in the spirit of XNA's BasicEffect:
 * set World, View, Projection and DiffuseColor, then Apply before drawing.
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

  private readonly gl;
  private readonly program;
  private readonly uniforms;
  private readonly viewProjection = mat4.create();
  private readonly normalMatrix = mat3.create();
  private readonly inverseView = mat4.create();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    const uniformLocation = (name: string) => GetUniformLocation(gl, this.program, name);
    this.uniforms = {
      world: uniformLocation('u_world'),
      viewProjection: uniformLocation('u_viewProjection'),
      normalMatrix: uniformLocation('u_normalMatrix'),
      diffuseColor: uniformLocation('u_diffuseColor'),
      ambient: uniformLocation('u_ambient'),
      eyePosition: uniformLocation('u_eyePosition'),
      lightingEnabled: uniformLocation('u_lightingEnabled'),
      lightDirection: uniformLocation('u_lightDirection'),
      lightDiffuse: uniformLocation('u_lightDiffuse'),
      lightSpecular: uniformLocation('u_lightSpecular'),
      specularPower: uniformLocation('u_specularPower'),
      logDepthFar: uniformLocation('u_logDepthFar'),
    };
  }

  /** Uses this shader and uploads the current settings. */
  Apply() {
    const { gl, uniforms: u } = this;
    gl.useProgram(this.program);

    mat4.multiply(this.viewProjection, this.Projection, this.View);
    mat3.normalFromMat4(this.normalMatrix, this.World);
    mat4.invert(this.inverseView, this.View);

    gl.uniformMatrix4fv(u.world, false, this.World);
    gl.uniformMatrix4fv(u.viewProjection, false, this.viewProjection);
    gl.uniformMatrix3fv(u.normalMatrix, false, this.normalMatrix);
    gl.uniform4fv(u.diffuseColor, this.DiffuseColor);
    gl.uniform3fv(u.ambient, this.AmbientLightColor);
    gl.uniform3f(u.eyePosition, this.inverseView[12], this.inverseView[13], this.inverseView[14]);
    gl.uniform1i(u.lightingEnabled, this.LightingEnabled ? 1 : 0);
    gl.uniform1f(u.specularPower, this.SpecularPower);
    gl.uniform1f(u.logDepthFar, this.LogDepthFar);

    const directions: number[] = [], diffuse: number[] = [], specular: number[] = [];
    for (const light of this.DirectionalLights) {
      directions.push(...vec3.normalize(vec3.create(), light.Direction));
      diffuse.push(...light.DiffuseColor);
      specular.push(...light.SpecularColor);
    }
    gl.uniform3fv(u.lightDirection, directions);
    gl.uniform3fv(u.lightDiffuse, diffuse);
    gl.uniform3fv(u.lightSpecular, specular);
  }
}
