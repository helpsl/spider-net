import { Patina, type BakedPart, type Catalogue, type InputImage, type Material, type StageType } from '@helpsl/patina';
import type { Part } from './Parts';

/** Patina in a worker, on a WebGL2 context of its own: a request at a time, each answered with its number. */

type Tile = ReturnType<Patina['bakeRepeating']>;
type Images = Record<string, InputImage>;
type Report = { ms: number, film: ReturnType<Patina['filmLook']> };
export interface BakerRequests {
  open: (wasm: string) => { builtins: string[], types: StageType[], surface: string[], why: string, catalogue: Catalogue, library: ReturnType<Patina['subflows']> };
  material: (name: string) => Material;
  /** Throws what is wrong with the material. */
  bake: (material: Material, part: Part, texel: number, images: Images) => BakedPart & Report;
  /** Its three tiles, facing x, y and z, up being y. */
  bakeTiles: (material: Material, metres: number, texel: number, images: Images) => { tiles: Tile[] } & Report;
}
export type BakerRequest = { [K in keyof BakerRequests]: { id: number, method: K, args: Parameters<BakerRequests[K]> } }[keyof BakerRequests];
export type BakerAnswer = { id: number, result: unknown } | { id: number, error: string };

const scope = self as unknown as { postMessage(message: BakerAnswer, transfer: Transferable[]): void };
let patina: Patina;

/** Bakes in WebGL2 from now on; why not, if it can't. */
function UseWebGL2(): string {
  try {
    const canvas = new OffscreenCanvas(1, 1);
    const gl = canvas.getContext('webgl2');
    if (!gl)
      return 'no WebGL2 in a worker here';
    canvas.addEventListener('webglcontextlost', () => patina.useWebGL2(null));
    patina.useWebGL2(gl);
    return '';
  } catch (error) {
    return (error as Error).message;
  }
}

const requests: { [K in keyof BakerRequests]: (...args: Parameters<BakerRequests[K]>) => ReturnType<BakerRequests[K]> | Promise<ReturnType<BakerRequests[K]>> } = {
  open: async (wasm) => {
    patina = await Patina.load(fetch(wasm));
    const why = UseWebGL2();
    const builtins = patina.builtins();
    const { nodes } = patina.materialGraph(builtins[0]);
    return { builtins, types: patina.stageTypes(), surface: nodes[0].outputs.filter((name) => name !== 'solid'), why, catalogue: patina.catalogue(), library: patina.subflows() };
  },
  material: (name) => patina.materialStages(name),
  bake: (material, part, texel, images) => {
    patina.materialGraph(material);   // (the error, if there is one, before any work)
    const start = performance.now();
    const baked = patina.bake(part.mesh, { material, texel, normals: true }, { name: 'preview', contacts: part.contacts, images });
    return { ...baked, ms: performance.now() - start, film: patina.filmLook({ material }) };
  },
  bakeTiles: (material, metres, texel, images) => {
    patina.materialGraph(material);
    const start = performance.now(), pixels = 2 ** Math.max(8, Math.min(11, Math.round(Math.log2(metres / texel))));
    const tiles = (['x', 'y', 'z'] as const).map((facing) => patina.bakeRepeating({ material, normals: true }, { metres, pixels, facing, up: [0, 1, 0], images }));
    return { tiles, ms: performance.now() - start, film: patina.filmLook({ material }) };
  },
};

self.addEventListener('message', (event: MessageEvent<BakerRequest>) => {
  const { id, method, args } = event.data;
  const run = requests[method] as (...given: unknown[]) => unknown;
  void (async () => {
    try {
      const result = await run(...args);
      const baked = method === 'bake' ? [result as BakedPart] : method === 'bakeTiles' ? (result as { tiles: Tile[] }).tiles : [];
      const transfer = baked.flatMap(({ images }) => Object.values(images).map((image) => image.rgba.buffer));
      scope.postMessage({ id, result }, transfer);
    } catch (error) {
      scope.postMessage({ id, error: (error as Error).message }, []);
    }
  })();
});
