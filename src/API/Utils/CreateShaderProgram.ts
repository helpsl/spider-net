
export default function CreateShaderProgram(gl: WebGL2RenderingContext, shaders: WebGLShader[]) {
  const program = gl.createProgram();
  if (!program)
    throw new Error(`Failed to create shader program`);
  for (const shader of shaders)
    gl.attachShader(program, shader);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(`Failed to compile shader program:\n${gl.getProgramInfoLog(program)}`);
  return program;
}
