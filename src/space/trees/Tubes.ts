import type { TubeSet } from "../../verdant/package/Verdant";

/**
 * A tree's wood as Verdant's tubes (package/Verdant.d.ts TubeSet; its
 * docs/tubes.md), for the GPU to build, as Verdant's own viewer draws them
 * (its VS_TUBE): one instance a segment (two rings) or a tube's tip (a
 * dome, or a flat end), each vertex worked out from its ring and its side
 * (TubeVertexGLSL), with as many sides as the draw asks for. No mesh: what
 * is worked out here, once in the tree worker at the plant's age, is each
 * ring (as Verdant's viewer bakes each point before drawing): each tube
 * standing then, its points formed by then and its growing tip; at each a
 * centre, radius (swollen where the tube leaves its parent's bark: TubeSet's
 * junctionSwell), frame (the point's frame normal made square to the
 * tangent), look, and whether its cross-section is profiled (ribs, a pad,
 * buttresses: drawn by the shader, round it). A tube that leaves its
 * parent's bark has a seat too (the parent's axis and bark there), which
 * its first rings point to: the shader turns its surface into the bark's
 * there (tubeVertex's bark).
 */

/**
 * Texels (RGBA32F) a ring: centre and radius; frame normal and AO; tangent and colour (packed: TubeColour); profile (flags: ProfileFlags;
 * and 4 × how much of its ribs' depth it has, 0..255: none where it leaves its parent, all from 1.5 of its radius out),
 * how far along its tube, -1 for a root's (else the sway point that carries it in the wind + 1, see Wind.ts; 0: none), and its tube's seat's ring + 1 (0: none, or too far from it to matter).
 * A seat takes a ring's place among them: the parent's point there and its bark's radius; the parent's axis and the tube's base radius
 * (negative where the parent ends there: past its tip, the bark is round the tip); in its fourth texel, as a ring's, the sway point that carries the parent's point + 1.
 */
export const TubeTexels = 4;
/** Rings a row of the texture (TubeTexels × this texels wide: 2048, as wide as every WebGL 2 device takes). */
export const TubeRowRings = 512;
/** A tip instance's ring with this bit set has a round end (else flat). */
export const RoundTip = 0x80000000;
/** A ring's profile flags (its fourth texel's x): its tube is profiled (TubeSet.crossSection); and is a trunk (order 0: buttresses). */
const Profiled = 1, Trunk = 2;
/**
 * Side counts a tube may be drawn with (as Verdant's viewer's TUBE_SIDES).
 * 2: a ribbon, a strip as wide as the tube turned to face the eye, lit as
 * a round stem (as its viewer draws a tube a pixel or two across: a third
 * of the triangles of the fewest sides, and it looks the same that thin).
 */
export const TubeSides = [2, 3, 4, 6, 8, 12, 16, 24, 32, 48];
/** A tube narrower than this many pixels is drawn as a ribbon. */
export const RibbonPixels = 2;

/** A segment or tip: its ring (a tip's with RoundTip for a round end), its tube's order, where it is (its middle) and its radius; whether its tube is a root. */
export interface TubePiece { ring: number, order: number, at: number[], radius: number, root: boolean }

/** The rings' texture data, and the segments and tips. */
export interface TubeRings {
  Rings: Float32Array;
  Segments: TubePiece[];
  Tips: TubePiece[];
}

/** An sRGB colour (0..1 each) packed into a float (exact: under 2^24), as the shader unpacks it. */
const TubeColour = (c: number[]) => [0, 1, 2].reduce((v, k) => v * 256 + Math.round(Math.min(1, Math.max(0, c[k])) * 255), 0);

/**
 * The tubes of branch order `fromOrder` to `toOrder`, at the plant's age,
 * with the crop's weight `crop` (0..1: each point moved by its loadOffset
 * times it) and colours times `tint`. A tube's rings that are within
 * `tolerance` (metres) of where they'd be without them (centre and radius
 * on the way between the rings either side) are left out: its straight,
 * evenly tapering stretches drawn as one segment.
 */
