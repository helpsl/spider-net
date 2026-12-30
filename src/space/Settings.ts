/**
 * The game's settings, chosen on its page (see AttachSettings) and kept in
 * this browser (localStorage; if that's unavailable, for this visit only).
 */
export interface GameSettings {
  /**
   * Leaves' and blades' edges on the cut-out pictures (trees and grass
   * further off) smoothed by alpha to coverage, on a multisampled canvas.
   * Slower, especially on phones (see CutOut).
   */
  SmoothFoliage: boolean;
  /**
   * The trees' cut-out pictures drawn twice, depth first (see CutOut). Off:
   * once, discarding. Which is quicker depends on the GPU and on how many
   * pictures overlap: here to compare the two on a device.
   */
  FoliagePrepass: boolean;
  /**
   * Trees drawn as pictures further off (TreeCards), and their foliage as
   * pictures close up (NearTrees' clusters). Off: no pictures at all, every
   * tree within SolidNearDistance as Verdant grows it (its templates, drawn
   * for every tree of a kind at once: NearTrees' forest), to compare the
   * two on a device. Taken as the game loads (TreePictures: no pictures are made).
   */
  TreePictures: boolean;
  /**
   * The wind on the trees drawn whole (NearTrees' PoseWind). Off: they
   * stand still and no pose is made, to compare the two on a device.
   */
  TreeWind: boolean;
  /**
   * The limits on the trees' detail: the near trees' triangle cap
   * (NearTrees' WholeTriangles, by TreeDetail), leaves and twigs left out
   * with distance (LeafPrunePixels, TwigMinPixels and TwigBudget, the
   * finest twigs of whole trees only from inside them) and the limbs'
   * sides (six). Off: none of them, every leaf where it is three pixels
   * long and every twig as far as it shows, many times the triangles, for
   * a device that can draw them.
   */
  TreeBudget: boolean;
  /**
   * How finely the trees are grown (TreeDetailFactor): fewer branches and
   * leaves (each bigger, so the crowns stay as full) on Low, more on High.
   * Taken when the trees are grown, as the game loads. On Low the small
   * plants among the grass are drawn coarser too (HerbRenderer). Ultra:
   * more again, for a fast GPU.
   */
  TreeDetail: 'Low' | 'Normal' | 'High' | 'Ultra';
  /**
   * Within this many metres, trees are drawn in 3D rather than as pictures
   * (TreeCards): the nearest whole, every leaf and twig as Verdant grows
   * them, and the rest with their trunk and limbs in 3D and their foliage as
   * pictures (NearTrees). 0: none in 3D.
   */
  TreeDistance3D: number;
  /**
   * Each view of the near trees' leaf clusters' pictures, pixels square
   * (NearTrees' CellPixels: 25 views a cluster, so a picture keeps its
   * leaves in place from every side). Larger is sharper close up, and
   * takes four times the GPU memory for twice the size. Taken as the game
   * loads.
   */
  LeafPictureSize: number;
  /**
   * The near trees' leaf pictures kept compressed in the GPU's own format
   * (PictureCompress: about a quarter of the memory), once made: each
   * compressed on a worker and swapped in, drawn as made till then. Taken
   * as the game loads.
   */
  CompressLeafPictures: boolean;
  /**
   * The fallen leaves lying on the ground under the trees, as Verdant lays
   * them (its litter map: how much of the ground they cover and their
   * colour, PlantOutput.litterMap), on the terrain under each tree round
   * the player (OpenMap's crown floor). Off: the forest floor bare soil.
   * Taken as the game loads.
   */
  FallenLeaves: boolean;
  /**
   * The nearest trees are drawn whole (NearTrees: every leaf and twig as
   * Verdant grows them, each part of it at the detail its distance needs)
   * with the camera or the player within this many metres of their
   * bounds; the others' foliage as pictures.
   */
  WholeTreesWithin: number;
  /**
   * Of the other near trees, their clusters of leaves with the camera or
   * the player within this many metres of their reach are drawn in 3D as
   * a whole tree's are (NearTrees' near clusters), not as pictures; 0: none.
   */
  LeavesWithin: number;
  /**
   * The grass is 3D tussocks out to this many metres from the player
   * (GrassRenderer's tier), pictures beyond. Taken as the game loads.
   */
  GrassDistance: number;
}

/** How much of each tree's branches (Verdant's maxAxes) each TreeDetail grows, and its leaves' density (by the square root). */
export const TreeDetailFactor: Record<GameSettings['TreeDetail'], number> = { Low: 0.5, Normal: 1, High: 1.8, Ultra: 2.6 };

/**
 * Where a tree switches between its picture and 3D (see NearSwitch): each
 * at its own distance in the last fifth of Settings.TreeDistance3D.
 */
export function NearFade(): [number, number] {
  const distance = TreePictures ? Settings.TreeDistance3D : Math.max(Settings.TreeDistance3D, SolidNearDistance);
  return [distance * 0.8, distance];
}

/** With no pictures (Settings.TreePictures off), trees are drawn as NearTrees draws them (their wood as tubes) at least this far. */
export const SolidNearDistance = 250;

/**
 * Where they're kept. (Version 2: detailed trees became the default. The
 * first version kept every setting, chosen or not, so its switch for them,
 * DetailedTrees, is left behind; its other settings carry over. That switch
 * has since gone, TreeDistance3D 0 taking its place: dropped from both.)
 */
const StorageKey = 'space-game-settings-2';
const OldStorageKey = 'space-game-settings';
const Defaults: GameSettings = { SmoothFoliage: false, FoliagePrepass: true, TreePictures: true, TreeWind: true, TreeBudget: true, TreeDetail: 'Normal', TreeDistance3D: 40, LeafPictureSize: 64, CompressLeafPictures: true, FallenLeaves: true,
  WholeTreesWithin: 1.5, LeavesWithin: 10, GrassDistance: 12 };

function load(): GameSettings {
  try {
    // (Settings gone since: DetailedTrees; LeafLitter, the litter as instances, now FallenLeaves.)
    const old = JSON.parse(localStorage.getItem(OldStorageKey) ?? '{}') as Partial<GameSettings> & { DetailedTrees?: boolean, LeafLitter?: boolean };
    delete old.DetailedTrees;
    delete old.LeafLitter;
    const saved = JSON.parse(localStorage.getItem(StorageKey) ?? '{}') as Partial<GameSettings> & { DetailedTrees?: boolean, LeafLitter?: boolean };
    delete saved.DetailedTrees;
    delete saved.LeafLitter;
    return { ...Defaults, ...old, ...saved };
  } catch {
    return { ...Defaults };
  }
}

/** The settings now: read them when drawing (a change takes effect at once). */
export const Settings: GameSettings = load();

/** Settings.TreePictures as the game loaded. */
export const TreePictures = Settings.TreePictures;

/** Settings.FallenLeaves as the game loaded. */
export const FallenLeaves = Settings.FallenLeaves;

/** Changes a setting, and keeps it. */
export function ChangeSetting<K extends keyof GameSettings>(key: K, value: GameSettings[K]) {
  Settings[key] = value;
  try {
    localStorage.setItem(StorageKey, JSON.stringify(Settings));
  } catch {
    // (Not kept: private browsing, or storage off.)
  }
}
