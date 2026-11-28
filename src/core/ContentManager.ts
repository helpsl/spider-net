import type Texture2D from "../types/Texture2D";
import CreateTexture from "../utils/CreateTexture";

/**
 * Loads textures by asset name, relative to RootDirectory, and hands them out
 * once loaded. Load asynchronously in LoadContent, then Get anywhere.
 */
export default class ContentManager {
  /** URL prefix for assets, e.g. import.meta.env.BASE_URL. */
  RootDirectory = "";

  private readonly resources = new Map<string, Texture2D>();
  private readonly gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /** Loads `${RootDirectory}${name}.png` and stores it under `name`. */
  Load(name: string): Promise<Texture2D> {
    const existing = this.resources.get(name);
    if (existing)
      return Promise.resolve(existing);

    const { gl } = this;
    return new Promise<Texture2D>((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        const texture = CreateTexture(gl);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.bindTexture(gl.TEXTURE_2D, null);

        const result: Texture2D = {
          obj: texture,
          TexelWidth: 1 / image.width,
          TexelHeight: 1 / image.height,
          Width: image.width,
          Height: image.height
        };
        this.resources.set(name, result);
        resolve(result);
      };
      image.onerror = () => reject(new Error(`Failed to load content "${name}"`));
      image.src = `${this.RootDirectory}${name}.png`;
    });
  }

  /**
   * Stores a texture made at runtime (e.g. drawn on a 2D canvas) under
   * `name`, so Get can return it like loaded content.
   */
  CreateFromImage(name: string, source: TexImageSource & { width: number, height: number }): Texture2D {
    const { gl } = this;
    const texture = CreateTexture(gl);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const result: Texture2D = {
      obj: texture,
      TexelWidth: 1 / source.width,
      TexelHeight: 1 / source.height,
      Width: source.width,
      Height: source.height,
    };
    this.resources.set(name, result);
    return result;
  }

  /** Returns a texture previously loaded with Load. */
  Get(name: string): Texture2D {
    const result = this.resources.get(name);
    if (!result)
      throw new Error(`Content "${name}" has not been loaded`);
    return result;
  }
}
