/**
 * The game's settings, chosen on its page (see AttachSettings) and kept in
 * this browser (localStorage; if that's unavailable, for this visit only).
 */
export interface GameSettings {
  /**
   * Trees close up drawn whole in 3D, every leaf and twig (as Verdant grows
   * them), instead of the trunk and limbs in 3D with the foliage as pictures
   * (NearTrees). On by default; off is lighter on the GPU.
   */
  DetailedTrees: boolean;
  /**
   * Leaves' and blades' edges on the cut-out pictures (trees and grass
   * further off) smoothed by alpha to coverage, on a multisampled canvas.
   * Slower, especially on phones (see CutOut).
   */
  SmoothFoliage: boolean;
}

/**
 * Where they're kept. (Version 2: detailed trees became the default. The
 * first version kept every setting, chosen or not, so its DetailedTrees is
 * left behind; its other settings carry over.)
 */
const StorageKey = 'space-game-settings-2';
const OldStorageKey = 'space-game-settings';
const Defaults: GameSettings = { DetailedTrees: true, SmoothFoliage: false };

function load(): GameSettings {
  try {
    const old = JSON.parse(localStorage.getItem(OldStorageKey) ?? '{}') as Partial<GameSettings>;
    delete old.DetailedTrees;
    const saved = JSON.parse(localStorage.getItem(StorageKey) ?? '{}') as Partial<GameSettings>;
    return { ...Defaults, ...old, ...saved };
  } catch {
    return { ...Defaults };
  }
}

/** The settings now: read them when drawing (a change takes effect at once). */
export const Settings: GameSettings = load();

/** Changes a setting, and keeps it. */
export function ChangeSetting<K extends keyof GameSettings>(key: K, value: GameSettings[K]) {
  Settings[key] = value;
  try {
    localStorage.setItem(StorageKey, JSON.stringify(Settings));
  } catch {
    // (Not kept: private browsing, or storage off.)
  }
}
