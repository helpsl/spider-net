
export default function GetUniformLocation(gl: WebGL2RenderingContext, program: WebGLProgram, name: string) {
  const uniformLocation = gl.getUniformLocation(program, name);
  if (!uniformLocation)
    throw new Error(`Failed to acquire location for uniform named ${name}`);
  return uniformLocation;
}
