import type { ParamsPatch } from "./package/Verdant";
import baobab from "./plants/baobab.json";
import birch from "./plants/birch.json";
import grass from "./plants/grass.json";
import oak from "./plants/oak.json";
import pine from "./plants/pine.json";
import spruce from "./plants/spruce.json";
import willow from "./plants/willow.json";

/**
 * The plants the site grows, each what differs from Verdant's defaults:
 * its repository's example presets of the release in package/ (Verdant's
 * package carries none), copied by scripts/update-verdant.ts. Each caller
 * puts its own settings on top (WithSettings).
 */
export const Plants = { baobab, birch, grass, oak, pine, spruce, willow } as unknown as Record<PlantName, ParamsPatch>;

export type PlantName = 'baobab' | 'birch' | 'grass' | 'oak' | 'pine' | 'spruce' | 'willow';
