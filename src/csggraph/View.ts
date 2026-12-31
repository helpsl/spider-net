import type { CsgGraph } from '@helpsl/csggraph';
import { mat4 } from 'gl-matrix';

type Mesh = NonNullable<ReturnType<CsgGraph['evaluate']>['mesh']>;

const VertexShader = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 colour;
uniform mat4 viewProjection;
uniform float nearer;
out vec3 vPosition, vNormal, vColour;
void main() {
  vPosition = position;
  vNormal = normal;
  vColour = colour;
  gl_Position = viewProjection * vec4(position, 1.0);
  gl_Position.z -= nearer * gl_Position.w;
}`;
const FragmentShader = `#version 300 es
precision highp float;
in vec3 vPosition, vNormal, vColour;
uniform vec3 eye;
uniform bool line;
out vec4 colour;
void main() {
  if (line) { colour = vec4(0.05, 0.055, 0.065, 1.0); return; }
  vec3 v = normalize(eye - vPosition), n = normalize(vNormal);
  float key = max(dot(n, normalize(vec3(-0.4, -0.6, 0.8))), 0.0), sky = 0.5 + 0.5 * n.z, head = max(dot(n, v), 0.0);
  colour = vec4(pow(vColour * (0.22 + 0.28 * sky + 0.45 * key + 0.2 * head), vec3(1.0 / 2.2)), 1.0);
}`;

/** A tag's own colour, the same in any part; plain metal without one. */
export function ColourOf(tags: string[]): [number, number, number] {
  if (!tags.length)
    return [0.42, 0.45, 0.5];
  let hash = 2166136261;
  for (const c of tags.join(' '))
    hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  const hue = (hash % 360) / 60;
  return [5, 3, 1].map((n) => {
    const k = (n + hue) % 6;
    return 0.62 - 0.34 * Math.max(0, Math.min(k, 4 - k, 1));
  }) as [number, number, number];
}

/** A part, its up being z, in millimetres: drag to turn, scroll or pinch to zoom, the arrow keys and + - too. */
export class View {
  /** Colours each face by its tags. */
  byTag = true;
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private faces: WebGLVertexArrayObject;
  private lines: WebGLVertexArrayObject;
  private buffers: Record<'positions' | 'normals' | 'colours' | 'indices' | 'edges', WebGLBuffer>;
  private counts = { indices: 0, edges: 0 };
  private mesh: Mesh | null = null;
  private yaw = -0.6;
  private pitch = 0.5;
  private distance = 100;
  private radius = 30;
  private target: [number, number, number] = [0, 0, 0];
  private wanted = false;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl)
      throw new Error('This page needs WebGL 2.');
    this.canvas = canvas;
    this.gl = gl;
    const program = this.program = gl.createProgram()!;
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
    const buffer = () => gl.createBuffer()!;
    this.buffers = { positions: buffer(), normals: buffer(), colours: buffer(), indices: buffer(), edges: buffer() };
    const layout = (names: ('positions' | 'normals' | 'colours')[], indices: WebGLBuffer) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      names.forEach((name, i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[name]);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bindVertexArray(null);
      return vao;
    };
    this.faces = layout(['positions', 'normals', 'colours'], this.buffers.indices);
    this.lines = layout(['positions'], this.buffers.edges);
    this.listen();
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  /** `frame`: from its own distance again. */
  show(mesh: Mesh | null, frame = false) {
    const { gl, buffers } = this;
    this.mesh = mesh;
    this.counts = { indices: 0, edges: 0 };
    if (mesh) {
      const edges = Uint32Array.from(mesh.edges.flatMap(({ indices }) => Array.from(indices).slice(1).flatMap((to, i) => [indices[i], to])));
      gl.bindVertexArray(null);
      const fill = (target: number, buffer: WebGLBuffer, data: ArrayLike<number>, whole: boolean) => {
        gl.bindBuffer(target, buffer);
        gl.bufferData(target, whole ? Uint32Array.from(data) : Float32Array.from(data), gl.STATIC_DRAW);
      };
      fill(gl.ARRAY_BUFFER, buffers.positions, mesh.positions, false);
      fill(gl.ARRAY_BUFFER, buffers.normals, mesh.normals, false);
      fill(gl.ELEMENT_ARRAY_BUFFER, buffers.indices, mesh.indices, true);
      fill(gl.ELEMENT_ARRAY_BUFFER, buffers.edges, edges, true);
      this.counts = { indices: mesh.indices.length, edges: edges.length };
      this.colour();
      if (frame)
        this.frame();
    }
    this.draw();
  }

  /** After `byTag` has changed. */
  colour() {
    const { gl, mesh } = this;
    if (!mesh)
      return;
    const colours = new Float32Array(mesh.positions.length);
    mesh.faceTags.forEach((tags, face) => {
      const colour = ColourOf(this.byTag ? tags : []), start = mesh.faces[2 * face];
      for (let i = start; i < start + mesh.faces[2 * face + 1]; ++i)
        colours.set(colour, 3 * mesh.indices[i]);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.colours);
    gl.bufferData(gl.ARRAY_BUFFER, colours, gl.STATIC_DRAW);
    this.draw();
  }

  frame() {
    if (!this.mesh)
      return;
    const { min, max } = this.mesh;
    this.target = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as [number, number, number];
    this.radius = Math.max(1e-3, Math.hypot(...[0, 1, 2].map((k) => max[k] - min[k])) / 2);
    this.distance = 3.2 * this.radius;
    this.draw();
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
    const { gl, canvas, program, counts } = this;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * scale)), height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height)
      Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.09, 0.095, 0.105, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!counts.indices)
      return;
    gl.enable(gl.DEPTH_TEST);
    const [x, y, z] = this.target, flat = Math.cos(this.pitch) * this.distance;
    const eye: [number, number, number] = [x + flat * Math.sin(this.yaw), y - flat * Math.cos(this.yaw), z + Math.sin(this.pitch) * this.distance];
    const aspect = width / height, tall = 2 * Math.atan(Math.tan(0.35) / Math.min(1, aspect));   // (a tall view is as wide as a square one)
    const near = Math.max(0.01 * this.radius, this.distance - 1.5 * this.radius), matrix = mat4.create();
    mat4.multiply(matrix, mat4.perspective(mat4.create(), tall, aspect, near, this.distance + 1.5 * this.radius), mat4.lookAt(mat4.create(), eye, this.target, [0, 0, 1]));
    gl.useProgram(program);
    const at = (name: string) => gl.getUniformLocation(program, name);
    gl.uniformMatrix4fv(at('viewProjection'), false, matrix);
    gl.uniform3fv(at('eye'), eye);
    gl.uniform1i(at('line'), 0);
    gl.uniform1f(at('nearer'), 0);
    gl.bindVertexArray(this.faces);
    gl.drawElements(gl.TRIANGLES, counts.indices, gl.UNSIGNED_INT, 0);
    gl.uniform1i(at('line'), 1);
    gl.uniform1f(at('nearer'), 0.0008);
    gl.bindVertexArray(this.lines);
    gl.drawElements(gl.LINES, counts.edges, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  }

  private listen() {
    const { canvas } = this, pointers = new Map<number, [number, number]>();
    const turn = (dx: number, dy: number) => {
      this.yaw -= dx * 0.008;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * 0.008));
      this.draw();
    };
    const zoom = (factor: number) => {
      this.distance = Math.max(0.3 * this.radius, Math.min(15 * this.radius, this.distance * factor));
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
