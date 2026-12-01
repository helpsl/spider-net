import type { ShaderProject } from '../shadertoy/ShadertoyPlayer';
import common from './common.glsl?raw';
import bufferA from './buffer-a.glsl?raw';
import bufferB from './buffer-b.glsl?raw';
import bufferC from './buffer-c.glsl?raw';
import bufferD from './buffer-d.glsl?raw';
import image from './image.glsl?raw';

/**
 * "Space the simulator", as published on Shadertoy (shadertoy.com/view/sc3GR8),
 * with the same passes and channels:
 * - Buffer A, the simulation: last frame's state (itself) and the keyboard;
 * - Buffers B to D render from Buffer A's state row and each other;
 * - Image composites the HUD over Buffer D, with the font atlas.
 */
const SolarSystem: ShaderProject = {
  common,
  passes: [
    { name: 'Buffer A', code: bufferA, inputs: { 0: { buffer: 'Buffer A', filter: 'nearest' }, 1: { keyboard: true } } },
    { name: 'Buffer B', code: bufferB, inputs: { 0: { buffer: 'Buffer A', filter: 'nearest' } } },
    { name: 'Buffer C', code: bufferC, inputs: { 0: { buffer: 'Buffer A', filter: 'nearest' }, 1: { buffer: 'Buffer B', filter: 'linear' } } },
    { name: 'Buffer D', code: bufferD, inputs: { 0: { buffer: 'Buffer A', filter: 'nearest' }, 1: { buffer: 'Buffer C', filter: 'linear' }, 2: { buffer: 'Buffer B', filter: 'linear' } } },
    { name: 'Image', code: image, inputs: { 0: { buffer: 'Buffer D', filter: 'linear' }, 1: { buffer: 'Buffer A', filter: 'nearest' }, 2: { font: true } } },
  ],
};
export default SolarSystem;

/** Buffer A keeps its state in row 0, texels 0 to 381 (TX_LAST in common.glsl). */
export const StateRowWidth = 382;
