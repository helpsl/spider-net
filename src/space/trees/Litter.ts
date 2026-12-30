import type { LitterLayer, LitterMap } from "../../verdant/package/Verdant";

/**
 * What lies on the ground under a tree, from Verdant's litter map
 * (PlantOutput.litterMap: see HostOptions.litterMapTexelM), for the ground
 * under each tree of its kind (OpenMap's crown floor): each layer at the
 * plant's age (its last coverage key), on a square of LitterCells texels a
 * side in the plant's own frame, along its x and z, centred on the map's
 * centre.
 *
 * Its fallen leaves (Leaves; they lie all year): RGBA8, a texel's covered
 * ground's colour (linear albedo, sqrt-coded: code = 255 sqrt(albedo)) and
 * how much of it is covered. Its fallen fruit (Fruit), which lies only for
 * a while after it falls (FruitYears; 0: all year): R how much of the
 * ground it covers, G and B when in the year it fell there (as a point on
 * a circle, times the cover: 0.5 + 0.5 cover (cos, sin) of 2π the season;
 * so averaged over texels, as the picture's mipmaps are, it stays the
 * season most of it fell, whatever the year's turn); its colour the same
 * everywhere (FruitColour).
 */
export const LitterCells = 64;

/** The litter map's texel asked of Verdant (m): finer than the crown floor's, so a tree's litter keeps its shape there. */
export const LitterTexelM = 0.25;

export interface TreeLitter {
  /** LitterCells² × 4 each (see above); null: none of that. */
  Leaves: Uint8Array | null;
  Fruit: Uint8Array | null;
  /** The fruit's colour (linear albedo), and the years it lies from its fall (0: all year). */
  FruitColour: [number, number, number];
  FruitYears: number;
  /** The square's middle in the plant's frame (x, z), and half its side (m), at the tree's size 1. */
  Centre: [number, number];
  Half: number;
}

/** A tree's litter (TreeLitter) from Verdant's map, or null where it has none. */
export function LitterOf(map: LitterMap | undefined): TreeLitter | null {
  if (!map || map.size <= 0 || !(map.leaves?.keyYears.length || map.fruit?.keyYears.length))
    return null;
  const { size, texelM, axisU, axisV } = map;
  const halfM = size * texelM / 2;
  // The square round the map in the plant's x and z (as big as the map turned on them).
  const half = halfM * Math.max(Math.abs(axisU[0]) + Math.abs(axisV[0]), Math.abs(axisU[2]) + Math.abs(axisV[2]));
  const cell = 2 * half / LitterCells;
  /** Each of the square's texels' cover, colour times cover, and fall season's point on the circle times cover. */
  const resample = (layer: LitterLayer) => {
    const plane = (layer.keyYears.length - 1) * size * size;
    const covered = new Float64Array(LitterCells * LitterCells), colour = new Float64Array(LitterCells * LitterCells * 3), fall = new Float64Array(LitterCells * LitterCells * 2);
    const into = (t: number, o: number, share: number) => {
      const c = layer.coverage[plane + t] / 65535 * share;
      if (!(c > 0))
        return;
      covered[o] += c;
      for (let k = 0; k < 3; k++)
        colour[o * 3 + k] += (layer.color[t * 4 + k] / 255) ** 2 * layer.albedoMax * c;
      const angle = layer.fallSeason[t] / 256 * 2 * Math.PI;
      fall[o * 2] += Math.cos(angle) * c;
      fall[o * 2 + 1] += Math.sin(angle) * c;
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
    return { covered, colour, fall };
  };
  let leaves: Uint8Array | null = null, fruit: Uint8Array | null = null, fruitColour: [number, number, number] = [0, 0, 0];
  if (map.leaves?.keyYears.length) {
    const { covered, colour } = resample(map.leaves);
    leaves = new Uint8Array(LitterCells * LitterCells * 4);
    for (let o = 0; o < covered.length; o++) {
      if (!(covered[o] > 0))
        continue;
      for (let k = 0; k < 3; k++)
        leaves[o * 4 + k] = Math.round(255 * Math.sqrt(Math.min(1, colour[o * 3 + k] / covered[o])));
      leaves[o * 4 + 3] = Math.round(255 * Math.min(1, covered[o]));
    }
  }
  if (map.fruit?.keyYears.length) {
    const { covered, colour, fall } = resample(map.fruit);
    fruit = new Uint8Array(LitterCells * LitterCells * 4);
    let all = 0;
    const sum = [0, 0, 0];
    for (let o = 0; o < covered.length; o++) {
      all += covered[o];
      for (let k = 0; k < 3; k++)
        sum[k] += colour[o * 3 + k];
      const c = Math.min(1, covered[o]), scale = covered[o] > 0 ? c / covered[o] : 0;
      fruit[o * 4] = Math.round(255 * c);
      fruit[o * 4 + 1] = Math.round(255 * (0.5 + 0.5 * fall[o * 2] * scale));
      fruit[o * 4 + 2] = Math.round(255 * (0.5 + 0.5 * fall[o * 2 + 1] * scale));
    }
    if (all > 0)
      fruitColour = [sum[0] / all, sum[1] / all, sum[2] / all];
    else
      fruit = null;
  }
  if (!leaves && !fruit)
    return null;
  return { Leaves: leaves, Fruit: fruit, FruitColour: fruitColour, FruitYears: map.fruit?.seasonYears ?? 0, Centre: [map.center[0], map.center[2]], Half: half };
}
