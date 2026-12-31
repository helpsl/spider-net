import type { BakedPart, Image } from '@helpsl/patina';
import { mat4 } from 'gl-matrix';
import type { Part } from './Parts';

/** What the view shows: the part lit, or one of its textures. */
export const Shown = ['Lit', 'Colour', 'Roughness', 'Metalness', 'Normals', 'Value', 'Film thickness'] as const;

/** What goes with a baked part beside its textures: Patina's catalogue has the light's, the library itself the rest. */
export interface Finish {
  /** Index of refraction. */
  ior?: number;
  /** How far light spreads inside, metres, for red, green and blue. */
  scatter?: [number, number, number];
  film?: { index: number, least: number, most: number } | null;
}

/**
 * What each of some wavelengths (nm) adds to linear red, green and blue: the eye's response as a few bell curves (Wyman, Sloan
 * and Shirley 2013), into sRGB's primaries, all together white.
 */
const Wavelengths = Array.from({ length: 24 }, (_, i) => 400 + 12.5 * (i + 0.5));
const WavelengthColours = (() => {
  const bell = (x: number, mean: number, below: number, above: number) => Math.exp(-0.5 * ((x - mean) * (x < mean ? below : above)) ** 2);
  const colours = Wavelengths.map((w) => {
    const x = 0.362 * bell(w, 442, 0.0624, 0.0374) + 1.056 * bell(w, 599.8, 0.0264, 0.0323) - 0.065 * bell(w, 501.1, 0.049, 0.0382);
    const y = 0.821 * bell(w, 568.8, 0.0213, 0.0247) + 0.286 * bell(w, 530.9, 0.0613, 0.0322);
    const z = 1.217 * bell(w, 437, 0.0845, 0.0278) + 0.681 * bell(w, 459, 0.0385, 0.0725);
    return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z];
  });
  const sums = [0, 1, 2].map((k) => colours.reduce((sum, c) => sum + c[k], 0));
  return new Float32Array(colours.flatMap((c) => c.map((v, k) => v / sums[k])));
})();

const VertexShader = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
uniform mat4 viewProjection;
out vec3 vPosition;
out vec3 vNormal;
out vec2 vUv;
void main() {
  vPosition = position;
  vNormal = normal;
  vUv = uv;
  gl_Position = viewProjection * vec4(position, 1.0);
}`;

// GGX for a sun, and a studio around it worked out for each roughness: a pale floor and walls, for metals to have something
// to show, a screen behind the camera and two soft boxes.
const FragmentShader = `#version 300 es
precision highp float;
in vec3 vPosition;
in vec3 vNormal;
in vec2 vUv;
uniform sampler2D albedoMap, pbrMap, normalMap, maskMap, filmMap;
uniform bool hasNormal, hasFilm, ruler;
uniform float ior;
uniform vec3 scatter;     // metres
uniform vec3 film;        // its index of refraction, and its least and most thickness (nm)
uniform float wavelengths[24];
uniform vec3 wavelengthColours[24];
uniform int shown;
uniform vec3 eye;
out vec4 colour;

const float Pi = 3.14159265;

