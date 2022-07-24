import { useEffect, useRef, useState } from 'react';
import CubePrimitive from './API/Primitives/CubePrimitive';
import { CovertGeometryToPrimitive } from './API/Primitives/GeometricPrimitive';
import SpherePrimitive from './API/Primitives/SpherePrimitive';
import TeapotPrimitive from './API/Primitives/TeapotPrimitive';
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

in vec4 a_position;

uniform vec4 u_offset;

out vec4 v_positionWithOffset;

void main() {
  gl_Position = a_position + u_offset;
  v_positionWithOffset = a_position + u_offset;
}`),
        CreateShaderFromSource(gl, gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;

in vec4 v_positionWithOffset;

out vec4 outColor;

void main() {
  // convert from clipsapce (-1 <-> +1) to color space (0 -> 1).
  vec4 color = v_positionWithOffset * 0.5 + 0.5;
  outColor = color;
}`),
      ]);
      const offsetUniform = GetUniformLocation(gl, shader, 'u_offset');

      gl.clearColor(0.33, 0.33, 0.33, 0.5);
      gl.enable(gl.DEPTH_TEST);

      setDrawFunc(() => (gl: WebGL2RenderingContext, timing: TimingInfo) => {
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(shader);
        gl.uniform4f(offsetUniform, 0, 0, 0, 0);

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
