import { vec3, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import { ChartGLSL, ChartUniformNames, SetChartUniforms } from "../Chart";
import { Centre, Position, Radius } from "../Planet";
import TerrainHeights, { HeightsGLSL } from "../TerrainHeights";
import { BedrockGLSL, SiteGLSL } from "../trees/Woods";
import { OpenGLSL } from "./OpenLand";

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
 */
const Cell = 4, Cells = 128, Step = 4;

/** Reading it: grassShareAt(w), the grass's share of the ground at chart point w (1 till it's worked out). */
export const OpenMapGLSL = `
uniform lowp sampler2D u_openMap;
uniform bool u_openMapReady;
float grassShareAt(vec2 w) {
  return u_openMapReady ? texelFetch(u_openMap, ivec2(floor(w / ${Cell.toFixed(1)})) & ${Cells - 1}, 0).r : 1.0;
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
    climate = fractalNoise(u_anchorBase, u_anchorFraction + offset, 65536.0, 3, 91, ${Cell.toFixed(1)});
  }
  Site site = siteAt(up, land, climate, w, bedrockAt(u_anchorBase, u_anchorFraction + offset, ${Cell.toFixed(1)}));
  outShare = vec4(openGrassShare(site, w), 0.0, 0.0, 1.0);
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
  }

  /** OpenMapGLSL's uniform names. */
  static readonly UniformNames = ['u_openMap', 'u_openMapReady'] as const;

  /** Works it out again round `around` (the player), if they've moved far enough or the land's changed: before the frame's drawing. */
  Update(eye: ReadonlyVec3, chart: Chart, around: ReadonlyVec3) {
    const { gl } = this;
    if (!chart.Heights?.Ready)
      return;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, chart.Anchor);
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

  /** Sets OpenMapGLSL's uniforms (in the current program), its texture on texture unit `unit`. */
  Bind(u: Record<string, WebGLUniformLocation | null>, unit: number) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_openMap, unit);
    gl.uniform1i(u.u_openMapReady, this.key ? 1 : 0);
  }
}