vec3 Encode(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

vec3 Studio(vec3 d, float roughness) {
  float soft = 0.04 + 0.9 * roughness;
  vec3 c = mix(vec3(0.24, 0.235, 0.225), vec3(0.85, 0.88, 0.92), smoothstep(-soft, soft, d.y));
  c = mix(c, vec3(0.36, 0.38, 0.41), smoothstep(0.25 - soft, 0.8 + soft, d.y));
  c += 0.55 * smoothstep(0.55 - soft, 0.8 + soft, 0.8 * d.z + 0.35) * smoothstep(-0.5 - soft, 0.1 + soft, d.y);
  float spread = 1.0 / (1.0 + 9.0 * roughness * roughness);
  vec3 key = normalize(vec3(-0.5, 0.75, 0.6)), fill = normalize(vec3(0.9, 0.35, 0.1));
  c += vec3(4.0, 3.8, 3.5) * spread * smoothstep(0.93 - 0.75 * soft, 0.95 + 0.05 * soft, dot(d, key));
  c += vec3(1.1, 1.3, 1.6) * spread * smoothstep(0.90 - 0.75 * soft, 0.94 + 0.06 * soft, dot(d, fill));
  return c;
}

// What a clear film over a base (its reflectance head on: base) sends back at an angle, wavelength by wavelength: every
// reflection in it added up, both ways light can be polarised.
vec3 Film(float cosine, vec3 base, float index, float thickness) {
  float sine = (1.0 - cosine * cosine) / (index * index), within = sqrt(max(1.0 - sine, 0.0));
  vec3 root = sqrt(clamp(base, 0.0, 0.985)), under = (1.0 + root) / (1.0 - root);
  vec3 past = sqrt(max(1.0 - (1.0 - cosine * cosine) / (under * under), 0.0));
  vec2 top = vec2((cosine - index * within) / (cosine + index * within), (index * cosine - within) / (index * cosine + within));
  vec3 s = (index * within - under * past) / (index * within + under * past), p = (under * within - index * past) / (under * within + index * past);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 24; ++i) {
    float turn = cos(4.0 * Pi * index * thickness * within / wavelengths[i]);
    vec3 rs = (top.x * top.x + s * s + 2.0 * top.x * s * turn) / (1.0 + top.x * top.x * s * s + 2.0 * top.x * s * turn);
    vec3 rp = (top.y * top.y + p * p + 2.0 * top.y * p * turn) / (1.0 + top.y * top.y * p * p + 2.0 * top.y * p * turn);
    sum += wavelengthColours[i] * 0.5 * (rs + rp);
  }
  return clamp(sum, 0.0, 1.0);
}

