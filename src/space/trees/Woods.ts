/**
 * Where the woods are, in WGSL: shared by the tree cards (TreeCards: which
 * cells have a tree) and the terrain (shade on the forest floor under them),
 * so the two agree. On the terrain's chart (metres; see ChartWGSL in Scene).
 */
export const WoodsWGSL = `
fn cellHash(c: vec2i, salt: i32) -> f32 {
  var h = (u32(c.x) * 0x27d4eb2du) ^ (u32(c.y) * 0x165667b1u) ^ (u32(salt) * 0x9e3779b9u);
  h ^= h >> 15u; h *= 0x85ebca6bu; h ^= h >> 13u; h *= 0xc2b2ae35u; h ^= h >> 16u;
  return f32(h) / 4294967296.0;
}

// Value noise over the chart (metres), on cells 'size' across.
fn woodsNoise(w: vec2f, size: f32) -> f32 {
  let g = w / size;
  let i = floor(g);
  var f = g - i;
  f = f * f * (3.0 - 2.0 * f);
  let c = vec2i(i);
  return mix(mix(cellHash(c, 41), cellHash(c + vec2i(1, 0), 41), f.x), mix(cellHash(c + vec2i(0, 1), 41), cellHash(c + vec2i(1, 1), 41), f.x), f.y);
}

// How wooded chart point w is (0 a clearing, 1 thick woods), wherever trees can grow.
fn wooded(w: vec2f) -> f32 {
  return smoothstep(0.25, 0.42, woodsNoise(w, 160.0)) * (0.8 + 0.2 * smoothstep(0.3, 0.7, woodsNoise(w, 45.0)));
}

// Where trees can grow, by land height: from about 50 m above the sea up to
// the tree line, below the snow.
fn forestLand(land: f32) -> f32 {
  return smoothstep(45.0, 70.0, land) * (1.0 - smoothstep(170.0, 190.0, land));
}
`;
