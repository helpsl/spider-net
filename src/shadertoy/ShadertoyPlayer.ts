import CreateFontAtlas from './FontAtlas';

/** Where a pass's input channel reads from. */
export type ChannelSource =
  /** Another pass's output, by its name ('Buffer A' to 'Buffer D'): last frame's for itself or later passes. */
  | { buffer: string; filter: 'nearest' | 'linear' }
  /** Shadertoy's keyboard texture: 256 × 3, key down / pressed this frame / toggled, by keyCode. */
  | { keyboard: true }
  /** A font atlas in the layout of Shadertoy's "Font 1": a distance field in alpha. */
  | { font: true };

export interface ShaderPass {
  /** 'Buffer A' to 'Buffer D', or 'Image' for the pass drawn to the screen. */
  name: string;
  code: string;
  /** Inputs by channel number, iChannel0 to iChannel3. */
  inputs: Partial<Record<0 | 1 | 2 | 3, ChannelSource>>;
}

export interface ShaderProject {
  /** Code shared by every pass (Shadertoy's Common tab). */
  common: string;
  /** In drawing order, the Image pass last. */
  passes: ShaderPass[];
}

export interface PlayerOptions {
  /** Most pixels to draw, width × height; the canvas is scaled down to fit. */
  maxPixels?: number;
  /** Narrowest the buffers may be, in pixels (a state row in a buffer needs its width). */
  minWidth?: number;
}

