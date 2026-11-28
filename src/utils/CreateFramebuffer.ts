export default function CreateFramebuffer(gl: WebGL2RenderingContext) {
  const result = gl.createFramebuffer();
  if (!result)
    throw new Error("Failed to create framebuffer");
  return result;
}