export function DecodeTubes(set: TubeSet, crop: number, tint: number, tolerance = 0, fromOrder = 0, toOrder = Infinity, carrier?: Int32Array): TubeRings {
  const tv = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
  const pv = new DataView(set.points.buffer, set.points.byteOffset, set.points.byteLength);
  const pb = set.points;
  const pos = (j: number) => {
    const c = j * 16, p = [0, 1, 2].map((k) => set.positionMin[k] + pv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]);
    if (crop && set.loadOffset && set.loadOffsetMax)
      for (let k = 0; k < 3; k++)
        p[k] += Math.max(-1, set.loadOffset[j * 3 + k] / 32767) * set.loadOffsetMax * crop;
    return p;
  };
  const s8 = (b: number) => Math.max(-1, b / 127);
  const frameNormal = (j: number) => {
    const u = s8(pv.getInt8(j * 16 + 6)), v = s8(pv.getInt8(j * 16 + 7)), z = 1 - Math.abs(u) - Math.abs(v);
    return norm(z < 0 ? [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1), z] : [u, v, z]);
  };
  // (The set is the plant at its age: a radius a point.)
  const radius = (j: number) => pv.getUint16(j * 16 + 8, true) / 65535 * set.radiusMax;
  const stops = set.tintColors;
  const colour = (x: number) => {
    const s = Math.min(1, Math.max(0, x)) * (stops.length - 1), k = Math.min(Math.floor(s), stops.length - 2), u = s - k;
    return [0, 1, 2].map((a) => (stops[k][a] + (stops[k + 1][a] - stops[k][a]) * u) * tint);
  };
  const rings: number[] = [];
  const segments: TubePiece[] = [], tips: TubePiece[] = [];
  for (let i = 0; i < set.tubeCount; i++) {
    const b = i * 16, order = set.tubes[b + 14], flags = set.tubes[b + 15], capEnd = (flags >> 2) & 3;
    // (Its points drawn: none for a tube shed or not begun, which only a set with its growth holds.)
    const first = tv.getUint32(b, true), drawn = tv.getUint16(b + 4, true), last = first + drawn - 1, k = last;
    if (order < fromOrder || order > toOrder || drawn < 2)
      continue;
    const tangentAt = (j: number) => norm(sub(pos(Math.min(j + 1, last)), pos(j > first ? j - 1 : j)));
    const along: { c: number[], tan: number[], j: number }[] = [];
    for (let j = first; j <= last; j++)
      along.push({ c: pos(j), tan: tangentAt(j), j });
    if (along.length < 2)
      continue;
    // Where it leaves its parent's bark: the collar and the fillet into it
    // (TubeSet.junctionSwell; a root's rootJunctionSwell), over its first
    // points, if its base is at the parent's point (as Verdant's viewer).
    const root = (flags & 16) !== 0, swell = root ? set.rootJunctionSwell : set.junctionSwell;
    const parent = tv.getUint32(b + 6, true);
    let junction: { at: number[], axis: number[], atTip: boolean, bark: number, base: number, lean: number, point: number } | null = null;
    if (swell > 0 && parent !== 0xffffffff) {
      const pb16 = parent * 16, parentFirst = tv.getUint32(pb16, true), parentLast = parentFirst + tv.getUint16(pb16 + 4, true) - 1;
      const parentPoint = parentFirst + tv.getUint16(b + 10, true);
      const at = pos(parentPoint), rp = radius(parentPoint);
      if (Math.hypot(...sub(pos(first), at)) < rp * 0.75 + 1e-4) {
        const axis = norm(sub(pos(Math.min(parentPoint + 1, parentLast)), pos(parentPoint > parentFirst ? parentPoint - 1 : parentPoint)));
        junction = {
          at, axis, atTip: parentPoint === parentLast, point: parentPoint,
          // (The bark of a ribbed parent: its ribs' valleys, so the collar starts where the tube first shows.)
          bark: rp * (set.tubes[pb16 + 15] & 32 ? 1 - set.crossSection.ribDepth : 1),
          base: radius(first),
          // (A branch leaving along its parent swells less: its collar lies in the parent's wood.)
          lean: dot(norm(sub(pos(Math.min(first + 1, last)), pos(first))), axis),
        };
      }
    }
    // (From the parent's axis; past its tip, from the tip.)
    const fromAxis = (c: number[]) => {
      const q = sub(c, junction!.at), past = dot(q, junction!.axis), along = junction!.atTip ? Math.min(past, 0) : past;
      return Math.hypot(...sub(q, junction!.axis.map((v) => v * along)));
    };
    const profile = flags & 32 ? Profiled | (order === 0 ? Trunk : 0) : 0;
    const ribs: number[] = [], seated: boolean[] = [];
    const radii = along.map((g, q) => {
      let r = radius(g.j), ribsIn = 1, near = false;
      if (junction && Math.min(g.j, k) - first < 12) {
        const d = fromAxis(g.c), x = Math.min(1, Math.max(0, (d - junction.bark) / Math.max(1e-6, 1.5 * junction.base)));
        // (A fork swells no wider than its parent; within the parent, under its bark.)
        r = Math.min(r * (1 + swell * (1 - junction.lean ** 2) * (1 - x) ** 2), Math.max(r, 0.9 * junction.bark));
        if (d < junction.bark)
          r = Math.min(r, junction.bark * (0.7 + 0.2 * d / junction.bark));
        ribsIn = x * x * (3 - 2 * x);
        // (Its surface turns into the bark's within 1.2 of its base radius of it: tubeVertex.)
        near = d - 1.3 * r < junction.bark + 1.2 * junction.base;
      }
      ribs[q] = ribsIn;
      seated[q] = near;
      return r;
    });
    let seat = 0;
    if (junction && seated.some((near) => near)) {
      seat = rings.length / (TubeTexels * 4) + 1;
      rings.push(junction.at[0], junction.at[1], junction.at[2], junction.bark, junction.axis[0], junction.axis[1], junction.axis[2],
        Math.max(junction.base, 1e-5) * (junction.atTip ? -1 : 1), 0, 0, 0, 0, 0, 0, carrier ? carrier[junction.point] + 1 : 0, 0);
    }
    const firstRing = rings.length / (TubeTexels * 4);
    KeptRings(along.map((g) => g.c), radii, tolerance).forEach((q, kept) => {
      const g = along[q], r = radii[q];
      let n = frameNormal(g.j);
      n = sub(n, g.tan.map((v) => v * dot(n, g.tan)));
      n = dot(n, n) > 1e-8 ? norm(n) : norm(cross(g.tan, Math.abs(g.tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const c = g.j * 16;
      rings.push(g.c[0], g.c[1], g.c[2], r, n[0], n[1], n[2], pb[c + 10] / 255, g.tan[0], g.tan[1], g.tan[2], TubeColour(colour(pb[c + 11] / 255)),
        profile + 4 * Math.round(ribs[q] * 255), (g.j - first) / Math.max(1, last - first), root ? -1 : carrier ? carrier[g.j] + 1 : 0, seated[q] ? seat : 0);
      if (kept > 0) {
        const o = (firstRing + kept - 1) * TubeTexels * 4, p = [rings[o], rings[o + 1], rings[o + 2]];
        segments.push({ ring: firstRing + kept - 1, order, at: lerp(p, g.c, 0.5), radius: Math.max(r, rings[o + 3]), root });
      }
    });
    if (capEnd) {
      const tip = along[along.length - 1], last = rings.length / (TubeTexels * 4) - 1;
      tips.push({ ring: last | (capEnd === 2 ? RoundTip : 0), order, at: tip.c, radius: rings[last * TubeTexels * 4 + 3], root });
    }
  }
  // (Rows filled out to the texture's width.)
  const count = rings.length / (TubeTexels * 4), padded = new Float32Array(Math.max(1, Math.ceil(count / TubeRowRings)) * TubeRowRings * TubeTexels * 4);
  padded.set(rings);
  return { Rings: padded, Segments: segments, Tips: tips };
}

/**
 * Which of a tube's rings (centres and radii) to keep: the first and last,
 * and between them as few as leave every ring left out within `tolerance`
 * of the way between the kept ones either side (its centre and its radius,
 * at its distance along); all of them if `tolerance` is 0.
 */
function KeptRings(centres: number[][], radii: number[], tolerance: number) {
  const n = centres.length;
  if (!(tolerance > 0) || n < 3)
    return Array.from({ length: n }, (_, q) => q);
  const along = [0];
  for (let q = 1; q < n; q++)
    along.push(along[q - 1] + Math.hypot(...sub(centres[q], centres[q - 1])));
  const fits = (a: number, b: number) => {
    for (let q = a + 1; q < b; q++) {
      const u = along[b] > along[a] ? (along[q] - along[a]) / (along[b] - along[a]) : 0;
      if (Math.hypot(...sub(centres[q], lerp(centres[a], centres[b], u))) > tolerance || Math.abs(radii[q] - (radii[a] + (radii[b] - radii[a]) * u)) > tolerance)
        return false;
    }
    return true;
  };
  const kept = [0];
  for (let a = 0; a < n - 1;) {
    let b = a + 1;
    while (b + 1 < n && fits(a, b + 1))
      b++;
    kept.push(b);
    a = b;
  }
  return kept;
}

/** The fewest sides a profiled tube of `set` needs to show its ribs or buttresses (as Verdant's viewer), or 0. */
export function ProfileSides(set: TubeSet) {
  const cs = set.crossSection;
  const want = Math.max(cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, cs.buttressCount * 6);
  return want ? TubeSides.find((sides) => sides >= want) ?? 48 : 0;
}

/** The cross-section uniforms' values (u_crossSection: ribCount, ribDepth, buttressCount, buttressReach; u_pad: padWidth, padThickness, padRadius). */
export function CrossSection(set: TubeSet): { rib: [number, number, number, number], pad: [number, number, number] } {
  const cs = set.crossSection;
  return { rib: [cs.ribCount, cs.ribDepth, cs.buttressCount, cs.buttressReach], pad: [cs.padWidth, cs.padThickness, cs.padRadius] };
}

/** Bands up a tip's dome (TubeGrid) drawn with `sides`: a cone where it has few (a few pixels across), else a rounder dome. */
export const TipBands = (sides: number) => sides >= 8 ? 3 : 1;

/** A segment's triangles (two rings of `sides`: vertex ring × sides + side; `tipBands` 0), or a tip's (`tipBands` bands up its dome: u_tip). */
export function TubeGrid(sides: number, tipBands: number) {
  // (A ribbon: one strip, and no tip.)
  if (sides === 2)
    return Uint16Array.from(tipBands ? [] : [0, 1, 3, 0, 3, 2]);
  const indices: number[] = [];
  for (let ring = 0; ring < Math.max(1, tipBands); ring++)
    for (let i = 0; i < sides; i++) {
      const a = ring * sides, next = (i + 1) % sides;
      indices.push(a + i, a + next, a + sides + next, a + i, a + sides + next, a + sides + i);
    }
  return Uint16Array.from(indices);
}

/**
 * A tube's vertex in the tree's frame (tubeVertex), from its ring's texels
 * (u_rings: DecodeTubes' Rings) and gl_VertexID's ring and side (TubeGrid,
 * with u_sides; u_tip: a tip's dome's bands, 0 for a segment): the cross-section round, or a
 * profiled tube's ribs, pad or buttresses, as Verdant's viewer draws them
 * (its VS_TUBE; TubeSet.crossSection). `bark`: where the tube comes out of
 * its parent its surface turns into the parent's bark (TubeSet.junctionSwell):
 * the direction from the parent's axis there (the tree's frame), and how
 * far a surface's normal there is to be turned towards it (0: not at all),
 * for the programs that light the wood. `normal`: the smooth surface's, in
 * the tree's frame (a tube's taper isn't in it).
 */
export const TubeVertexGLSL = `
uniform highp sampler2D u_rings;
// A root's point (the tree's own frame) where it's drawn: each program that draws tubes says.
vec3 rootOnGround(vec3 p);
// The eye in the tree's own frame (for ribbons, u_sides 2): each program says too.
vec3 eyeInTree();
// What the sway point 'carrier' carries, moved by the wind (a point, and two directions): each program says (Wind.ts; WindStillGLSL for none).
void windPose(int carrier, inout vec3 p, inout vec3 a, inout vec3 b);
uniform int u_sides;
uniform int u_tip;
uniform vec4 u_crossSection;   // ribCount, ribDepth, buttressCount, buttressReach
uniform vec3 u_pad;            // padWidth, padThickness, padRadius
vec4 ringTexel(int ring, int k) { return texelFetch(u_rings, ivec2((ring % ${TubeRowRings}) * ${TubeTexels} + k, ring / ${TubeRowRings}), 0); }
// A ring's cross-section at the angle th round it: its radii along the
// ring's two axes (round, ribbed, a pad's, with a trunk's buttresses), and
// how dark the ribs' grooves are there.
vec2 tubeRadii(float th, float r, int profile, float height, float fade, out float shade) {
  float rx = r, ry = r;
  shade = 1.0;
  if ((profile & ${Profiled}) != 0) {
    if (u_crossSection.x > 0.0) {
      // (no ribs where too few sides to show them; they rise out of a round base where the tube leaves its parent)
      float depth = u_crossSection.y * fade * float(profile >> 2) / 255.0 * clamp((float(u_sides) - 2.0 * u_crossSection.x) / (2.0 * u_crossSection.x), 0.0, 1.0);
      rx = ry = r * (1.0 + depth * cos(th * u_crossSection.x));
      shade = 0.86 + 0.14 * cos(th * u_crossSection.x) * fade;
    } else if (u_pad.z > 0.0) {
      float padded = min(r, u_pad.z), excess = max(0.0, r - u_pad.z);
      rx = padded * u_pad.x + excess; ry = padded * u_pad.y + excess;
    }
    float buttress = (profile & ${Trunk}) != 0 && u_crossSection.z > 0.0 ? pow(max(0.0, 1.0 - height / 0.45), 1.8) * fade : 0.0;
    float bc = cos(th * u_crossSection.z);
    if (buttress > 0.002 && bc > 0.0) {
      float add = r * u_crossSection.w * buttress * pow(bc, 5.0);
      rx += add; ry += add;
    }
  }
  return vec2(rx, ry);
}
void tubeVertex(uint word, int vertex, out vec3 p, out vec3 normal, out vec3 colour, out float ao, out vec4 bark) {
  int along = vertex / u_sides, side = vertex - along * u_sides;
  int ring = int(word & 0x7fffffffu) + (u_tip > 0 ? 0 : along);
  vec4 t0 = ringTexel(ring, 0), t1 = ringTexel(ring, 1), t2 = ringTexel(ring, 2), t3 = ringTexel(ring, 3);
  vec3 tangent = t2.xyz, nf = t1.xyz, bf = cross(tangent, nf);
  float th = 6.28318530718 * float(side) / float(u_sides);
  float phi = u_tip > 0 ? float(along) / float(u_tip) * 1.57079632679 : 0.0;   // (up a tip's dome)
  int profile = int(t3.x);
  float shade, unused;
  vec2 radii = tubeRadii(th, t0.w, profile, t3.y, cos(phi), shade);
  float rx = radii.x, ry = radii.y;
  vec3 rim = nf * (cos(th) * rx) + bf * (sin(th) * ry);
  // The smooth surface's normal, which the ring's own shape gives (so the
  // segments either side of a ring agree on it): across how the
  // cross-section runs round the ring, and the ring's direction.
  const float step = 0.02;
  vec2 before = tubeRadii(th - step, t0.w, profile, t3.y, cos(phi), unused), after = tubeRadii(th + step, t0.w, profile, t3.y, cos(phi), unused);
  vec3 round = nf * (cos(th + step) * after.x - cos(th - step) * before.x) + bf * (sin(th + step) * after.y - sin(th - step) * before.y);
  normal = normalize(cross(round, tangent));
  bool dome = (word & ${RoundTip >>> 0}u) != 0u;
  if (u_tip > 0)
    normal = dome ? normalize(normal * cos(phi) + tangent * (sin(phi) / 0.65)) : along > 0 ? tangent : normal;
  p = u_tip > 0
    ? t0.xyz + tangent * (sin(phi) * max(rx, ry) * (dome ? 0.65 : 0.0)) + rim * max(1e-4, cos(phi))
    : t0.xyz + rim;
  if (u_sides == 2) {
    // A ribbon: across the tube as the eye sees it, its normals a round stem's.
    vec3 toEye = eyeInTree() - t0.xyz;
    vec3 across = normalize(cross(tangent, toEye)) * (side == 0 ? -1.0 : 1.0);
    p = t0.xyz + across * t0.w;
    normal = normalize(cross(across, tangent) * (side == 0 ? -1.0 : 1.0) + across * 0.8);
  }
  bark = vec4(0.0);
  // (In the wind: the ring's point as its carrier has it.)
  if (t3.z > 0.5) {
    vec3 none = vec3(0.0);
    windPose(int(t3.z) - 1, p, normal, none);
  }
  if (t3.w > 0.5 && u_tip == 0 && u_sides > 2) {
    vec4 seat = ringTexel(int(t3.w) - 1, 0), axis = ringTexel(int(t3.w) - 1, 1);
    // (The bark it leaves is where the wind has it: the parent's point's carrier.)
    float seatCarrier = ringTexel(int(t3.w) - 1, 3).z;
    if (seatCarrier > 0.5) {
      vec3 none = vec3(0.0);
      windPose(int(seatCarrier) - 1, seat.xyz, axis.xyz, none);
    }
    vec3 q = p - seat.xyz;
    float past = dot(q, axis.xyz);
    vec3 fromAxis = q - axis.xyz * (axis.w < 0.0 ? min(past, 0.0) : past);
    float away = length(fromAxis);
    bark = vec4(fromAxis / max(away, 1e-6), 0.85 * (1.0 - smoothstep(seat.w, seat.w + 1.2 * abs(axis.w), away)));
  }
  if (t3.z < -0.5)
    p = rootOnGround(p);
  uint packed = uint(t2.w);
  colour = vec3(float((packed >> 16) & 255u), float((packed >> 8) & 255u), float(packed & 255u)) / 255.0 * shade;
  ao = t1.w;
}
`;

/** TubeVertexGLSL's rootOnGround for a tree on level ground, as it was grown. */
export const RootsAsGrownGLSL = `vec3 rootOnGround(vec3 p) { return p; }
// (Pictures have no ribbons: TubeVertexGLSL's eyeInTree isn't read.)
vec3 eyeInTree() { return vec3(0.0, 0.0, 1e6); }
void windPose(int carrier, inout vec3 p, inout vec3 a, inout vec3 b) {}`;

/** The rings' texture (DecodeTubes' Rings: TubeVertexGLSL's u_rings). */
export function UploadRings(gl: WebGL2RenderingContext, rings: Float32Array) {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const width = TubeRowRings * TubeTexels, data = rings.length ? rings : new Float32Array(width * 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, data.length / (width * 4), 0, gl.RGBA, gl.FLOAT, data);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: number[], b: number[], u: number) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
function norm(a: number[]) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