const header = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define HW_PERFORMANCE 1
uniform vec3 iResolution; uniform float iTime; uniform float iTimeDelta; uniform float iFrameRate;
uniform int iFrame; uniform vec4 iMouse; uniform vec4 iDate; uniform float iSampleRate;
uniform vec3 iChannelResolution[4]; uniform float iChannelTime[4];
uniform sampler2D iChannel0; uniform sampler2D iChannel1; uniform sampler2D iChannel2; uniform sampler2D iChannel3;
out vec4 shadertoyOutColor;
`;
const footer = `
void main() {
  shadertoyOutColor = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(shadertoyOutColor, gl_FragCoord.xy);
}
`;
const vertexShader = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const uniformNames = ['iResolution', 'iTime', 'iTimeDelta', 'iFrameRate', 'iFrame', 'iMouse', 'iDate',
  'iSampleRate', 'iChannelResolution', 'iChannel0', 'iChannel1', 'iChannel2', 'iChannel3'] as const;
type Uniforms = Record<typeof uniformNames[number], WebGLUniformLocation | null>;

interface Target { texture: WebGLTexture; framebuffer: WebGLFramebuffer; }
interface Buffer { read: Target; write: Target; format: number; }
interface CompiledPass { pass: ShaderPass; program: WebGLProgram; uniforms: Uniforms; }

/** A shader the player couldn't run here, with a reason to show people. */
export class UnsupportedError extends Error {}

/** WebGL's create* calls return null only once the context is lost. */
function created<T>(object: T | null): T {
  if (object === null)
    throw new UnsupportedError('The WebGL context was lost.');
  return object;
}

/**
 * Runs a multipass Shadertoy shader on a canvas: the same uniforms, buffers
 * (float, ping-ponged, kept across resizes), keyboard texture and mouse
 * conventions as Shadertoy, so the shader's code runs unchanged.
 */
export default class ShadertoyPlayer {
  /** Frames per second, measured every half second or so. */
  FrameRate = 0;
  private rateStart = 0;
  private rateFrames = 0;

  private readonly gl: WebGL2RenderingContext;
  private readonly passes: CompiledPass[];
  private readonly buffers = new Map<string, Buffer>();
  private readonly samplers: Record<'nearest' | 'linear', WebGLSampler>;
  private readonly keyboardTexture: WebGLTexture;
  private readonly keyboard = new Uint8Array(256 * 3);
  private readonly fontTexture: WebGLTexture | null;
  private readonly maxPixels: number;
  private readonly minWidth: number;
  private width = 0;
  private height = 0;
  private frame = 0;
  private time = 0;
  private lastNow: number | null = null;
  private running = false;
  private rafId = 0;
  /** Shadertoy's iMouse: xy while pressed; zw the click, z negated on release, w after its first frame. */
  private readonly mouse = [0, 0, 0, 0];
  private pointerId: number | null = null;
  private touchId: number | null = null;
  /** Whether a frame has drawn the current press; a release before then waits for one. */
  private pressDrawn = false;
  private releasePending = false;
  private readonly detach: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, project: ShaderProject, options: PlayerOptions = {}) {
    this.maxPixels = options.maxPixels ?? Infinity;
    this.minWidth = options.minWidth ?? 1;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl)
      throw new UnsupportedError('This browser does not support WebGL 2.');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float'))
      throw new UnsupportedError('This GPU cannot draw into the floating-point buffers the shader needs.');
    const floatLinear = !!gl.getExtension('OES_texture_float_linear');

    this.passes = project.passes.map((pass) => ({ pass, ...this.compile(project.common, pass) }));

    // A buffer sampled linearly anywhere needs a format that filters: full
    // floats only with OES_texture_float_linear, otherwise half floats.
    for (const { pass } of this.passes) {
      if (pass.name === 'Image')
        continue;
      const linear = this.passes.some(({ pass: p }) =>
        Object.values(p.inputs).some((i) => i && 'buffer' in i && i.buffer === pass.name && i.filter === 'linear'));
      const format = linear && !floatLinear ? gl.RGBA16F : gl.RGBA32F;
      this.buffers.set(pass.name, { read: this.createTarget(format, 1, 1), write: this.createTarget(format, 1, 1), format });
    }

    const sampler = (filter: number) => {
      const s = created(gl.createSampler());
      gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, filter);
      gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return s;
    };
    this.samplers = { nearest: sampler(gl.NEAREST), linear: sampler(gl.LINEAR) };

    this.keyboardTexture = created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, this.keyboardTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 3, 0, gl.RED, gl.UNSIGNED_BYTE, this.keyboard);

    const usesFont = project.passes.some((p) => Object.values(p.inputs).some((i) => i && 'font' in i));
    this.fontTexture = usesFont ? this.createFontTexture() : null;

    // One triangle covering the screen.
    const quad = created(gl.createBuffer());
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.listen();
  }

  get IsRunning() { return this.running; }

  Play() {
    if (this.running)
      return;
    this.running = true;
    this.lastNow = null;
    this.rateStart = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  Pause() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  /** Stops and lets go of the page's events (the GL context goes with the canvas). */
  Dispose() {
    this.Pause();
    for (const off of this.detach)
      off();
  }

  private readonly tick = (now: number) => {
    if (!this.running)
      return;
    // Real time between frames, capped so a stall (a background tab) doesn't jump the simulation.
    const dt = this.lastNow === null ? 1 / 60 : Math.min((now - this.lastNow) / 1000, 0.1);
    this.lastNow = now;
    // Frames over the last half second or more.
    this.rateFrames++;
    if (now - this.rateStart >= 500) {
      if (this.rateStart)
        this.FrameRate = this.rateFrames * 1000 / (now - this.rateStart);
      this.rateStart = now;
      this.rateFrames = 0;
    }
    this.resize();
    this.draw(dt);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private draw(dt: number) {
    const gl = this.gl, W = this.width, H = this.height;
    gl.bindTexture(gl.TEXTURE_2D, this.keyboardTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RED, gl.UNSIGNED_BYTE, this.keyboard);
    const date = new Date();
    const seconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000;

    for (const { pass, program, uniforms: u } of this.passes) {
      const buffer = this.buffers.get(pass.name);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer ? buffer.write.framebuffer : null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(program);
      gl.uniform3f(u.iResolution, W, H, 1);
      gl.uniform1f(u.iTime, this.time);
      gl.uniform1f(u.iTimeDelta, dt);
      gl.uniform1f(u.iFrameRate, this.FrameRate || 60);
      gl.uniform1i(u.iFrame, this.frame);
      gl.uniform4f(u.iMouse, this.mouse[0], this.mouse[1], this.mouse[2], this.mouse[3]);
      gl.uniform4f(u.iDate, date.getFullYear(), date.getMonth(), date.getDate(), seconds);
      gl.uniform1f(u.iSampleRate, 44100);
      const resolutions: number[] = [];
      for (const channel of [0, 1, 2, 3] as const) {
        const input = pass.inputs[channel];
        let texture: WebGLTexture | null = null, filter: 'nearest' | 'linear' = 'linear', w = 0, h = 0;
        if (input && 'buffer' in input) {
          texture = this.buffers.get(input.buffer)?.read.texture ?? null;
          filter = input.filter; w = W; h = H;
        } else if (input && 'keyboard' in input) {
          texture = this.keyboardTexture; filter = 'nearest'; w = 256; h = 3;
        } else if (input && 'font' in input) {
          texture = this.fontTexture; w = h = 1024;
        }
        gl.activeTexture(gl.TEXTURE0 + channel);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.bindSampler(channel, this.samplers[filter]);
        gl.uniform1i(u[`iChannel${channel}`], channel);
        resolutions.push(w, h, 1);
      }
      gl.uniform3fv(u.iChannelResolution, resolutions);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (buffer)
        [buffer.read, buffer.write] = [buffer.write, buffer.read];
    }

    this.frame++;
    this.time += dt;
    // Shadertoy's conventions: a click's w is positive for its first frame
    // only; "pressed this frame" lasts one frame.
    if (this.mouse[3] > 0)
      this.mouse[3] = -this.mouse[3];
    if (this.mouse[2] > 0)
      this.pressDrawn = true;
    if (this.releasePending && this.pressDrawn)
      this.endPress();
    this.keyboard.fill(0, 256, 512);
  }

  /** Matches the drawing size to the canvas's, within maxPixels; keeps the buffers' contents. */
  private resize() {
    const gl = this.gl;
    const dpr = window.devicePixelRatio || 1;
    let w = this.canvas.clientWidth * dpr, h = this.canvas.clientHeight * dpr;
    if (w <= 0 || h <= 0)
      return;
    const fit = Math.min(1, Math.sqrt(this.maxPixels / (w * h)));
    w = Math.max(this.minWidth, Math.round(w * fit));
    h = Math.max(1, Math.round(h * fit));
    if (w === this.width && h === this.height)
      return;
    for (const buffer of this.buffers.values()) {
      const read = this.createTarget(buffer.format, w, h);
      // Carry over what fits: state a buffer keeps in its texels survives.
      if (this.width && this.height) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer.read.framebuffer);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, read.framebuffer);
        const cw = Math.min(w, this.width), ch = Math.min(h, this.height);
        gl.blitFramebuffer(0, 0, cw, ch, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }
      this.deleteTarget(buffer.read);
      this.deleteTarget(buffer.write);
      buffer.read = read;
      buffer.write = this.createTarget(buffer.format, w, h);
    }
    this.canvas.width = this.width = w;
    this.canvas.height = this.height = h;
  }

  private compile(common: string, pass: ShaderPass) {
    const gl = this.gl;
    const shader = (type: number, source: string) => {
      const s = gl.createShader(type);
      if (!s)
        throw new UnsupportedError('WebGL could not create a shader.');
      gl.shaderSource(s, source);
      gl.compileShader(s);
      return s;
    };
    const program = created(gl.createProgram());
    const vs = shader(gl.VERTEX_SHADER, vertexShader);
    const fs = shader(gl.FRAGMENT_SHADER, header + common + '\n' + pass.code + footer);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'position');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(program) || 'link failed';
      console.error(`${pass.name}:`, log);
      throw new UnsupportedError(`The shader's ${pass.name} pass did not compile on this device.`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const uniforms = Object.fromEntries(uniformNames.map((n) => [n, gl.getUniformLocation(program, n)])) as Uniforms;
    return { program, uniforms };
  }

  private createTarget(format: number, w: number, h: number): Target {
    const gl = this.gl;
    const texture = created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    const framebuffer = created(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture, framebuffer };
  }

  private deleteTarget(target: Target) {
    this.gl.deleteTexture(target.texture);
    this.gl.deleteFramebuffer(target.framebuffer);
  }

  private createFontTexture() {
    const gl = this.gl;
    const texture = created(gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, texture);
    // Shadertoy flips images vertically: the atlas's top row is at t = 1.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, CreateFontAtlas());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    return texture;
  }

  // Shadertoy's iMouse: a press sets xy and zw to the point; while held, xy
  // follows it; on release z and w go negative.
  private press(x: number, y: number) {
    this.mouse.splice(0, 4, x, y, x, y);
    this.pressDrawn = false;
    this.releasePending = false;
  }

  private move(x: number, y: number) {
    if (this.mouse[2] <= 0)
      return;
    this.mouse[0] = x;
    this.mouse[1] = y;
  }

  /** Ends the press, after at least one frame has seen it, so a quick tap between frames still registers. */
  private release() {
    if (this.pressDrawn)
      this.endPress();
    else
      this.releasePending = true;
  }

  private endPress() {
    this.releasePending = false;
    this.mouse[2] = -Math.abs(this.mouse[2]);
    this.mouse[3] = -Math.abs(this.mouse[3]);
  }

  /** Mouse, touch and keyboard input, in Shadertoy's forms. */
  private listen() {
    const canvas = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(target: HTMLElement | Window, type: K, handler: (e: HTMLElementEventMap[K]) => void) => {
      target.addEventListener(type, handler as EventListener);
      this.detach.push(() => target.removeEventListener(type, handler as EventListener));
    };
    // Canvas pixels, from the bottom left.
    const position = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return [
        (clientX - rect.left) / rect.width * this.width,
        (1 - (clientY - rect.top) / rect.height) * this.height,
      ] as const;
    };

    // The mouse, and pens: pointer events.
    on(canvas, 'pointerdown', (e) => {
      // Touches come through the touch events below.
      if (e.pointerType === 'touch' || this.pointerId !== null)
        return;
      this.pointerId = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      canvas.focus();
      this.press(...position(e.clientX, e.clientY));
      e.preventDefault();
    });
    on(canvas, 'pointermove', (e) => {
      if (e.pointerId === this.pointerId)
        this.move(...position(e.clientX, e.clientY));
    });
    const pointerUp = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId)
        return;
      this.pointerId = null;
      this.release();
    };
    on(canvas, 'pointerup', pointerUp);
    on(canvas, 'pointercancel', pointerUp);

    // Touchscreens: the first finger down acts as the mouse, pressed while it
    // touches. Handling the touch events themselves (not passive) keeps the
    // browser from scrolling, zooming or sending its own mouse events.
    const finger = (list: TouchList) => Array.from(list).find((t) => t.identifier === this.touchId);
    const onTouch = (type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', handler: (e: TouchEvent) => void) => {
      const listener = (e: Event) => handler(e as TouchEvent);
      canvas.addEventListener(type, listener, { passive: false });
      this.detach.push(() => canvas.removeEventListener(type, listener));
    };
    onTouch('touchstart', (e) => {
      e.preventDefault();
      if (this.touchId !== null)
        return;
      const touch = e.changedTouches[0];
      this.touchId = touch.identifier;
      canvas.focus();
      this.press(...position(touch.clientX, touch.clientY));
    });
    onTouch('touchmove', (e) => {
      e.preventDefault();
      const touch = finger(e.changedTouches);
      if (touch)
        this.move(...position(touch.clientX, touch.clientY));
    });
    const touchEnd = (e: TouchEvent) => {
      const touch = finger(e.changedTouches);
      if (!touch)
        return;
      e.preventDefault();
      this.touchId = null;
      this.move(...position(touch.clientX, touch.clientY));
      this.release();
    };
    onTouch('touchend', touchEnd);
    onTouch('touchcancel', touchEnd);
    // A long press would otherwise open the browser's menu over the canvas.
    on(canvas, 'contextmenu', (e) => e.preventDefault());

    // Keys reach the shader only while the canvas has focus, so the page's own keys keep working.
    on(canvas, 'keydown', (e) => {
      const code = e.keyCode;
      if (code >= 256 || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab')
        return;
      if (!this.keyboard[code]) {
        this.keyboard[256 + code] = 255;
        this.keyboard[512 + code] ^= 255;
      }
      this.keyboard[code] = 255;
      e.preventDefault();
    });
    on(canvas, 'keyup', (e) => {
      if (e.keyCode < 256)
        this.keyboard[e.keyCode] = 0;
    });
    // Keys held when focus leaves would otherwise stay down.
    on(canvas, 'blur', () => this.keyboard.fill(0, 0, 256));
  }
}
