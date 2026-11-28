import CreateFramebuffer from "./utils/CreateFramebuffer";
import CreateShaderProgram from "./utils/CreateShaderProgram";
import CreateSync from "./utils/CreateSync";
import CreateTexture from "./utils/CreateTexture";

const vs = '';
const fs = '';

export default async function GenerateAsphaltTextures(gl: WebGL2RenderingContext) {
  const fbo = CreateFramebuffer(gl);
  const albedo = CreateTexture(gl);
  const displacement = CreateTexture(gl);

  const shader = CreateShaderProgram(gl, vs, fs);

  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, albedo, 0);
  gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, displacement, 0);

  gl.useProgram(shader);

  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  const sync = CreateSync(gl, gl.SYNC_GPU_COMMANDS_COMPLETE);
  gl.flush();

  gl.useProgram(null);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

  return new Promise((resolve, reject) => {
    function pollUntilGpuFinished() {
      const res = gl.clientWaitSync(sync, gl.SYNC_FLUSH_COMMANDS_BIT, 0);
      if (res === gl.WAIT_FAILED) {
        reject();
        return;
      }
      if (res === gl.TIMEOUT_EXPIRED) {
        setTimeout(pollUntilGpuFinished, 0);
        return;
      }
      resolve({
        albedo,
        displacement
      });
    }
    pollUntilGpuFinished();
  }).finally(() => {
    gl.deleteSync(sync);
  });
}