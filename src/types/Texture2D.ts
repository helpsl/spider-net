/** A texture and its size, as ContentManager and SpriteFont make them. */
export default interface Texture2D {
  obj: GPUTexture;
  /** A view of all of it (all mip levels, and all layers as a 2D array for a font). */
  view: GPUTextureView;
  TexelWidth: number;
  TexelHeight: number;
  Width: number;
  Height: number;
}
