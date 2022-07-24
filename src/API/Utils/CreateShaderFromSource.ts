
export default function CreateShaderFromSource(gl: WebGL2RenderingContext, type: GLenum, source: string) {
  const shader = gl.createShader(type);
  if (!shader)
    throw new Error(`Failed to create ${type} shader`);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(`Failed to compile ${type} shader:\n${gl.getShaderInfoLog(shader)}`);
  return shader;
}
