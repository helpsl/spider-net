import Color from "../types/Color";
import type GameTime from "../types/GameTime";
import ContentManager from "./ContentManager";
import InputState from "./InputState";

/** Most game time one update (or catch-up) may cover, e.g. after a background tab. */
const MaxCatchUpMs = 250;
/**
 * With a variable step, how long Update may go without a frame before the
 * update clock runs one itself (frames stop in background tabs).
 */
const IdleUpdateMs = 100;

/**
 * Base class for a game: owns the WebGL context, the back buffer, the
 * content manager, input, and the update/draw loop.
 *
 * Screen coordinates (sprites, text, mouse and touch) are in a fixed
 * virtual size, BackBufferWidth × BackBufferHeight, whatever the canvas's
 * size on the page. The drawing buffer itself is the canvas's native size
 * in device pixels (CSS size × devicePixelRatio), so it's sharp on
 * high-density screens and in full screen, and not overdrawn when the
 * canvas is small. A game can cap it with MaxPixels.
 *
 * Like XNA, Update and Draw are separate, and IsFixedTimeStep picks how
 * Update is timed:
 * - true (XNA's default): Update runs on its own clock every
 *   TargetElapsedTime, so per-update constants such as speeds behave the
 *   same on any display. The tank sample relies on this.
 * - false: Update runs whenever it's needed, with deltaTime set to the real
 *   time since the last one: before every Draw, from an idle clock when no
 *   frames are drawn, and whenever the game calls UpdateNow (e.g. the moment
 *   a network packet arrives).
 * Input is polled before every update.
 *
 * Start a game on a page with StartGame, which also wires up input events.
 */
export default abstract class Game {
  protected readonly gl: WebGL2RenderingContext;
  /** Loads and holds textures; asset names resolve under Content.RootDirectory. */
  readonly Content: ContentManager;
  /** This update's keyboard, mouse, touch and gamepad state. */
  readonly Input = new InputState();
  /** Whether Update runs on a fixed clock (true) or with the real time since the last one (false). */
  IsFixedTimeStep = true;
  /** Seconds per Update call when IsFixedTimeStep is true. */
  TargetElapsedTime = 1 / 60;

  /** Most drawing-buffer pixels (width × height); unlimited (native resolution) unless a game sets it. */
  MaxPixels = Infinity;
  private readonly screenWidth: number;
  private readonly screenHeight: number;
  private startedAt = 0;
  private lastUpdateAt = 0;
  private running = false;

  /**
   * @param width,height The game's screen size: the coordinates sprites,
   * text and input use. The canvas should have this shape on the page.
   */
  constructor(gl: WebGL2RenderingContext, width: number, height: number) {
    this.gl = gl;
    this.screenWidth = width;
    this.screenHeight = height;
    gl.canvas.width = width;
    gl.canvas.height = height;
    // For Mouse and TouchPanel, which map pointer events into these coordinates.
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.dataset.screenWidth = String(width);
    canvas.dataset.screenHeight = String(height);
    gl.clearColor(...Color.CornflowerBlue);
    gl.enable(gl.CULL_FACE);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.Content = new ContentManager(gl);
  }

  /** The game's screen width in its own coordinates (not the drawing buffer's pixels). */
  get BackBufferWidth() {
    return this.screenWidth;
  }

  get BackBufferHeight() {
    return this.screenHeight;
  }

