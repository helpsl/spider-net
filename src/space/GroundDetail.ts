/**
 * The fine detail of the ground on the moon and the other bodies, finer
 * than their meshes: little craters, pebbles and grain, as a tiling texture
 * of the ground's slope, height and brightness. MoonRenderer samples it at
 * two sizes picked by distance and blends them, so there's detail at every
 * scale from centimetres underfoot to metres further off (the ground's
 * alike at every scale: the moon's craters are craters all the way down);
 * and, towards the sun, whether the ground nearby rises above it (pebbles'
 * and crater rims' shadows when the sun's low).
 */

/** Texels a side. */
const Size = 256;

/** The largest a tile is drawn, metres: anything further than this would use is the mesh's own. Patch texture origins wrap at twice it. */
export const LargestTile = 256;
export const TileWrap = 512;

// lowbias32 (as MoonSurface's).
function hash32(x: number) {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** A seeded stream of random numbers in [0, 1). */
function randoms(seed: number) {
  let h = hash32(seed);
  return () => (h = hash32(h + 0x9e3779b9)) / 4294967296;
}

/** Value noise tiling every `period` texels (a divisor of Size). */
function tilingNoise(x: number, y: number, period: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const at = (i: number, j: number) => hash32(((i % period + period) % period) + Math.imul(hash32(((j % period + period) % period) + seed), 0x27d4eb2d)) / 4294967296;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
  const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
  return a + (b - a) * sy;
}

/**
 * The texture: RG the ground's slope across and along (0.5 + slope / 4),
 * B its height (0.5 + texels / 64), A its brightness (0.5 + change / 2).
 * `volcanic`: ground made new by lava (Io's), not battered by impacts: no
 * craters, but flows' lobes overlapping, each a shade of its own, their
 * edges standing a little proud; fewer stones.
 */
export function CreateGroundDetailTexture(gl: WebGL2RenderingContext, volcanic = false) {
  const height = new Float32Array(Size * Size);
  const bright = new Float32Array(Size * Size);
  const wrap = (d: number) => d - Size * Math.round(d / Size);

  // Grain: rough at every size, a little over a hundredth as high as across (as MoonSurface's).
  for (let y = 0; y < Size; y++)
    for (let x = 0; x < Size; x++) {
      let h = 0;
      for (let period = 4, k = 0; period <= 64; period *= 2, k++) {
        const wavelength = Size / period;
        h += (tilingNoise(x / wavelength, y / wavelength, period, 31 + k) - 0.5) * 2 * 0.03 * wavelength;
      }
      // Dust grains, a texel or two: the ground's fine texture.
      h += (hash32(x + y * Size + 77) / 4294967296 - 0.5) * 0.35;
      height[y * Size + x] = h;
      bright[y * Size + x] = (tilingNoise(x / 16, y / 16, 16, 91) - 0.5) * 0.12;
    }

  const random = randoms(volcanic ? 4321 : 1234);
  // Lava flows: lobes, younger over older, each a flat sheet a few texels
  // thick with a rounded edge; ragged outlines; a shade of their own (fresh
  // dark, older coated in lighter sulphur).
  if (volcanic)
    for (let i = 0; i < 70; i++) {
      const cx = random() * Size, cy = random() * Size;
      const r = 8 + 40 * random() ** 2;
      const thick = 0.8 + 2.2 * random(), shade = (random() - 0.5) * 0.3;
      // (Flows run out long, mostly: a round one would read as a crater.)
      const stretch = 0.25 + 0.75 * random(), angle = random() * Math.PI;
      const ca = Math.cos(angle), sa = Math.sin(angle), seed = 200 + i;
      const reach = Math.ceil(r * 1.5);
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const x = ((Math.floor(cx) + dx) % Size + Size) % Size, y = ((Math.floor(cy) + dy) % Size + Size) % Size;
          const ox = wrap(x + 0.5 - cx), oy = wrap(y + 0.5 - cy);
          const u = (ox * ca + oy * sa) / stretch, v = -ox * sa + oy * ca;
          // (The outline ragged: the radius wanders with direction, at two sizes.)
          const a = Math.atan2(v, u) / (2 * Math.PI) + 0.5;
          const ragged = 1 + 0.6 * (tilingNoise(a * 6, 0.5, 6, seed) - 0.5) + 0.3 * (tilingNoise(a * 24, 0.5, 24, seed + 99) - 0.5);
          const t = Math.hypot(u, v) / (r * ragged);
          if (t >= 1)
            continue;
          const k = y * Size + x;
          // Flat on top, its edge rounding down over the outer tenth or so.
          const edge = Math.min(1, (1 - t) / 0.12);
          height[k] = Math.max(height[k], (height[k] > 0 ? height[k] * 0.5 : 0) + thick * Math.sqrt(edge));
          bright[k] = bright[k] * 0.4 + shade;
        }
    }
  // Craters: many small, few big, overlapping till the ground's saturated
  // with them, as the moon's is; the fresh ones deeper, ringed with brighter
  // ejecta.
  for (const [radius, count] of volcanic ? [] : [[40, 1], [24, 3], [14, 9], [8, 26], [5, 60], [3, 120]] as const)
    for (let i = 0; i < count; i++) {
      const cx = random() * Size, cy = random() * Size;
      const r = radius * (0.7 + 0.6 * random());
      const fresh = random() ** 3;
      const depth = r * (0.08 + 0.14 * fresh), rim = depth * 0.3;
      const reach = Math.ceil(r * 1.7);
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const x = ((Math.floor(cx) + dx) % Size + Size) % Size, y = ((Math.floor(cy) + dy) % Size + Size) % Size;
          const t = Math.hypot(wrap(x + 0.5 - cx), wrap(y + 0.5 - cy)) / r;
          if (t >= 1.6)
            continue;
          let h;
          if (t < 1)
            h = -depth * (1 - t * t) + rim * t ** 6;
          else {
            const out = (1.6 - t) / 0.6;
            h = rim * out * out * out;
          }
          height[y * Size + x] += h;
          if (t > 0.8 && t < 1.5)
            bright[y * Size + x] += 0.12 * fresh * (1 - Math.abs(t - 1.1) / 0.4);
        }
    }
  // Pebbles and stones: lumps standing up out of the dust, many tiny, few
  // big, each its own shape and shade: angular, a few flat faces cut into a
  // rounded lump, some sunk part way into the dust.
  for (let i = 0, stones = volcanic ? 140 : 420; i < stones; i++) {
    const cx = random() * Size, cy = random() * Size;
    const r = 0.6 + 6 * random() ** 4;
    const tall = r * (0.35 + 0.45 * random()), sunk = tall * 0.4 * random(), shade = (random() - 0.45) * 0.25;
    const stretch = 0.6 + 0.8 * random(), angle = random() * Math.PI;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    // Facets: planes through the lump, each shaving off what's above it.
    const facets: [number, number, number][] = [];
    for (let f = 0; f < 4; f++) {
      const a = random() * Math.PI * 2;
      facets.push([Math.cos(a), Math.sin(a), 0.5 + 0.6 * random()]);
    }
    const reach = Math.ceil(r * 1.8);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++) {
        const x = ((Math.floor(cx) + dx) % Size + Size) % Size, y = ((Math.floor(cy) + dy) % Size + Size) % Size;
        const ox = wrap(x + 0.5 - cx), oy = wrap(y + 0.5 - cy);
        const u = (ox * ca + oy * sa) / stretch, v = -ox * sa + oy * ca;
        const t = Math.hypot(u, v) / r;
        if (t >= 1)
          continue;
        let top = tall * Math.sqrt(1 - t * t);
        for (const [fx, fy, at] of facets)
          top = Math.min(top, tall * (1.4 - (u * fx + v * fy) / r / at) * 0.8);
        const k = y * Size + x;
        height[k] = Math.max(height[k], height[k] * 0.3 + top - sunk);
        if (top - sunk > 0)
          bright[k] += shade;
      }
  }

  const data = new Uint8Array(Size * Size * 4);
  const at = (x: number, y: number) => height[((y + Size) % Size) * Size + (x + Size) % Size];
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < Size; y++)
    for (let x = 0; x < Size; x++) {
      const k = y * Size + x;
      const sx = (at(x + 1, y) - at(x - 1, y)) / 2, sy = (at(x, y + 1) - at(x, y - 1)) / 2;
      data[k * 4] = byte(0.5 + sx / 4);
      data[k * 4 + 1] = byte(0.5 + sy / 4);
      data[k * 4 + 2] = byte(0.5 + height[k] / 64);
      data[k * 4 + 3] = byte(0.5 + bright[k] / 2);
    }
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, Size, Size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  // Looking along the ground, it's seen squashed: sharper there, where there's the means.
  const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
  if (anisotropic)
    gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

