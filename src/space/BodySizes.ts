import type { ReadonlyVec3 } from "gl-matrix";
import { Bodies, MoonIndex } from "./Bodies";
import { BodyCentre } from "./Planet";

/** A body is drawn in 3D once its radius on screen is at least this many pixels; smaller, as a point of light (MoonRenderer.DrawPoints). */
export const MeshPixels = 1.5;
/** Further than FarTo from the moon's centre, it's drawn twice its size; nearer than FarFrom, its own. */
const FarFrom = 100_000_000, FarTo = 250_000_000;

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Distance from `eye` to a body's centre. */
export function DistanceTo(body: number, eye: ReadonlyVec3) {
  const c = BodyCentre(body);
  return Math.hypot(c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]);
}

/** From the planet the moon's drawn twice its size, as the sun is (it reads better on a small screen), back to its own size on the way there. */
export function DrawScale(body: number, distance: number) {
  return body === MoonIndex ? 1 + smoothstep(FarFrom, FarTo, distance) : 1;
}

/** A body's radius on screen, radians, `distance` off. */
export function OnScreenRadius(body: number, distance: number) {
  return Bodies[body].radius * DrawScale(body, distance) / Math.max(distance, 1);
}

/** Whether a body `distance` off is big enough on screen (`pixelAngle` radians a pixel) to draw in 3D. */
export function DrawnAsMesh(body: number, distance: number, pixelAngle: number) {
  return OnScreenRadius(body, distance) / pixelAngle >= MeshPixels;
}

/**
 * The farthest anything drawn in 3D can be from `eye` (the log depth's far
 * plane), with `pixelAngle` radians a pixel: only the bodies big enough on
 * screen count (the planet included, and Saturn's rings), so the depth's precision isn't
 * spread out to points of light billions of kilometres off.
 */
export function FarDistance(eye: ReadonlyVec3, pixelAngle: number) {
  let far = 1000;
  for (let i = 0; i < Bodies.length; i++) {
    const d = DistanceTo(i, eye);
    if (DrawnAsMesh(i, d, pixelAngle))
      far = Math.max(far, d + Bodies[i].radius * DrawScale(i, d) * Math.max(1.1, Bodies[i].rings?.outer ?? 0));
  }
  return far;
}
