import { Clamp } from './Math';
import { cam, scene } from './Scene';
import { ViewFov } from './Tubes';

/** The orbit camera's controls on the canvas: drag to orbit, right or middle button or Shift to pan, wheel and pinch to zoom. */
export function InitCamera(canvas: HTMLCanvasElement) {
  const PAN_LIMIT = 30;
  let dragging = false, panning = false, lx = 0, ly = 0, pinchD = 0, pinchX = 0, pinchY = 0;
  const touches = new Set<number>();
  // the farthest zoom: 26 m, or far enough to frame the whole plant (its bounds' longest side
  // twice over)
  const farthest = () => {
    const b = scene.curBounds;
    return Math.max(26, 2 * Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
  };
  // moves the orbit's centre in the screen's plane, so what is under the pointer stays under it
  const pan = (dx: number, dy: number) => {
    const perPixel = 2 * cam.dist * Math.tan(ViewFov / 2) / Math.max(1, canvas.clientHeight);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    cam.panX = Clamp(cam.panX + (-cy * dx - sp * sy * dy) * perPixel, -PAN_LIMIT, PAN_LIMIT);
    cam.targetY = Clamp(cam.targetY + cp * dy * perPixel, -PAN_LIMIT, PAN_LIMIT);
    cam.panZ = Clamp(cam.panZ + (sy * dx - sp * cy * dy) * perPixel, -PAN_LIMIT, PAN_LIMIT);
  };
  // drag: orbit; right or middle button, or Shift: pan; two fingers: pan and pinch
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') touches.add(e.pointerId);
    dragging = true;
    panning = e.button === 1 || e.button === 2 || e.shiftKey;
    lx = e.clientX;
    ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || touches.size > 1) return;
    if (panning) pan(e.clientX - lx, e.clientY - ly);
    else {
      cam.yaw -= (e.clientX - lx) * 0.007;
      cam.pitch = Clamp(cam.pitch + (e.clientY - ly) * 0.006, -0.25, 1.45);
    }
    lx = e.clientX;
    ly = e.clientY;
  });
  const release = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    dragging = touches.size > 0;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // a zoom by this factor: in never nearer than 0.7 m, out never past the farthest, and never
  // the wrong way (a view set farther out than the farthest, a preset's, only comes in)
  const zoom = (factor: number) => {
    const next = cam.dist * factor;
    cam.dist = factor < 1 ? Math.max(0.7, Math.min(cam.dist, next)) : Math.min(Math.max(cam.dist, farthest()), next);
  };
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // (a step in lines or pages as pixels; the factor exponential, so a fast spin can't flip its sign)
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? Math.max(1, canvas.clientHeight) : 1);
    zoom(Math.exp(Clamp(dy, -1000, 1000) * 0.001));
  }, { passive: false });
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    pinchD = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    pinchX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    pinchY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
  }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (pinchD > 0 && d > 0) zoom(pinchD / d);
      pinchD = d;
      const x = (e.touches[0].clientX + e.touches[1].clientX) / 2, y = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      pan(x - pinchX, y - pinchY);
      pinchX = x;
      pinchY = y;
    }
  }, { passive: true });
}