/**
 * GLSL: groundDetail(...) bends the normal `n` by the detail round `uv`
 * (metres across the ground, as the texture's laid on it), `distance` off
 * with `pixelAngle` radians a pixel, by `strength`; and says how much of
 * it's in the shadow of the detail nearby towards `toSun`, and how much
 * brighter or darker it is. Four reads: two sizes, here and towards the sun.
 */
export const GroundDetailGLSL = `
uniform sampler2D u_detail;
struct Detail { vec3 normal; float lit; float shade; };
Detail groundDetail(vec3 n, vec3 position, vec2 uv, float distance, float pixelAngle, vec3 toSun, float strength) {
  Detail d;
  d.normal = n; d.lit = 1.0; d.shade = 1.0;
  // The texture's sizes: its texels about two pixels at the nearer.
  float level = clamp(log2(max(distance * pixelAngle * ${Size}.0 * 2.0, 1e-6)), -3.0, ${Math.log2(LargestTile)}.0);
  float fade = strength * (1.0 - smoothstep(${Math.log2(LargestTile) - 1}.5, ${Math.log2(LargestTile)}.0, level));
  if (fade <= 0.0)
    return d;
  float base = floor(level), blend = level - base;
  float tileA = exp2(base), tileB = tileA * 2.0;
  // The ground's directions across and along the texture, from how both change across the screen.
  vec3 dp1 = dFdx(position), dp2 = dFdy(position);
  vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
  vec3 p2 = cross(dp2, n), p1 = cross(n, dp1);
  vec3 t = p2 * duv1.x + p1 * duv2.x, b = p2 * duv1.y + p1 * duv2.y;
  float scale = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
  t *= scale; b *= scale;
  vec4 a = textureGrad(u_detail, uv / tileA, duv1 / tileA, duv2 / tileA);
  vec4 c = textureGrad(u_detail, uv / tileB, duv1 / tileB, duv2 / tileB);
  vec2 slope = (mix(a.xy, c.xy, blend) - 0.5) * 4.0 * fade;
  d.normal = normalize(n - t * slope.x - b * slope.y);
  d.shade = 1.0 + (mix(a.w, c.w, blend) - 0.5) * 2.0 * fade;
  // Shadows: does the ground a few texels towards the sun rise above the sun's line from here?
  vec2 sunAcross = vec2(dot(toSun, t), dot(toSun, b));
  float across = length(sunAcross), up = dot(toSun, n);
  if (across > 1e-4 && up > -0.05) {
    vec2 step = sunAcross / across * (6.0 / ${Size}.0);
    float riseA = (textureGrad(u_detail, uv / tileA + step, duv1 / tileA, duv2 / tileA).z - a.z);
    float riseB = (textureGrad(u_detail, uv / tileB + step, duv1 / tileB, duv2 / tileB).z - c.z);
    // Heights are texels / 64; the step 6 texels: the sun's slope over it, in the same units.
    float sunRise = up / across * 6.0 / 64.0;
    float litA = clamp(0.5 + (sunRise - riseA) / 0.03, 0.0, 1.0);
    float litB = clamp(0.5 + (sunRise - riseB) / 0.03, 0.0, 1.0);
    d.lit = mix(1.0, mix(litA, litB, blend), fade);
  }
  return d;
}
`;
