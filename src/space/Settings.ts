/**
 * The game's settings, chosen on its page (see AttachSettings) and kept in
 * this browser (localStorage; if that's unavailable, for this visit only).
 */
export interface GameSettings {
  /**
   * Trees close up drawn whole in 3D, every leaf and twig (as Verdant grows
   * them), instead of the trunk and limbs in 3D with the foliage as pictures
   * (NearTrees). Slower: for faster GPUs.
   */
  DetailedTrees: boolean;
  /**
   * Leaves' and blades' edges on the cut-out pictures (trees and grass
   * further off) smoothed by alpha to coverage, on a multisampled canvas.
   * Slower, especially on phones (see CutOut).
   */
  SmoothFoliage: boolean;
}

const StorageKey = 'space-game-settings';
const Defaults: GameSettings = { DetailedTrees: false, SmoothFoliage: false };

function load(): GameSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(StorageKey) ?? '{}') as Partial<GameSettings>;
    return { ...Defaults, ...saved };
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
