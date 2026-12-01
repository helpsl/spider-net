import type Texture2D from "../types/Texture2D";
import GraphicsDevice from "./GraphicsDevice";

/**
 * Loads textures by asset name, relative to RootDirectory, and hands them out
 * once loaded. Load asynchronously in LoadContent, then Get anywhere.
 * Textures are premultiplied by their alpha, with mipmaps.
 */
export default class ContentManager {
  /** URL prefix for assets, e.g. SITE_BASE_PATH. */
  RootDirectory = "";

  private readonly resources = new Map<string, Texture2D>();

  constructor(private readonly gpu: GraphicsDevice) { }

  /** Loads `${RootDirectory}${name}.png` and stores it under `name`. */
  async Load(name: string): Promise<Texture2D> {
    const existing = this.resources.get(name);
    if (existing)
      return existing;
    const response = await fetch(`${this.RootDirectory}${name}.png`);
    if (!response.ok)
      throw new Error(`Failed to load content "${name}"`);
    const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const result = this.upload(bitmap);
    bitmap.close();
    this.resources.set(name, result);
    return result;
  }

  /**
   * Stores a texture made at runtime (e.g. drawn on a 2D canvas) under
   * `name`, so Get can return it like loaded content.
   */
  CreateFromImage(name: string, source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement | ImageData): Texture2D {
    const result = this.upload(source);
    this.resources.set(name, result);
    return result;
  }

  private upload(source: ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement | ImageData): Texture2D {
    const { gpu } = this;
    const { width, height } = source;
    const texture = gpu.Device.createTexture({
      size: [width, height],
      format: 'rgba8unorm',
      mipLevelCount: GraphicsDevice.MipLevels(width, height),
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    gpu.Device.queue.copyExternalImageToTexture({ source }, { texture, premultipliedAlpha: true }, [width, height]);
    gpu.GenerateMipmaps(texture);
    return { obj: texture, view: texture.createView(), TexelWidth: 1 / width, TexelHeight: 1 / height, Width: width, Height: height };
  }

  /** Returns a texture previously loaded with Load. */
  Get(name: string): Texture2D {
    const result = this.resources.get(name);
    if (!result)
      throw new Error(`Content "${name}" has not been loaded`);
    return result;
  }
}
