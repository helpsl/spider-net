/**
 * Dynamic resolution, as game engines do it: draws fewer pixels when frames
 * take too long, and more again once there's time to spare, so the frame
 * rate holds on screens with many pixels (full screen, high density) and
 * slower GPUs. Set the game's MaxPixels from Update every frame.
 *
 * Frame times are averaged over about a second. Slower than TargetSeconds
 * (with some slack) drops the pixel count in proportion, at once; quicker
 * for a few seconds running raises it a step, but not straight back past a
 * count that was too slow (a ceiling that eases up over time), so it
 * doesn't keep flipping between two sizes.
 */
export default class DynamicResolution {
  /** The frame time aimed for: 60 frames a second. */
  static readonly TargetSeconds = 1 / 60;
  /** Never below this fraction of the screen's own pixels. */
  static readonly MinScale = 0.25;

  /** The fraction of the screen's own pixels drawn. */
  Scale = 1;
  private ceiling = 1;
  private total = 0;
  private frames = 0;
  private quickWindows = 0;

  /**
   * Counts a frame that took `frameSeconds`; returns how many pixels to
   * draw, for a screen of `nativePixels` (CSS size × devicePixelRatio).
   */
  Update(frameSeconds: number, nativePixels: number) {
    // Hitches (a tab in the background, shaders compiling) say nothing about the steady cost.
    if (frameSeconds > 0 && frameSeconds < 0.25) {
      this.total += frameSeconds;
      this.frames++;
    }
    if (this.total >= 1) {
      const average = this.total / this.frames;
      this.total = 0;
      this.frames = 0;
      this.ceiling = Math.min(1, this.ceiling * 1.02);
      if (average > DynamicResolution.TargetSeconds * 1.2) {
        // Pixels cost about in proportion: aim for the target, but no more than 30% at once.
        this.ceiling = Math.min(this.ceiling, this.Scale * 0.97);
        this.Scale = Math.max(DynamicResolution.MinScale, this.Scale * Math.max(0.7, DynamicResolution.TargetSeconds / average));
        this.quickWindows = 0;
      } else if (average < DynamicResolution.TargetSeconds * 1.08) {
        if (++this.quickWindows >= 3) {
          this.Scale = Math.min(this.ceiling, this.Scale * 1.12);
          this.quickWindows = 0;
        }
      } else
        this.quickWindows = 0;
    }
    return this.Scale >= 1 ? Infinity : this.Scale * nativePixels;
  }
}
