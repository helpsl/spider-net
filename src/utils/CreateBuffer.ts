export default function CreateBuffer(gl: WebGL2RenderingContext) {
  const result = gl.createBuffer();
  if (!result)
    throw new Error("Failed to create buffer");
  return result;
}