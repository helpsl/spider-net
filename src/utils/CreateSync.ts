
export default function CreateSync(gl: WebGL2RenderingContext, condition: GLenum) {
  const result = gl.fenceSync(condition, 0);
  if (!result)
    throw new Error('Failed to create sync object');
  return result;
}