  /** Sizes the drawing buffer to the canvas in device pixels (within MaxPixels, if set). */
  private resizeDrawingBuffer() {
    const canvas = this.gl.canvas as HTMLCanvasElement;
    const dpr = window.devicePixelRatio || 1;
    let width = canvas.clientWidth * dpr, height = canvas.clientHeight * dpr;
    if (width <= 0 || height <= 0)
      return;
    const fit = Math.min(1, Math.sqrt(this.MaxPixels / (width * height)));
    width = Math.round(width * fit);
    height = Math.round(height * fit);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  /** Whether the canvas has keyboard focus. */
  get IsActive() {
    return document.activeElement === this.gl.canvas;
  }

  /** The canvas element, for games that need to focus it. */
  get Canvas() {
    return this.gl.canvas as HTMLCanvasElement;
  }

  /**
   * With a variable time step, runs Update now with the time since the last
   * update, so an event such as a network packet is acted on immediately
   * instead of at the next frame. Does nothing on a fixed time step (updates
   * there keep to their clock) or before the game is running.
   */
  protected UpdateNow() {
    if (this.running && !this.IsFixedTimeStep)
      this.runVariableUpdate();
  }

  /**
   * Runs one Update covering the real time since the last one, up to `now`
   * (before a frame, the frame's own time: see Run).
   */
  private runVariableUpdate(now = performance.now()) {
    const deltaMs = Math.min(Math.max(now - this.lastUpdateAt, 0), MaxCatchUpMs);
    this.lastUpdateAt = Math.max(this.lastUpdateAt, now);
    this.Input.Update(this.IsActive);
    this.Update({ elapsedTime: (now - this.startedAt) / 1000, deltaTime: deltaMs / 1000 });
  }

  /**
   * Loads content, then starts the game: Update timed as IsFixedTimeStep
   * says, and Draw on the browser's animation frames. Resolves to a function
   * that stops it.
   *
   * Each frame first brings Update up to date, so Draw always shows the
   * latest state, but Update never depends on frames being drawn: game logic
   * keeps running while drawing is slow or paused (e.g. in a background tab,
   * at whatever rate the browser allows timers there). Both share the page's
   * one thread, so a slow Draw still delays the next Update; it just never
   * decides when Update happens.
   */
  async Run() {
    await this.LoadContent?.();

    const { gl } = this;
    this.startedAt = this.lastUpdateAt = performance.now();
    let nextFixedUpdateAt = this.startedAt;
    let fixedUpdatesRun = 0;
    let updateTimer = 0;
    let animationId = 0;
    this.running = true;

    /** Fixed step: runs every update due by now, skipping ahead after a long stall. */
    const runDueFixedUpdates = () => {
      const now = performance.now();
      if (now - nextFixedUpdateAt > MaxCatchUpMs)
        nextFixedUpdateAt = now - MaxCatchUpMs;
      while (nextFixedUpdateAt <= now) {
        fixedUpdatesRun++;
        this.lastUpdateAt = now;
        this.Input.Update(this.IsActive);
        this.Update({ elapsedTime: fixedUpdatesRun * this.TargetElapsedTime, deltaTime: this.TargetElapsedTime });
        nextFixedUpdateAt += this.TargetElapsedTime * 1000;
      }
    };

    /**
     * Brings Update up to date before a frame is drawn: with a variable step,
     * to the frame's time (the animation frame's), not to whenever its
     * callback happens to run. Frames are shown at an even pace, but their
     * callbacks start late by however long other work held the thread
     * (worker replies, the garbage collector): timed by those, each frame
     * would show the world as it was at an uneven moment, and motion that's
     * smooth judder.
     */
    const updateBeforeDraw = (frameAt: number) => {
      if (this.IsFixedTimeStep)
        runDueFixedUpdates();
      else
        this.runVariableUpdate(frameAt);
    };

    /**
     * The update clock. Fixed step: wakes when the next update is due.
     * Variable step: wakes only if nothing has updated for IdleUpdateMs.
     */
    const runUpdateClock = () => {
      if (!this.running)
        return;
      let wakeInMs: number;
      if (this.IsFixedTimeStep) {
        runDueFixedUpdates();
        wakeInMs = nextFixedUpdateAt - performance.now();
      } else {
        if (performance.now() - this.lastUpdateAt >= IdleUpdateMs)
          this.runVariableUpdate();
        nextFixedUpdateAt = performance.now();
        wakeInMs = this.lastUpdateAt + IdleUpdateMs - performance.now();
      }
      updateTimer = window.setTimeout(runUpdateClock, Math.max(0, wakeInMs));
    };

    /** The draw loop: one Draw per animation frame. */
    const drawFrame = (now: number) => {
      if (!this.running)
        return;
      const previousUpdateAt = this.lastUpdateAt;
      updateBeforeDraw(now);
      this.PrepareDraw();
      this.resizeDrawingBuffer();
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.Draw({ elapsedTime: (now - this.startedAt) / 1000, deltaTime: (this.lastUpdateAt - previousUpdateAt) / 1000 });
      animationId = requestAnimationFrame(drawFrame);
    };

    runUpdateClock();
    animationId = requestAnimationFrame(drawFrame);

    return () => {
      this.running = false;
      clearTimeout(updateTimer);
      cancelAnimationFrame(animationId);
      this.UnloadContent?.();
    };
  }

  /** Text pasted while the game has focus. Games that accept codes or links override this. */
  OnPaste?(text: string): void;

  protected LoadContent?(): Promise<void>;
  protected UnloadContent?(): void;
  protected abstract Update(gameTime: GameTime): void;
  protected abstract Draw(gameTime: GameTime): void;

  /**
   * Work for this frame's drawing that changes what the GPU holds (buffer
   * uploads, transform feedback): done here, before the frame's first clear
   * or draw, never in Draw. Once a frame has begun drawing, changing a buffer
   * it reads can make the GPU end and restart its render pass, which on
   * phones' tiled GPUs (and WebGL over Vulkan) costs a lot: as WebGPU does,
   * everything is uploaded first, then drawn.
   */
  protected PrepareDraw(): void { }
}
