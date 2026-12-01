export default function GetUniformLocation(gl: WebGL2RenderingContext, program: WebGLProgram, name: string) {
  const result = gl.getUniformLocation(program, name);
  if (!result)
    throw new Error("Failed to acquire uniform location");
  return result;
}
