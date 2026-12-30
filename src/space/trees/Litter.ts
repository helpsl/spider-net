import type { LitterMap } from "../../verdant/package/Verdant";

/**
 * The fallen leaves under a tree, from Verdant's litter map
 * (PlantOutput.litterMap's leaves: see HostOptions.litterMapTexelM), for
 * the ground under each tree of its kind (OpenMap's crown floor): its
 * leaf layer at the plant's age (its last coverage key; leaves lie all
 * year, so the same at every season), on a square of LitterCells texels a
 * side in the plant's own frame, along its x and z, centred on the map's
 * centre: RGBA8, a texel's covered ground's colour (linear albedo,
 * sqrt-coded: code = 255 sqrt(albedo)) and how much of it is covered.
 */
export const LitterCells = 64;

/** The litter map's texel asked of Verdant (m): finer than the crown floor's, so a tree's litter keeps its shape there. */
export const LitterTexelM = 0.25;

export interface TreeLitter {
  /** LitterCells² × 4: R, G, B the colour (sqrt-coded linear albedo), A the share of the ground covered. */
  Texels: Uint8Array;
  /** The square's middle in the plant's frame (x, z), and half its side (m), at the tree's size 1. */
  Centre: [number, number];
  Half: number;
}

/** A tree's litter (TreeLitter) from Verdant's map, or null where it has none. */
export function LitterOf(map: LitterMap | undefined): TreeLitter | null {
  const layer = map?.leaves;
  if (!map || !layer || !layer.keyYears.length || map.size <= 0)
    return null;
  const { size, texelM, center, axisU, axisV } = map;
  const halfM = size * texelM / 2;
  // The square round the map in the plant's x and z (as big as the map turned on them).
  const half = halfM * Math.max(Math.abs(axisU[0]) + Math.abs(axisV[0]), Math.abs(axisU[2]) + Math.abs(axisV[2]));
  const cell = 2 * half / LitterCells;
  const plane = (layer.keyYears.length - 1) * size * size;
  const albedo = (code: number) => (code / 255) ** 2 * layer.albedoMax;
  const covered = new Float64Array(LitterCells * LitterCells), colour = new Float64Array(LitterCells * LitterCells * 3);
  const into = (t: number, o: number, share: number) => {
    const c = layer.coverage[plane + t] / 65535 * share;
    if (!(c > 0))
      return;
    covered[o] += c;
    for (let k = 0; k < 3; k++)
      colour[o * 3 + k] += albedo(layer.color[t * 4 + k]) * c;
  };
  if (texelM < cell) {
    // The map finer than the square's texels: each of its texels into the one its middle's in, by its area.
    const share = texelM * texelM / (cell * cell);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const a = (i + 0.5) * texelM - halfM, b = (j + 0.5) * texelM - halfM;
        const x = a * axisU[0] + b * axisV[0], z = a * axisU[2] + b * axisV[2];
        const ci = Math.floor((x + half) / cell), cj = Math.floor((z + half) / cell);
        if (ci >= 0 && cj >= 0 && ci < LitterCells && cj < LitterCells)
          into(j * size + i, cj * LitterCells + ci, share);
      }
  } else
    // Coarser: each of the square's texels from the map's texel its middle's in.
    for (let cj = 0; cj < LitterCells; cj++)
      for (let ci = 0; ci < LitterCells; ci++) {
        const x = (ci + 0.5) * cell - half, z = (cj + 0.5) * cell - half;
        const i = Math.floor((x * axisU[0] + z * axisU[2] + halfM) / texelM), j = Math.floor((x * axisV[0] + z * axisV[2] + halfM) / texelM);
        if (i >= 0 && j >= 0 && i < size && j < size)
          into(j * size + i, cj * LitterCells + ci, 1);
      }
  const texels = new Uint8Array(LitterCells * LitterCells * 4);
  for (let o = 0; o < covered.length; o++) {
    if (!(covered[o] > 0))
      continue;
    for (let k = 0; k < 3; k++)
      texels[o * 4 + k] = Math.round(255 * Math.sqrt(Math.min(1, colour[o * 3 + k] / covered[o])));
    texels[o * 4 + 3] = Math.round(255 * Math.min(1, covered[o]));
  }
  return { Texels: texels, Centre: [center[0], center[2]], Half: half };
}
