import CreateShader from './CreateShader';

export interface TransformFeedbackOutputs {
  varyings: Iterable<string>;
  bufferMode: GLenum;
}

export default function CreateShaderProgram(gl: WebGL2RenderingContext, vs: string, fs: string, tf: TransformFeedbackOutputs[] = []) {
  const vShader = CreateShader(gl, gl.VERTEX_SHADER, vs);
  const fShader = CreateShader(gl, gl.FRAGMENT_SHADER, fs);

  const program = gl.createProgram();
  if (!program)
    throw new Error('Failed to create shader program');
  gl.attachShader(program, vShader);
  gl.attachShader(program, fShader);
  for (const i of tf) {
    gl.transformFeedbackVaryings(
      program,
      i.varyings,
      i.bufferMode,
    );
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(program) ?? 'Failed to link shader program');

  gl.deleteShader(vShader);
  gl.deleteShader(fShader);

  return program;
}