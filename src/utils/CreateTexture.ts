export default function CreateTexture(gl: WebGL2RenderingContext) {
  const result = gl.createTexture();
  if (!result)
    throw new Error("Failed to create texture object");
  return result;
}