void main() {
  if (ruler) {   // millimetres: a line at each, a longer one at 5 and 10, on boxwood
    float mm = (vUv.x) * 1000.0, across = vUv.y * 1000.0, tenth = mod(mm + 0.5, 10.0), fifth = mod(mm + 0.5, 5.0), one = mod(mm + 0.5, 1.0);
    float wide = fwidth(mm), reach = tenth < 1.0 ? 7.0 : fifth < 1.0 ? 5.0 : 3.5;
    float line = (1.0 - smoothstep(0.1, 0.1 + wide, abs(one - 0.5))) * step(across, reach) * clamp(0.5 / wide, 0.0, 1.0);
    float block = step(9.0, across) * step(across, 11.0) * step(10.0, mod(mm, 20.0));
    colour = vec4(Encode(mix(vec3(0.5, 0.37, 0.19), vec3(0.03), max(line, block)) * (0.35 + 0.5 * max(vNormal.y, 0.0))), 1.0);
    return;
  }
  vec4 albedo = texture(albedoMap, vUv);
  vec2 pbr = texture(pbrMap, vUv).gb;
  vec2 filmed = hasFilm ? texture(filmMap, vUv).rg : vec2(0.0);
  vec3 n = normalize(vNormal);
  vec3 texel = vec3(0.0, 0.0, 1.0);
  if (hasNormal) {
    // Along the texture's u and v over the surface, from how they change over the screen.
    texel = texture(normalMap, vUv).xyz * 2.0 - 1.0;
    vec3 dx = dFdx(vPosition), dy = dFdy(vPosition);
    vec2 ux = dFdx(vUv), uy = dFdy(vUv);
    vec3 a = cross(dy, n), b = cross(n, dx);
    vec3 t = a * ux.x + b * uy.x, s = a * ux.y + b * uy.y;
    float most = max(dot(t, t), dot(s, s));
    if (most > 0.0)
      n = normalize(mat3(t / sqrt(most), s / sqrt(most), n) * texel);
  }
  if (shown == 1) { colour = vec4(Encode(albedo.rgb), 1.0); return; }
  if (shown == 2) { colour = vec4(vec3(pbr.x), 1.0); return; }
  if (shown == 3) { colour = vec4(vec3(pbr.y), 1.0); return; }
  if (shown == 4) { colour = vec4(texel * 0.5 + 0.5, 1.0); return; }
  if (shown == 6) { colour = vec4(vec3(filmed.g) * filmed.r, 1.0); return; }
  if (shown == 5) { colour = vec4(vec3(texture(maskMap, vUv).r), 1.0); return; }

  vec3 v = normalize(eye - vPosition), l = normalize(vec3(-0.5, 0.75, 0.6)), h = normalize(v + l);
  float roughness = clamp(pbr.x, 0.045, 1.0), alpha = roughness * roughness, a2 = alpha * alpha;
  float nv = max(dot(n, v), 1e-3), nl = max(dot(n, l), 0.0), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
  float bare = (ior - 1.0) / (ior + 1.0);
  vec3 f0 = mix(vec3(bare * bare), albedo.rgb, pbr.y), diffuse = albedo.rgb * (1.0 - pbr.y);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float visible = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  vec3 f = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0), seen = f0;
  if (filmed.r > 0.0) {
    float thickness = mix(film.y, film.z, filmed.g);
    f = mix(f, Film(max(vh, 0.02), f0, film.x, thickness), filmed.r);
    // (head on, as the studio's share below adds the edge's brightness itself)
    seen = mix(f0, Film(max(nv, 0.05), f0, film.x, thickness), filmed.r);
  }
  // Light that spreads inside softens where the shade begins, most in the colour that goes furthest.
  vec3 wrap = scatter / (scatter + 0.02), round = max((dot(n, l) + wrap) / ((1.0 + wrap) * (1.0 + wrap)), 0.0);
  vec3 lit = 2.6 * ((1.0 - f) * diffuse / Pi) * round + 2.6 * nl * (f * min(a2 / (Pi * d * d), 60.0) * visible);
  // The studio's share, with Karis's fit of the environment's BRDF.
  vec4 r = roughness * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  lit += diffuse * Studio(n, 1.0) + (seen * ab.x + ab.y) * Studio(reflect(-v, n), roughness);
  lit *= 0.44;
  lit = clamp(lit * (2.51 * lit + 0.03) / (lit * (2.43 * lit + 0.59) + 0.14), 0.0, 1.0);
  colour = vec4(Encode(lit), 1.0);
}`;

/** Triangles with textures of their own. */
interface Surface {
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  textures: (WebGLTexture | null)[];
  count: number;
}

export class PartView {
  shown = 0;
  ruler = true;
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private surfaces: Surface[] = [];
  private finish: Finish = {};
  private scale: { vao: WebGLVertexArrayObject, count: number };
  private foot: [number, number] = [0, 0.09];
  private yaw = 0.6;
  private pitch = 0.55;
  private distance = 0.42;
  /** The part's own distance: how near and far to go is by it. */
  private own = 0.42;
  private target: [number, number, number] = [0, 0.04, 0];
  private wanted = false;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl)
      throw new Error('This page needs WebGL 2.');
    this.canvas = canvas;
    this.gl = gl;
    this.program = this.link();
    this.scale = this.makeRuler();
    this.listen();
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  private link() {
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, VertexShader], [gl.FRAGMENT_SHADER, FragmentShader]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (CHECK_SHADERS && !gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader) ?? '');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (CHECK_SHADERS && !gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? '');
    return program;
  }

  /** A ruler 100 mm long, lying along x: position, normal, metres along and across it. */
  private makeRuler() {
    const { gl } = this, vertices: number[] = [], indices: number[] = [];
    const [w, h, d] = [0.1, 0.002, 0.014];
    const quad = (corners: number[][], n: number[]) => {
      const base = vertices.length / 8;
      for (const [x, y, z] of corners)
        vertices.push(x - w / 2, y, z, ...n, n[1] ? x : 0.0005, n[1] ? d - z : 0.008);
      indices.push(...[0, 1, 2, 0, 2, 3].map((i) => base + i));
    };
    quad([[0, h, d], [w, h, d], [w, h, 0], [0, h, 0]], [0, 1, 0]);
    quad([[0, 0, d], [w, 0, d], [w, h, d], [0, h, d]], [0, 0, 1]);
    quad([[w, 0, 0], [0, 0, 0], [0, h, 0], [w, h, 0]], [0, 0, -1]);
    quad([[w, 0, d], [w, 0, 0], [w, h, 0], [w, h, d]], [1, 0, 0]);
    quad([[0, 0, 0], [0, 0, d], [0, h, d], [0, h, 0]], [-1, 0, 0]);
    const vao = gl.createVertexArray()!;
    this.fill(vao, new Float32Array(vertices), new Uint32Array(indices));
    return { vao, count: indices.length };
  }

  private fill(vao: WebGLVertexArrayObject, vertices: Float32Array, indices: Uint32Array) {
    const { gl } = this, buffers = [gl.createBuffer()!, gl.createBuffer()!];
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, offset);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return buffers;
  }

  /** Starts over at the part's own distance. */
  frame(part: Part) {
    this.distance = this.own = part.distance;
    this.draw();
  }

  show(part: Part, baked: BakedPart, finish: Finish = {}) {
    const { positions, normals } = part.mesh;
    const count = positions.length / 3, all = count + baked.copiedFrom.length;
    const vertices = new Float32Array(8 * all);
    for (let i = 0; i < all; ++i) {
      const from = i < count ? i : baked.copiedFrom[i - count];
      vertices.set([...positions.slice(3 * from, 3 * from + 3), ...normals.slice(3 * from, 3 * from + 3), baked.uvs[2 * i], baked.uvs[2 * i + 1]], 8 * i);
    }
    this.replace(part, [this.surface(vertices, baked.indices, baked.images)], finish);
  }

  /** A part whose faces each have a tile of their own, that repeats over it: its uvs count tiles. */
  showTiles(part: Part, tiles: Pick<BakedPart, 'images'>[], finish: Finish = {}) {
    const { positions, normals, uvs, indices, faces } = part.mesh;
    const vertices = new Float32Array(Array.from({ length: positions.length / 3 }, (_, i) =>
      [...positions.slice(3 * i, 3 * i + 3), ...normals.slice(3 * i, 3 * i + 3), ...uvs.slice(2 * i, 2 * i + 2)]).flat());
    this.replace(part, tiles.map(({ images }, i) => this.surface(vertices, Uint32Array.from(indices.slice(faces[2 * i], faces[2 * i] + faces[2 * i + 1])), images, true)), finish);
  }

  private replace(part: Part, surfaces: Surface[], finish: Finish) {
    const { gl } = this, { positions } = part.mesh;
    for (const { vao, buffers, textures } of this.surfaces) {
      buffers.forEach((b) => gl.deleteBuffer(b));
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteVertexArray(vao);
    }
    this.surfaces = surfaces;
    let front = -Infinity;
    for (let i = 2; i < positions.length; i += 3)
      front = Math.max(front, positions[i]);
    this.foot = [0, front + 0.012];
    this.finish = finish;
    this.draw();
  }

  private surface(vertices: Float32Array, indices: Uint32Array, { albedo, pbr, normal, masks, film }: BakedPart['images'], repeats = false): Surface {
    const { gl } = this, vao = gl.createVertexArray()!;
    const texture = (image: Image | undefined, format?: number) => image ? this.texture(image, repeats, format) : null;
    return {
      vao, buffers: this.fill(vao, vertices, indices), count: indices.length,
      textures: [texture(albedo, gl.SRGB8_ALPHA8), texture(pbr), texture(normal), texture(masks), texture(film)],
    };
  }

  private texture(image: Image, repeats: boolean, format: number = this.gl.RGBA8) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.rgba);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const beyond = repeats ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, beyond);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, beyond);
    const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
    if (anisotropic)
      gl.texParameteri(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return texture;
  }

  /** Draws at the next frame: only when something has changed. */
  draw() {
    if (this.wanted)
      return;
    this.wanted = true;
    requestAnimationFrame(() => {
      this.wanted = false;
      this.render();
    });
  }

  private render() {
    const { gl, canvas, program } = this;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * scale)), height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height)
      Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.09, 0.095, 0.105, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.surfaces.length)
      return;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const [x, y, z] = this.target, flat = Math.cos(this.pitch) * this.distance;
    const eye: [number, number, number] = [x + flat * Math.sin(this.yaw), y + Math.sin(this.pitch) * this.distance, z + flat * Math.cos(this.yaw)];
    // (a tall view is as wide as a square one)
    const aspect = width / height, tall = 2 * Math.atan(Math.tan(0.35) / Math.min(1, aspect));
    const matrix = mat4.create();
    mat4.multiply(matrix, mat4.perspective(mat4.create(), tall, aspect, 0.02 * this.own, 24 * this.own), mat4.lookAt(mat4.create(), eye, this.target, [0, 1, 0]));
    gl.useProgram(program);
    const at = (name: string) => gl.getUniformLocation(program, name);
    gl.uniformMatrix4fv(at('viewProjection'), false, matrix);
    gl.uniform3fv(at('eye'), eye);
    gl.uniform1i(at('shown'), this.shown);
    const { ior = 1.5, scatter = [0, 0, 0], film } = this.finish;
    gl.uniform1f(at('ior'), ior);
    gl.uniform3fv(at('scatter'), scatter);
    gl.uniform3f(at('film'), film?.index ?? 1, film?.least ?? 0, film?.most ?? 0);
    gl.uniform1fv(at('wavelengths'), Wavelengths);
    gl.uniform3fv(at('wavelengthColours'), WavelengthColours);
    gl.uniform1i(at('ruler'), 0);
    for (const { vao, textures, count } of this.surfaces) {
      gl.uniform1i(at('hasNormal'), textures[2] ? 1 : 0);
      gl.uniform1i(at('hasFilm'), textures[4] && film ? 1 : 0);
      ['albedoMap', 'pbrMap', 'normalMap', 'maskMap', 'filmMap'].forEach((name, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, textures[i] ?? textures[0]);
        gl.uniform1i(at(name), i);
      });
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
    }
    if (this.ruler && this.shown === 0) {
      gl.uniform1i(at('ruler'), 1);
      gl.uniformMatrix4fv(at('viewProjection'), false, mat4.translate(mat4.create(), matrix, [this.foot[0], 0, this.foot[1]]));
      gl.bindVertexArray(this.scale.vao);
      gl.drawElements(gl.TRIANGLES, this.scale.count, gl.UNSIGNED_INT, 0);
    }
  }

  /** Drag to turn, scroll or pinch to zoom, the arrow keys and + - too. */
  private listen() {
    const { canvas } = this;
    const pointers = new Map<number, [number, number]>();
    const turn = (dx: number, dy: number) => {
      this.yaw -= dx * 0.008;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.008));
      this.draw();
    };
    const zoom = (factor: number) => {
      this.distance = Math.max(0.2 * this.own, Math.min(4 * this.own, this.distance * factor));
      this.draw();
    };
    const apart = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    canvas.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = pointers.get(e.pointerId);
      if (!last)
        return;
      const before = pointers.size === 2 ? apart() : 0;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 1)
        turn(e.clientX - last[0], e.clientY - last[1]);
      else if (before && apart())
        zoom(before / apart());
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(end, (e) => { pointers.delete(e.pointerId); });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.033 : 0.001)))));
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const step: Partial<Record<string, () => void>> = {
        ArrowLeft: () => turn(-12, 0), ArrowRight: () => turn(12, 0), ArrowUp: () => turn(0, -12), ArrowDown: () => turn(0, 12),
        '+': () => zoom(0.9), '=': () => zoom(0.9), '-': () => zoom(1.1),
      };
      if (step[e.key]) {
        e.preventDefault();
        step[e.key]!();
      }
    });
  }
}
