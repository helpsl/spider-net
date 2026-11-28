export default function CreateShader(gl: WebGL2RenderingContext, type: WebGL2RenderingContext['VERTEX_SHADER'] | WebGL2RenderingContext['FRAGMENT_SHADER'], src: string) {
  const result = gl.createShader(type);
  if (!result)
    throw new Error("Failed to shader");
  gl.shaderSource(result, src);
  gl.compileShader(result);
  if (!gl.getShaderParameter(result, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(result) ?? 'Failed to compile shader, unknown error');
  return result;
}
