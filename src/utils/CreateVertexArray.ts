export default function CreateVertexArray(gl: WebGL2RenderingContext) {
  const result = gl.createVertexArray();
  if (!result)
    throw new Error("Failed to create vertex array");
  return result;
}