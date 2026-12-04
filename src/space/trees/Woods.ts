import { TreeLine } from "../TerrainNoise";
/**
 * Where the woods are, in GLSL: shared by the tree cards (TreeCards: which
 * cells have a tree) and the terrain (shade on the forest floor under them),
 * so the two agree. On the terrain's chart (metres; see ChartGLSL).
 */
export const WoodsGLSL = `
float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}

// Value noise over the chart (metres), on cells 'size' across.
float woodsNoise(vec2 w, float size) {
  vec2 g = w / size, i = floor(g), f = g - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(cellHash(c, 41), cellHash(c + ivec2(1, 0), 41), f.x), mix(cellHash(c + ivec2(0, 1), 41), cellHash(c + ivec2(1, 1), 41), f.x), f.y);
}

// How wooded chart point w is (0 a clearing, 1 thick woods), wherever trees can grow.
float wooded(vec2 w) {
  return smoothstep(0.25, 0.42, woodsNoise(w, 160.0)) * (0.8 + 0.2 * smoothstep(0.3, 0.7, woodsNoise(w, 45.0)));
}

// Where trees can grow, by land height: from about 50 m above the sea up to
// the tree line, below the snow.
float forestLand(float land) {
  return smoothstep(45.0, 70.0, land) * (1.0 - smoothstep(${TreeLine.toFixed(1)} - 20.0, ${TreeLine.toFixed(1)}, land));
}
`;
