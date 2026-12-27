import CreateShaderProgram from "../../utils/CreateShaderProgram";
import { SeasonGLSL } from "../DayNight";
import { Radius } from "../Planet";
import { TerrainNoiseGLSL } from "../TerrainNoise";
import { Flora } from "./Flora";
import { CrownYearTexels, KindsGLSL, SeasonSteps, SiteGLSL, WoodsMapGLSL } from "./Woods";

/** Texels across each of the map's six faces: about 20 km each, finer than the species' ranges (Woods' RangeSize). */
const FaceSize = 512;
/** Rows of a face baked in a frame: the whole map over 6 x FaceSize / this frames (a thin slice of a phone's frame each). */
const RowsAFrame = 32;

const vertexShader = `#version 300 es
void main() {
  // One triangle over the whole target (the scissor picks the rows).
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const fragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform int u_face;
out vec4 outColor;
${TerrainNoiseGLSL}
${SiteGLSL}
${KindsGLSL}
${SeasonGLSL}
${WoodsMapGLSL}
// The direction a texel of cube face u_face looks along (the cube map's own layout).
vec3 faceDirection(vec2 st) {
  float sc = 2.0 * st.x - 1.0, tc = 2.0 * st.y - 1.0;
  if (u_face == 0) return vec3(1.0, -tc, -sc);
  if (u_face == 1) return vec3(-1.0, -tc, sc);
  if (u_face == 2) return vec3(sc, 1.0, tc);
  if (u_face == 3) return vec3(sc, -1.0, -tc);
  if (u_face == 4) return vec3(sc, -tc, 1.0);
  return vec3(-sc, -tc, -1.0);
}
void main() {
  outColor = woodsAt(normalize(faceDirection(gl_FragCoord.xy / ${FaceSize.toFixed(1)})), ${Radius.toFixed(1)});
}`;

/**
 * How the planet's woods look from above, everywhere (Woods' woodsAt: each
 * region its own species, at its own season), as a cube map the terrain
 * and the globe colour the woods by. Baked on the GPU a few rows a frame
 * (Update): as the game loads, and again whenever the year moves on a step
 * (SeasonSteps a year), the old map drawn meanwhile.
 */
export default class WoodsMap {
  readonly Texture: WebGLTexture;
  /** Whether the whole map has been baked once (till then, draw the woods another way). */
  Ready = false;
  private readonly program: WebGLProgram;
  private readonly framebuffer: WebGLFramebuffer;
  private readonly crownYears: WebGLTexture;
  private readonly faceLocation: WebGLUniformLocation | null;
  private readonly yearLocation: WebGLUniformLocation | null;
  private readonly vao: WebGLVertexArrayObject;
  /** The year step being baked (NaN: none yet), and how far: face, row. */
  private step = NaN;
  private baked = NaN;
  private face = 0;
  private row = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.faceLocation = gl.getUniformLocation(this.program, 'u_face');
    this.yearLocation = gl.getUniformLocation(this.program, 'u_year');
    this.Texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.Texture);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA8, FaceSize, FaceSize);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, name, value);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    this.crownYears = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.crownYears);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SeasonSteps, Flora.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, CrownYearTexels());
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]])
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.framebuffer = gl.createFramebuffer()!;
    this.vao = gl.createVertexArray()!;
  }

  /** Bakes the next few rows, for the year as it is (DayNight.Year: the north's season), if the map isn't of its step yet. */
  Update(year: number) {
    const step = (Math.floor((((year % 1) + 1) % 1) * SeasonSteps) + 0.5) / SeasonSteps;
    if (step === this.baked && Number.isNaN(this.step))
      return;
    if (step !== this.step) {
      // (A new step, or the first: from the start.)
      this.step = step;
      this.face = 0;
      this.row = 0;
    }
    const { gl } = this;
    // (As it was after: whatever's being drawn into, and how.)
    const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const depth = gl.isEnabled(gl.DEPTH_TEST), blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + this.face, this.Texture, 0);
    gl.viewport(0, 0, FaceSize, FaceSize);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, this.row, FaceSize, RowsAFrame);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.crownYears);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_crownYears'), 0);
    gl.uniform1i(this.faceLocation, this.face);
    gl.uniform1f(this.yearLocation, step);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    if (!scissor)
      gl.disable(gl.SCISSOR_TEST);
    if (depth)
      gl.enable(gl.DEPTH_TEST);
    if (blend)
      gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(viewport[0], viewport[1], viewport[2], viewport[3]);
    this.row += RowsAFrame;
    if (this.row >= FaceSize) {
      this.row = 0;
      if (++this.face === 6) {
        this.baked = step;
        this.step = NaN;
        this.Ready = true;
      }
    }
  }
}
