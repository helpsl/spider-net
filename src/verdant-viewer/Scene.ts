import type { PlantOutput } from '@helpsl/verdant';
import type { VerdantModule } from '@helpsl/verdant';
import type { FlatParams } from './host/params';
import { DEFAULTS } from './host/params';
import type { MeshGl } from './Gl';
import type { InstBatch, InstMesh } from './Instances';
import type { FrondGl, LinearGl, OrganGl, RecGl } from './Organs';
import type { TubeGl } from './Tubes';

/**
 * What the Verdant viewer's parts share: the plant's parameters as the
 * controls hold them (Verdant's flat form), the camera, and the plant
 * on the GPU with the values it is drawn by. One viewer a page.
 */

/** The parameters shown, and the page's own settings beside them. */
export type ViewerState = FlatParams & {
  /** Time plays one plant back (off: a plant rebuilt at each age). */
  playbackGrowth: boolean;
  /** The host option HostOptions.leafCards: leaves' and twig clusters' far levels as alpha-masked cards. */
  leafCards: boolean;
  /** How a preset frames its plant (the camera starts there). */
  camDist: number;
  camTargetY: number;
  /** What is drawn instead of the plant's colours (0: the plant). */
  debugMode: number;
  showCollider: boolean;
  showLightDirection: boolean;
};
export const state: ViewerState = { ...(DEFAULTS as ViewerState), playbackGrowth: true, leafCards: false };

/** The orbit camera (panX, panZ: the orbit's centre moved off the plant's axis). */
export const cam = { yaw: 0.65, pitch: 0.34, dist: 10.5, targetY: 3.1, panX: 0, panZ: 0 };

export const scene = {
  /** The generator on the page's own thread (null: its module did not load). */
  pageCore: null as VerdantModule | null,
  gl: null as unknown as WebGL2RenderingContext,
  progMain: null as unknown as WebGLProgram,
  progInst: null as unknown as WebGLProgram,
  progLine: null as unknown as WebGLProgram,
  progTube: null as unknown as WebGLProgram,
  progTubeFar: null as unknown as WebGLProgram,
  progOrgan: null as unknown as WebGLProgram,
  progFrond: null as unknown as WebGLProgram,
  progTubeBake: null as WebGLProgram | null,
  progTubeWind: null as WebGLProgram | null,
  progTubeSel: null as unknown as WebGLProgram,
  /** The instances' level pick (VsInstPick); null where it failed: picked on the CPU. */
  progInstPick: null as WebGLProgram | null,
  supportGL: null as MeshGl | null,
  instMeshes: [] as (InstMesh | null)[],
  /** The plant's instances on the GPU (InstanceBatchEnd), and what the context gives them: the draw table's entries a binding, its bytes, multi-draw. */
  instBatch: null as InstBatch | null,
  instBatchGpu: { cap: 1, chunkBytes: 256, multi: null as WEBGL_multi_draw | null },
  /** Bumped whenever what the sun's volume (SunVolume) shows may have changed outside the frame's own inputs (a sort for its view, anchored instances moved, a new plant). */
  shadowVer: 0,
  organGL: [] as OrganGl[],
  frondGL: [] as FrondGl[],
  linearGL: [] as LinearGl[],
  recGL: [] as RecGl[],
  lineVAO: null as WebGLVertexArrayObject | null,
  lineCount: 0,
  /** The plant's tubes on the GPU. */
  tubeGL: null as TubeGl | null,
  /** Off: everything drawn, to compare. */
  cullOn: true,
  /** The performance report: wood drawn without its bark's pattern. */
  perfNoBark: false,
  /** This frame's deadline for the instance sort jobs (performance.now()). */
  jobUntil: 0,
  /** How far the wind takes a tube point now (m): added to the bounds of the instances that ride them. */
  windGive: 0,
  /** The wind's pressure now over its rig's reference (WindTubes). */
  windPush: 0,
  ontogenyPlaying: false,
  /** Years since germination (a preset loads at the season of its last year). */
  timeYears: 0,
  /** The growth time shown (years): see Time.ts. */
  growYears: 0,
  /** The plant shown: played back; its age and years to maturity. */
  curPlayback: false,
  curTop: 0,
  curYears: 1,
  curLightDir: [0.5, 0.8, 0.3] as number[],
  /** The plant's bounds (PlantOutput.bounds): the sun's volume covers them. */
  curBounds: { min: [-1, 0, -1], max: [1, 2, 1] } as { min: readonly number[]; max: readonly number[] },
  /** The plant's (PlantOutput.seasonKeys). */
  curSeasonKeys: [0, 1 / 2.2, 0.42, 0.78] as number[],
  /** The plant's (PlantOutput.materials). */
  curMaterials: null as PlantOutput['materials'] | null,
  /** The crop's weight over the year (PlantOutput.cropLoad). */
  curCropLoad: null as PlantOutput['cropLoad'] | null,
  activePreset: 'apple',
  /** The view moved left and up on the screen, as shares of its width and height (the page: off what lies over the canvas). */
  viewShift: [0, 0] as [number, number],
};
