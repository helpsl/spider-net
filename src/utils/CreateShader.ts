/**
 * A shader, compiled. Not checked here: asking WebGL whether it compiled
 * waits for the driver to finish, so it's asked (only while developing:
 * CHECK_SHADERS) once the program's linked (CreateShaderProgram).
 */
export default function CreateShader(gl: WebGL2RenderingContext, type: WebGL2RenderingContext['VERTEX_SHADER'] | WebGL2RenderingContext['FRAGMENT_SHADER'], src: string) {
  const result = gl.createShader(type);
  if (!result)
    throw new Error("Failed to shader");
  gl.shaderSource(result, src);
  gl.compileShader(result);
  return result;
}
