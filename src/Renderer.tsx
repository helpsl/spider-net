import { mat4 } from 'gl-matrix';
import { useEffect, useRef, useState } from 'react';
import CubePrimitive from './API/Primitives/CubePrimitive';
import { CovertGeometryToPrimitive } from './API/Primitives/GeometricPrimitive';
import SpherePrimitive from './API/Primitives/SpherePrimitive';
import TeapotPrimitive from './API/Primitives/TeapotPrimitive';
import TorusPrimitive from './API/Primitives/TorusPrimitive';
import CreateShaderFromSource from './API/Utils/CreateShaderFromSource';
import CreateShaderProgram from './API/Utils/CreateShaderProgram';
import GetUniformLocation from './API/Utils/GetUniformLocation';
import Canvas, { TimingInfo } from './Components/Canvas';

export default function Renderer() {
  const glRef = useRef<WebGL2RenderingContext>(null);
  const [drawFunc, setDrawFunc] = useState<(gl: WebGL2RenderingContext, timing: TimingInfo) => void>(() =>
    (gl: WebGL2RenderingContext, timing: TimingInfo) => {
      let red = Math.cos(timing.elapsedTime / 250) * 0.5 + 0.5;
      let green = Math.cos(timing.elapsedTime / 500) * 0.5 + 0.5;
      let blue = Math.cos(timing.elapsedTime / 1000) * 0.5 + 0.5;
      const s = Math.hypot(red, green, blue) || 1;
      red /= s; green /= s; blue /= s;
      gl.clearColor(red, green, blue, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  );

  useEffect(() => {
    const gl = glRef.current;
    if (gl) {
      const geometry = TeapotPrimitive();
      const primitive = CovertGeometryToPrimitive(gl, geometry);

      const shader = CreateShaderProgram(gl, [
        CreateShaderFromSource(gl, gl.VERTEX_SHADER, `#version 300 es

in vec4 a_pos;
in vec3 a_nrm;

uniform mat4 u_view;
uniform mat4 u_proj;

out vec4 v_pos;
out vec3 v_nrm;

void main() {
  gl_Position = u_proj * u_view * a_pos;
  v_pos = a_pos;
  v_nrm = a_nrm;
}`),
        CreateShaderFromSource(gl, gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;

in vec4 v_pos;
in vec3 v_nrm;

out vec4 outColor;

void main() {
  // convert from clipsapce (-1 <-> +1) to color space (0 -> 1).
  vec3 color = mod(abs(v_pos.xyz), 1.0) * dot(-v_nrm, normalize(vec3(-1.0)));
  outColor = vec4(color, 1.0);
}`),
      ]);
      const viewUniform = GetUniformLocation(gl, shader, 'u_view');
      const projUniform = GetUniformLocation(gl, shader, 'u_proj');

      gl.enable(gl.DEPTH_TEST);
      //gl.enable(gl.CULL_FACE);

      let w = 0, h = 0;
      const proj = mat4.create();
      const view = mat4.fromTranslation(mat4.create(), [0, -0.0, -2]);
      mat4.rotateX(view, view, Math.PI / 180 * 45);

      setDrawFunc(() => (gl: WebGL2RenderingContext, timing: TimingInfo) => {
        if (w !== gl.drawingBufferWidth || h !== gl.drawingBufferHeight) {
          w = gl.drawingBufferWidth;
          h = gl.drawingBufferHeight;
          mat4.perspectiveNO(proj, Math.PI / 180 * 45.0, w / h, 1, null as any);
          gl.viewport(0, 0, w, h);
          gl.clearColor(0.0, 0.0, 0.0, 0.0);
        }
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(shader);

        mat4.rotateY(view, view, timing.deltaTime / 1000);

        gl.uniformMatrix4fv(viewUniform, false, view);
        gl.uniformMatrix4fv(projUniform, false, proj);
        gl.bindVertexArray(primitive.vao);
        if (primitive.ibo)
          gl.drawElements(primitive.mode, primitive.count, gl.UNSIGNED_SHORT, 0);
        else
          gl.drawArrays(primitive.mode, 0, primitive.count);
        gl.bindVertexArray(null);
      });
    }
  }, [glRef]);


  return <Canvas ref={glRef} onDraw={drawFunc} />;
}
