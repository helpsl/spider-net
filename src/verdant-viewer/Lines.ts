import type { Collider } from './package/Verdant';
import { V3 } from './Math';
import { cam, scene, state } from './Scene';

/**
 * The viewer's wireframes as one set of lines (scene.lineVAO, scene.lineCount): the soil's grid or the
 * holder's rings, the light's direction, the water level, the pod and the collider.
 */
export function BuildLines(lightDir: readonly number[], collider: Collider | null | undefined) {
  const gl = scene.gl;
  // (the page's own view settings: among the defaults, but not in FlatParams' type)
  const view = state as typeof state & { showLightDirection: boolean; showCollider: boolean; camDist: number };
  const lp: number[] = [], lc: number[] = [];
  const seg = (a: readonly number[], b: readonly number[], c: readonly number[]) => { lp.push(...a, ...b); lc.push(...c, ...c); };
  // the soil's surface as a grid; out of soil only the holder's ring round the collar
  if (state.rootMedium === 'soil') {
    for (let i = -6; i <= 6; i++) {
      const c = i === 0 ? [0.22, 0.30, 0.42] : [0.13, 0.18, 0.26];
      seg([i, 0, -6], [i, 0, 6], c);
      seg([-6, 0, i], [6, 0, i], c);
    }
  }
  if (view.showLightDirection) {
    const lo = [cam.panX, Math.max(1.5, cam.targetY), cam.panZ];
    seg(lo, V3.addS(lo, lightDir, 2.2), [1.0, 0.86, 0.25]);
  }

  const circle = (cx: number, y: number, cz: number, r: number, c: readonly number[], segs = 24) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      seg([cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r], c);
    }
  };

  if (state.rootMedium !== 'soil') {
    const holderRadius = Math.max(0.08, 1.2 * state.crownRadius, 0.04 * view.camDist);
    circle(0, 0, 0, holderRadius, [0.22, 0.30, 0.42], 32);
    circle(0, 0, 0, holderRadius * 1.5, [0.13, 0.18, 0.26], 32);
  }
  const oc = [0.25, 0.72, 0.95];
  if (state.waterLevel > 0.02) {
    const wc = [0.16, 0.72, 0.88];
    circle(0, state.waterLevel, 0, 2.2, wc, 32);
    circle(0, state.waterLevel, 0, 1.1, wc, 24);
    seg([-2.2, state.waterLevel, 0], [2.2, state.waterLevel, 0], wc);
    seg([0, state.waterLevel, -2.2], [0, state.waterLevel, 2.2], wc);
  }
  // posts, wires and walls are drawn as the support mesh; only the pod stays a wireframe
  if (state.supportMode === 'pod') {
    for (let k = -2; k <= 2; k++) {
      const y = 2.2 + k * 0.75, r = Math.sqrt(Math.max(0.01, 2.2 * 2.2 - (k * 0.75) ** 2));
      circle(0, y, 0, r, oc, 28);
    }
  }

  if (view.showCollider && collider) {
    const cc = [0.22, 0.95, 0.55];
    circle(0, 0.02, 0, collider.radius, cc);
    circle(0, collider.height, 0, collider.radius, cc);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      seg([Math.cos(a) * collider.radius, 0.02, Math.sin(a) * collider.radius], [Math.cos(a) * collider.radius, collider.height, Math.sin(a) * collider.radius], cc);
    }
  }

  if (scene.lineVAO) gl.deleteVertexArray(scene.lineVAO);
  scene.lineVAO = gl.createVertexArray();
  gl.bindVertexArray(scene.lineVAO);
  const b0 = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b0);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lp), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const b1 = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b1);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lc), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  scene.lineCount = lp.length / 3;
}
