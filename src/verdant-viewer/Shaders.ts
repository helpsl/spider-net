import { WindSwing, WindSwingHz } from './WindMath';

export { WindDir, WindFactorMax, WindGust, WindMean, WindSwing, WindSwingHz } from './WindMath';
/**
 * The Verdant viewer's shaders (GLSL ES 3.00) and the constants they share with the code that feeds them.
 */

/** Every nth needle a needle template's levels keep; must match cpp/src/GrowerFoliagePass.cpp */
export const NeedleLodSteps = [1, 2, 4, 8, 16];
/** A leaf is drawn at the coarsest level whose rows are no more than this many pixels apart */
export const BladeLodPx = 4;
/** The shares a small leaf or needle shoot is pruned to: a half, a quarter, ... (Instances: pruning) */
export const PruneSteps = 3;
/**
 * A flower or fruit smaller than this on screen (Template.lodSize) is drawn at its second
 * level (a hull, a corolla cone); a fruit smaller than the second, as its octahedron
 */
export const HullLodPx = 12;
export const OctahedronLodPx = 4;

/** Leaves' colour over the year (PlantOutput.seasonKeys): spring, summer, autumn keys */
/**
 * What every lit pass shares in a frame (FrameBlock: one buffer for the view, one for the
 * sun's): the view, the season, the wind and the daylight (Sky.ts, already × the exposure).
 * std140; FrameData fills it in this order.
 */
export const FrameGlsl = `
  layout(std140) uniform Frame {
    highp mat4 uVP;
    highp mat4 uShadowVP;
    highp vec3 uEye; highp float uTime;
    highp vec3 uSunDir; highp float uWind;     // toward the sun
    highp vec3 uSunE; highp float uCrop;       // the sun's illuminance on a surface facing it; the crop's weight now (PlantOutput.cropLoad)
    highp vec3 uSunAt; highp float uSeason;    // the sun as the sky model takes it (at or above the horizon); the season drawn
    highp vec4 uSeasonKeys;
    highp vec3 uZenith; highp int uDebug;      // the zenith's luminance and chromaticity over Perez's value there
    highp vec3 uGroundL; highp float uFrameSpare0;   // the ground's radiance
    highp vec3 uShadowTexel; highp float uFrameSpare1;   // the sun's volume (SunVolume): on: 1; its layers
    highp vec3 uLightDir; highp float uFrameSpare2;
    highp vec3 uSH[9];                         // the sky's irradiance: Σ uSH[k] · Y_k(n)
    highp vec3 uPerez[5];                      // Perez's A..E, each for (Y, x, y)
    highp vec4 uSkyMin;                        // the sky's volume (SkyVolume): its low corner (m); w on: 1
    highp vec4 uSkySize;                       // its size (m); w a cell's width (m)
  };`;
/** FrameGlsl's binding point, and its size in floats. */
export const FrameBinding = 0;
export const FrameFloats = 16 * 2 + 4 * 9 + 4 * 9 + 4 * 5 + 4 * 2;

export const SeasonGlsl = `
  uniform float uKeys;                 // this mesh's colour keys (1..3)
  uniform float uVTime;                // 1: the mesh has per-vertex timelines (aTL)
  float ramp(float a, float b, float x) { return b > a ? clamp((x - a) / (b - a), 0.0, 1.0) : (x >= a ? 1.0 : 0.0); }
  // an organ's size at x from its timeline (InstanceSet.timeline): grows .x..y, goes .z..w
  float organSize(vec4 t, float x) { return x < t.z ? ramp(t.x, t.y, x) : 1.0 - ramp(t.z, t.w, x); }
  vec3 keyedColour(vec3 c1, vec3 c2, vec3 c3, float keys) {
    if (keys < 2.5) return c1;
    return uSeason < uSeasonKeys.z ? mix(c1, c2, ramp(uSeasonKeys.x, uSeasonKeys.y, uSeason)) : mix(c2, c3, ramp(uSeasonKeys.z, uSeasonKeys.w, uSeason));
  }
  vec3 keyedColour(vec3 c1, vec3 c2, vec3 c3) { return keyedColour(c1, c2, c3, uKeys); }`;
/** The sun's volume's texture unit (SunVolume; above those the passes bind). */
export const ShadowUnit = 12;
/** The sky's volume's texture unit (SkyVolume). */
export const SkyUnit = 18;
/** The bark maps' tables back from Gaussians (BarkGlsl's uBarkLut). */
export const BarkLutUnit = 19;
/** The sky's volume's cells along each axis. */
export const SkyCells = 64;
/**
 * Daylight (Sky.ts), already × the exposure: the picture's linear value is radiance ×
 * exposure, so these give it directly. The sky's radiance (Preetham's), its irradiance on a
 * surface (spherical harmonics) and the ground's (a level plane's below), the sun's visibility
 * through its volume (SunVolume) and the sky's (SkyVolume), and the picture's encoding:
 * clipped at 1 (a linear sensor's response) and sRGB.
 */
export const LightGlsl = `
  uniform highp sampler3D uShadow, uSkyVis;
  const float PI = 3.14159265358979;
  vec3 skyIrradiance(vec3 n) {
    vec3 e = uSH[0] * 0.282095 + (uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x) * 0.488603
      + (uSH[4] * (n.x * n.y) + uSH[5] * (n.y * n.z) + uSH[7] * (n.x * n.z)) * 1.092548
      + uSH[6] * (0.315392 * (3.0 * n.z * n.z - 1.0)) + uSH[8] * (0.546274 * (n.x * n.x - n.y * n.y));
    return max(e, vec3(0.0));
  }
  // a level plane below of radiance g: its irradiance on a surface facing n (its view factor)
  vec3 groundIrradiance(vec3 n, vec3 g) { return PI * g * (0.5 - 0.5 * n.y); }
  // sky and open ground
  vec3 irradiance(vec3 n) { return skyIrradiance(n) + groundIrradiance(n, uGroundL); }
  vec3 perez(float cosTheta, float gamma) {
    return (1.0 + uPerez[0] * exp(uPerez[1] / max(cosTheta, 0.01))) * (1.0 + uPerez[2] * exp(uPerez[3] * gamma) + uPerez[4] * cos(gamma) * cos(gamma));
  }
  vec3 skyRadiance(vec3 d) {
    if (d.y <= 0.0) return uGroundL;
    vec3 Yxy = uZenith * perez(d.y, acos(clamp(dot(d, uSunAt), -1.0, 1.0)));
    vec3 XYZ = vec3(Yxy.y / Yxy.z * Yxy.x, Yxy.x, (1.0 - Yxy.y - Yxy.z) / Yxy.z * Yxy.x);
    return max(mat3(3.2406, -0.9689, 0.0557, -1.5372, 1.8758, -0.204, -0.4986, 0.0415, 1.057) * XYZ, vec3(0.0));
  }
  // the sun seen from p, its face toward the sun nLit (SunVolume): the light left a layer
  // toward the sun from p's depth along its rays (what p's own layer holds is p's surface
  // itself as much as what is before it), between the layers' boundaries (uShadowTexel: on,
  // layers)
  float sunVisibility(vec3 p, vec3 nLit) {
    if (uShadowTexel.x < 0.5) return 1.0;
    vec4 s = uShadowVP * vec4(p, 1.0);
    vec3 c = s.xyz * 0.5 + 0.5;
    if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) return 1.0;
    float n = uShadowTexel.y;
    return texture(uShadow, vec3(c.xy, (clamp(c.z * n - 1.0, 0.0, n) + 0.5) / (n + 1.0))).r;
  }
  // the share of an even sky's light on a surface at p facing n that the plant leaves it
  // (SkyVolume: each facing's along ±x, ±y, ±z, blended by n², as an ambient cube), read a
  // cell out from the surface into the air beside it; 1 outside the volume
  float skyVisibility(vec3 p, vec3 n) {
    if (uSkyMin.w < 0.5) return 1.0;
    vec3 c = (p + n * uSkySize.w - uSkyMin.xyz) / uSkySize.xyz;
    if (any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) return 1.0;
    const float N = ${SkyCells}.0;
    float z = clamp(c.z * N, 0.5, N - 0.5);
    vec4 a = texture(uSkyVis, vec3(c.xy, z / (2.0 * N + 1.0))), b = texture(uSkyVis, vec3(c.xy, (z + N + 1.0) / (2.0 * N + 1.0)));
    vec3 q = n * n;
    return q.x * (n.x > 0.0 ? a.r : a.g) + q.z * (n.z > 0.0 ? a.b : a.a) + q.y * (n.y > 0.0 ? b.r : 1.0);
  }
  // the ground's radiance under p: the open ground's (uGroundL) as the plant shades it there
  vec3 groundBelow(vec3 p) {
    vec3 g = vec3(p.x, 0.0, p.z), up = vec3(0.0, 1.0, 0.0), sun = uSunE * max(uSunDir.y, 0.0), sky = skyIrradiance(up);
    return uGroundL * (sun * sunVisibility(g, up) + sky * skyVisibility(g, up)) / max(sun + sky, vec3(1e-6));
  }
  // a linear sensor's response, clipped, encoded sRGB
  vec3 encode(vec3 v) {
    v = clamp(v, 0.0, 1.0);
    return mix(v * 12.92, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), v));
  }`;

/**
 * The sky behind the plant, and the soil's surface (y = 0) under it: each pixel's ray, the
 * sky's radiance and the sun's disc above the horizon; below, the ground it meets, lit as
 * the plant is (the sun through its volume, and the sky), at its own depth so the plant's roots
 * stay under it.
 */
export const VsSky = `#version 300 es
  out vec2 vNdc;
  void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vNdc = p; gl_Position = vec4(p, 1.0, 1.0); }`;
export const FsSky = `#version 300 es
  precision highp float;
  in vec2 vNdc;
  ${FrameGlsl}
  uniform mat4 uInvVP;
  uniform vec3 uSunDisc;                // the sun's radiance across its disc
  uniform float uSunCos;                // the cosine of its angular radius
  uniform vec3 uGroundAlbedo;
  uniform float uGround;                // 1: the soil's surface is drawn
  out vec4 oCol;
  ${LightGlsl}
  void main() {
    vec4 far = uInvVP * vec4(vNdc, 1.0, 1.0);
    vec3 d = normalize(far.xyz / far.w - uEye);
    vec3 L;
    gl_FragDepth = 1.0;
    if (d.y < 0.0 && uGround > 0.5 && uEye.y > 0.0) {
      // the ground as FsMain lights a rough, level surface (roughness 0.9)
      vec3 p = uEye + d * (-uEye.y / d.y), n = vec3(0.0, 1.0, 0.0), V = -d;
      vec4 c = uVP * vec4(p, 1.0);
      gl_FragDepth = clamp(c.z / c.w * 0.5 + 0.5, 0.0, 1.0);
      vec3 rhoD = max(uGroundAlbedo - 0.04, vec3(0.0)) / 0.96;
      float open = skyVisibility(p, n);
      L = rhoD / PI * (uSunE * (max(uSunDir.y, 0.0) * sunVisibility(p, n)) + skyIrradiance(n) * open);
      float NoV = max(V.y, 1e-3);
      vec4 r4 = 0.9 * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
      vec2 ab = vec2(-1.04, 1.04) * (min(r4.x * r4.x, exp2(-9.28 * NoV)) * r4.x + r4.y) + r4.zw;
      L += skyIrradiance(n) * open / PI * (0.04 * ab.x + ab.y);
    } else {
      L = skyRadiance(d);
      if (dot(d, uSunDir) > uSunCos && d.y > 0.0) L += uSunDisc;
    }
    oCol = vec4(encode(L), 1.0);
  }`;

/**
 * Still water over the plant's site (state.waterLevel), drawn over what is drawn under it
 * (VsSky's triangle; each pixel's ray to the plane, at the plane's depth). A level
 * dielectric, n = 1.33: Fresnel's reflectance of the sky and the sun's disc, and the rest
 * let in, lost along the ray's path to the bed (y = 0) by the water's attenuation, and the
 * light the water body sends back up (its reflectance under the surface). The attenuation
 * and that reflectance are a pond's with algae and dissolved matter (diffuse attenuation
 * about 1 .. 2 per metre, least in the green; reflectance about 0.01 .. 0.03), not clear
 * water's. Blended into the encoded picture (the transmitted part over it), not its linear
 * radiance: close where little is let through.
 */
export const FsWater = `#version 300 es
  precision highp float;
  in vec2 vNdc;
  ${FrameGlsl}
  uniform mat4 uInvVP;
  uniform vec3 uSunDisc;
  uniform float uSunCos;
  uniform float uWaterY;
  out vec4 oCol;
  ${LightGlsl}
  const vec3 ATTENUATION = vec3(2.0, 1.2, 1.6);       // per metre (red, green, blue)
  const vec3 BODY_REFLECTANCE = vec3(0.015, 0.03, 0.02);
  void main() {
    vec4 far = uInvVP * vec4(vNdc, 1.0, 1.0);
    vec3 d = normalize(far.xyz / far.w - uEye);
    if (uEye.y <= uWaterY || d.y >= -1e-4) discard;
    vec3 p = uEye + d * ((uWaterY - uEye.y) / d.y);
    vec4 c = uVP * vec4(p, 1.0);
    gl_FragDepth = clamp(c.z / c.w * 0.5 + 0.5, 0.0, 1.0);
    float cosI = -d.y;
    float F = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);     // Schlick, ((1.33 - 1) / (1.33 + 1))^2
    vec3 r = reflect(d, vec3(0.0, 1.0, 0.0));
    vec3 Lr = skyRadiance(r);
    if (dot(r, uSunDir) > uSunCos) Lr += uSunDisc;
    // in the water: the ray's path to the bed, bent toward the vertical (Snell)
    float cosT = sqrt(1.0 - (1.0 - cosI * cosI) / (1.33 * 1.33));
    vec3 T = exp(-ATTENUATION * (uWaterY / cosT));
    vec3 E = uSunE * max(uSunDir.y, 0.0) * sunVisibility(p, vec3(0.0, 1.0, 0.0)) + irradiance(vec3(0.0, 1.0, 0.0));
    vec3 Lb = BODY_REFLECTANCE / PI * E * (1.0 - T);
    vec3 src = F * Lr + (1.0 - F) * Lb;
    float keep = (1.0 - F) * dot(T, vec3(0.2126, 0.7152, 0.0722));
    oCol = vec4(encode(src), 1.0 - keep);
  }`;

export const TubeTexW = 2048;   // texels a row in the tube textures (VsTube, UploadTubes)
/** The units the wind's result is bound to for the frame (WindTubes): each point's bend, packed; and the points at rest. */
export const WindUnit = 13, WindUnitRest = 14;
const WindGlsl = `
  uniform highp usampler2D uWindBent;    // each tube point bent (WindTubes): its rotation and its move from rest, in halves (zeros: none)
  uniform highp sampler2D uWindRest;     // the points at rest (the bake's places)
  vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  void windAt(ivec2 c, out vec4 R, out vec3 d) {
    uvec4 p = texelFetch(uWindBent, c, 0);
    R = vec4(unpackHalf2x16(p.x), unpackHalf2x16(p.y));
    float l = dot(R, R);
    R = l > 0.25 ? R * inversesqrt(l) : vec4(0.0, 0.0, 0.0, 1.0);
    d = vec3(unpackHalf2x16(p.z), unpackHalf2x16(p.w).x);
  }
`;
/**
 * Hairs (Material.hairs) drawn as shells: the surface drawn again, moved out along its normal
 * on the side the eye sees (a sheet's hairs on either face). uShell: x this shell's height over
 * their length (0: the surface itself), y their length (m), z the view's pixels a radian, w the
 * shells drawn. Where the hairs are under 1.5 pixels long the shell sinks back to the surface
 * and fades (none under 0.75): flat on it, it fails the depth test before it is shaded.
 */
/** The most shells a material's hairs are drawn in (as many as their length's pixels, the nearest's). */
export const HairShells = 8;
export const ShellGlsl = `
  uniform vec4 uShell;
  out vec3 vHair;                      // the place on the surface (m) its strands stand from, fixed to it
  out float vShellFade;                // the shell's share drawn: its hairs' length on screen
  void shellAt(inout vec3 p, vec3 wn) {
    vShellFade = 1.0;
    if (uShell.x <= 0.0) return;
    vec3 toEye = uEye - p; float dist = max(1e-6, length(toEye));
    vShellFade = smoothstep(0.75, 1.5, uShell.y / dist * uShell.z);
    p += (dot(wn, toEye) < 0.0 ? -wn : wn) * (uShell.x * uShell.y * vShellFade);
  }
  // whether a shell draws none of a part lying within reach (m) of c: its hairs nowhere 0.75
  // pixels long, so all its vertices leave together (and no triangle of it is drawn)
  bool shellBeyond(vec3 c, float reach) { return uShell.x > 0.0 && uShell.y * uShell.z < 0.75 * (length(uEye - c) - reach); }
`;

export const VsMain = `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aNorm;
  layout(location=2) in vec4 aUVOA;    // uv, order, AO
  layout(location=3) in vec3 aCol;
  layout(location=4) in vec3 aWind;
  layout(location=5) in vec4 aTL;      // per-vertex timeline (leaves: when they fall; stalks)
  layout(location=6) in vec3 aCol2;
  layout(location=15) in vec3 aCol3;
  layout(location=7) in vec3 aOrigin;  // growth origin (a stalk's site)
  layout(location=8) in vec3 aLoad;    // its move under the full crop (MeshStream.loadOffset; 0 when absent)
  layout(location=9) in vec3 aRate;    // a linear organ set's rate (LinearOrganSet; 0 when absent)
  layout(location=10) in uint aAttach; // the tube point it moves with (MeshStream.attachPoint); none: 0xffffffff
  ${FrameGlsl}
  ${WindGlsl}
  uniform float uOrigin;
  uniform float uRateX;                // a linear organ set's x - 1 (0 for other meshes)
  ${SeasonGlsl}
  out vec3 vN, vC, vW, vP;
  out float vOrd, vAO;
  out vec2 vUV;                        // the texture's place (MeshStream.uv; a blade: across, along its lamina)
  flat out float vRipe;                // a mesh with timelines: grown to full size; else ripe
  ${ShellGlsl}
  void main() {
    float size = uVTime > 0.5 ? organSize(aTL, uSeason) : 1.0;
    vRipe = uVTime > 0.5 ? ramp(aTL.x, aTL.y, uSeason) : 1.0;
    if (size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vN = vec3(0.0); vC = vec3(0.0); vW = vec3(0.0); vP = vec3(0.0); vOrd = 0.0; vAO = 0.0; return; }
    vec3 p0 = aPos + aRate * uRateX;
    vec3 p = (uOrigin > 0.5 ? aOrigin + (p0 - aOrigin) * size : p0) + aLoad * uCrop;
    vec3 wn = aNorm;
    // carried by its tube point as the wind bends the wood (WindTubes), then its own sway
    if (aAttach != 0xffffffffu) {
      ivec2 c = ivec2(int(aAttach % ${TubeTexW}u), int(aAttach / ${TubeTexW}u));
      vec4 R; vec3 d;
      windAt(c, R, d);
      vec3 rest = texelFetch(uWindRest, c, 0).xyz;
      p = rest + d + qrot(R, p - rest);
      wn = qrot(R, wn);
    }
    float sway = aWind.x * uWind;
    float flut = aWind.y * uWind;
    p.x += sin(uTime * 1.7 + aWind.z + p.y * 0.08) * sway * 0.22 + sin(uTime * 5.2 + aWind.z * 2.0) * flut * 0.03;
    p.z += cos(uTime * 1.3 + aWind.z * 1.4) * sway * 0.16;
    vHair = p0;
    shellAt(p, normalize(wn));
    gl_Position = uVP * vec4(p, 1.0);
    vP = p;
    vN = normalize(wn); vC = keyedColour(aCol, aCol2, aCol3); vW = aWind; vOrd = aUVOA.z; vAO = aUVOA.w; vUV = aUVOA.xy;
  }`;

/** The instances' texture's width in texels (InstanceTexels: an instance is 2 or 3 of them). Its rows run on
 * through the layers of a texture array, as many rows a layer as the device's texture size allows. */
export const InstTexW = 2048;
/** Its texture unit. */
export const InstUnit = 11;
/** The instances' second texture (InstBatch.tex2: the rows past InstBatch.split). */
export const InstUnit2 = 17;
/**
 * The most bytes one instances' texture holds: a plant with more has its rows in two (a
 * device fails one allocation of 1 GiB or so: SwiftShader's limit, and many drivers').
 */
export const InstTexBytes = 512 << 20;
/** The leaves' vein texture's unit (PlantMaterials.images; FsMain's uVein). */
export const VeinUnit = 15;
/** The leaves' underside texture's unit (Material.underside; FsMain's uUnder). */
export const UndersideUnit = 16;
/** The leaf cards' masks (LeafCards.mask, packed in the layers of CardMaskTexture; FsMainOf(inst)'s and FsInstShadow's uCardMask): free in the instance passes (7: the tube pass binds only 2D there). */
export const CardUnit = 7;
/** The fruit skin's pattern and relief, and the petals' pattern (PlantMaterials.fruitSkin, petals; FsMain's uSkin, uSkinN, uPetal): units the tube pass uses for its bark's, free in the others. */
export const SkinUnit = 8, SkinNormalUnit = 9, PetalUnit = 10;
/** An instanced template's u is kept over this (a corolla tube's u runs round it to its lobe count, up to 60). */
export const UScale = 64;
/** The draw table's binding point (InstanceDraws), and its vec4s an entry. */
export const DrawsBinding = 1;
export const DrawVec4s = 15;

/**
 * Instances (InstanceSet, quantised), every set of a material in one multi-draw (or a run of
 * bare draws where there is none): the template's level from the plant's atlas, the
 * instance from the instances' texture (its record, then its bend or years and its
 * times, then its crop move where it has one), the set's and the level's ranges from the
 * draw's entry of the table (uD, DrawVec4s each: InstanceDraws). Decoded with those
 * ranges, the template vertex bent (a flower's or fruit's droop) and placed by the
 * instance's turn and scale; the rest matches VsMain. `cap`: the table's entries.
 */
export const VsInstOf = (cap: number, multi: boolean) => `#version 300 es
  ${multi ? '#extension GL_ANGLE_multi_draw : require' : ''}
  precision highp float; precision highp int; precision highp usampler2D;
  // the template's level (TemplateMesh), integers normalised and decoded with its ranges
  layout(location=0) in vec3 aPos;     // unorm16 x 3 over uTplMin + uTplRange
  layout(location=1) in vec2 aNorm;    // snorm8 x 2, octahedral
  layout(location=2) in float aAO;     // unorm8
  layout(location=3) in vec3 aCol;     // unorm8 x 3, the square root of the colour over uTplColMax
  layout(location=4) in vec3 aWind;    // unorm8 x 3; the flutter (y) over uTplFlutter
  layout(location=5) in vec4 aTL;      // per-vertex timeline (a cluster's leaves): codes as iTime over uTplTMin + uTplTRange
  layout(location=6) in vec3 aCol2;    // a keyed colour's second key (summer; a fruit's ripe)
  layout(location=15) in vec3 aCol3;   // its third (autumn)
  layout(location=7) in vec2 aUV;      // unorm16 x 2: its uv, u over UScale (MeshStream.uv), clamped to 0 .. 1
  // the instance (InstanceSet's streams)
  vec3 iPos;                           // unorm16 x 3 over uPosMin + uPosRange
  float iScale;                        // float16
  vec4 iQuat;                          // snorm16 x 4
  vec4 iMisc;                          // unorm8: AO, colour, sway, flutter
  vec4 iPhOrd;                         // bytes: phase (unorm16, low byte first), order x 20, 0
  vec4 iBend;                          // bytes: direction (int8 x 2), curvature (unorm16); or its years (uLifeMode 1)
  vec3 iLoad;                          // snorm16 x 3 (x uLoadMax); 0 when absent
  vec3 iTurn;                          // its turn under the full crop (InstanceSet.loadTurn): axis x angle, snorm16 x 3 (x uTurnMax); 0 when absent
  vec4 iTime;                          // unorm8 x 4 over uTMin + uTRange; 0 when absent
  uint iAttach;                        // the tube point it moves with (InstanceSet.attachPoint); none: 0xffffffff
  ${FrameGlsl}
  uniform highp usampler2DArray uInst, uInst2;   // the instances (InstanceTexels): the rows before uInstSplit, and the rest
  uniform int uInstRows, uInstSplit;   // the rows a layer, and in the first
  layout(std140) uniform Draws { highp vec4 uD[${cap * DrawVec4s}]; };
  uniform int uDrawBase;               // the draw's entry (with a multi-draw: its first's)
  // the draw's entry
  float uKind;                         // the instances' timelines: 0 none, 1 organ, 2 fruit (by season)
  vec3 uPosMin, uPosRange;             // the set's ranges (InstanceSet)
  vec2 uColRange, uPhRange;
  float uSwayMax, uNormalUp, uBendMax, uLoadMax, uTurnMax;
  float uPigmentMax;                   // InstanceSet.pigmentMax: byte 23's scale (0: none)
  vec4 uTMin, uTRange;
  float uTStream;                      // 1: per-instance times (iTime), 0: the set's (uTMin)
  vec3 uTplMin, uTplRange;             // the level's ranges (TemplateMesh)
  vec2 uTplFlutter;                    // (least, range)
  float uTplColMax;
  vec4 uTplTMin, uTplTRange;
  float uDrawKeys, uDrawVTime;
  float uRipeNod;                      // radians a fruit tilts by when ripe (InstanceSet.ripeNod)
  float uSizeAtSet;                    // a fruit's size as it sets (InstanceSet.sizeAtSet)
  float uCardLayer;                    // a card level's mask layer (TemplatePart.cards); -1: not a card
  vec4 times(vec4 unorm, vec4 lo, vec4 range) {   // codes 0 always (-2), 255 never (3), 1..254 over the ranges
    vec4 tc = floor(unorm * 255.0 + 0.5);
    return mix(mix(lo + (tc - 1.0) / 253.0 * range, vec4(-2.0), step(tc, vec4(0.5))), vec4(3.0), step(vec4(254.5), tc));
  }
  vec3 templateNormal(vec2 e) {
    vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
    float under = max(-n.z, 0.0);
    n.xy -= sign(n.xy) * under;
    return normalize(n);
  }
  vec3 templateColour(vec3 c) { return c * c * uTplColMax; }
  // growth playback (InstanceSet.life): at growth time uGrow (years) an instance shows from
  // it appears until it is gone. uLifeMode 1: both in iBend's slot (a set with no bend:
  // unorm16 x 2 over uLifeMax, 65535 never gone); 2: appear only, in the record's spare
  // byte 23 (iPhOrd.w, x uLifeMax / 255: flowers and fruit that bend). uLeafScale: the
  // leaves' size for the age; uGrowIn (years): a twig cluster grows in over this;
  // uSwellUntil (years, 0: off): InstanceSet.swells
  uniform float uGrow;
  float uLifeMode, uLifeMax, uLeafScale, uGrowIn, uSwellUntil;
  // the view's frustum (ViewFrustum: apex, axes, half angles' cosines and sines) and the
  // instances' bound (its radius a unit of scale, and what is added; under 0: none): an
  // instance out of view, sent because its level was picked for a wider view, costs no more
  uniform vec3 uCullO, uCullF, uCullR, uCullU; uniform vec4 uCullC; vec2 uCullBound;
  float swelling(float at, float appear) { float s = clamp((at - appear) / max(1e-6, uSwellUntil - appear), 0.0, 1.0); return s * s * (3.0 - 2.0 * s); }
  ${WindGlsl}
  ${SeasonGlsl}
  out vec3 vN, vC, vW, vP;
  out float vOrd, vAO;
  out vec2 vUV;                        // the texture's place (MeshStream.uv; a blade: across, along its lamina)
  ${ShellGlsl}
  flat out float vNormalUp;
  flat out float vCard;                // the card's mask layer (uCardLayer); -1: not a card
  flat out float vRipe;                // a fruit's ripeness (0 for others)
  uvec4 texel(int t) {
    int row = t / ${InstTexW}, x = t % ${InstTexW};
    if (row < uInstSplit) return texelFetch(uInst, ivec3(x, row % uInstRows, row / uInstRows), 0);
    row -= uInstSplit;
    return texelFetch(uInst2, ivec3(x, row % uInstRows, row / uInstRows), 0);
  }
  vec4 bytes(uint w) { return vec4(float(w & 255u), float((w >> 8) & 255u), float((w >> 16) & 255u), float(w >> 24)); }
  void entry() {
    int e = (uDrawBase + ${multi ? 'gl_DrawID' : '0'}) * ${DrawVec4s};
    vec4 d0 = uD[e], d1 = uD[e + 1], d2 = uD[e + 2], d5 = uD[e + 5], d6 = uD[e + 6], d7 = uD[e + 7], d8 = uD[e + 8], d11 = uD[e + 11], d12 = uD[e + 12];
    uPosMin = d0.xyz; uSwayMax = d0.w; uPosRange = d1.xyz; uNormalUp = d1.w;
    uColRange = d2.xy; uPhRange = d2.zw; uTMin = uD[e + 3]; uTRange = uD[e + 4];
    uBendMax = d5.x; uLoadMax = d5.y; uTStream = d5.z; uLifeMode = d5.w;
    uLifeMax = d6.x; uLeafScale = d6.y; uGrowIn = d6.z; uSwellUntil = d6.w;
    uTplMin = d7.xyz; uTplColMax = d7.w; uTplRange = d8.xyz; uDrawVTime = d8.w;
    uTplTMin = uD[e + 9]; uTplTRange = uD[e + 10];
    uTplFlutter = d11.xy; uKind = d11.z; uDrawKeys = d11.w;
    uCullBound = d12.xy;
    uRipeNod = uD[e + 13].x; uSizeAtSet = uD[e + 13].y; uPigmentMax = uD[e + 13].z; uCardLayer = uD[e + 13].w;
    uTurnMax = uD[e + 14].x;
    // the instance: its record (24 bytes), its bend or years and its times, its crop move
    int packed = int(d12.w), stride = packed & 3, attachIn = packed >> 2, t = int(d12.z) + gl_InstanceID * stride;
    uvec4 a = texel(t), b = texel(t + 1);
    iPos = vec3(unpackUnorm2x16(a.x), float(a.y & 65535u) / 65535.0);
    iScale = unpackHalf2x16(a.y >> 16).x;
    iQuat = vec4(unpackSnorm2x16(a.z), unpackSnorm2x16(a.w));
    iMisc = bytes(b.x) / 255.0;
    iPhOrd = bytes(b.y);
    iBend = uLifeMode > 0.5 && uLifeMode < 1.5 ? vec4(float(b.z & 65535u), float(b.z >> 16), 0.0, 1.0) : bytes(b.z);
    iTime = bytes(b.w) / 255.0;
    iLoad = vec3(0.0); iTurn = vec3(0.0); iAttach = attachIn == 1 ? b.w : attachIn == 2 ? b.z : 0xffffffffu;
    if (stride > 2) { uvec4 c = texel(t + 2); iLoad = vec3(unpackSnorm2x16(c.x), unpackSnorm2x16(c.y).x); iTurn = vec3(unpackSnorm2x16(c.y).y, unpackSnorm2x16(c.w)) * uTurnMax; if (attachIn == 3) iAttach = c.z; }
  }
  void main() {
    entry();
    vNormalUp = uNormalUp; vCard = uCardLayer; vRipe = 0.0;
    if (uCullBound.x >= 0.0) {
      vec3 d = uPosMin + iPos * uPosRange + iLoad * (uLoadMax * uCrop) - uCullO;
      float r = iScale * uCullBound.x + uCullBound.y, z = dot(d, uCullF);
      if (z < -r || abs(dot(d, uCullR)) * uCullC.z - z * uCullC.w > r || abs(dot(d, uCullU)) * uCullC.x - z * uCullC.y > r) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vN = vec3(0.0); vC = vec3(0.0); vW = vec3(0.0); vP = vec3(0.0); vOrd = 0.0; vAO = 0.0; return;
      }
    }
    // a flower's or fruit's size and ripeness now (InstanceSet.timeline)
    vec4 tl = uTStream > 0.5 ? times(iTime, uTMin, uTRange) : uTMin;
    float size = 1.0, ripe = 0.0, appear = 0.0, gone = 1e9;
    if (uLifeMode > 1.5) appear = iPhOrd.w / 255.0 * uLifeMax;
    else if (uLifeMode > 0.5) { appear = iBend.x / 65534.0 * uLifeMax; gone = iBend.y > 65534.5 ? 1e9 : iBend.y / 65534.0 * uLifeMax; }
    if (uLifeMode > 0.5 && (appear > uGrow || gone <= uGrow)) size = 0.0;
    else if (uKind > 1.5) { size = uSeason >= tl.w || uSeason < tl.x ? 0.0 : mix(uSizeAtSet, 1.0, ramp(tl.x, tl.y, uSeason)); ripe = ramp(tl.y, tl.z, uSeason); }
    else if (uKind > 0.5) size = organSize(tl, uSeason);
    vRipe = ripe;
    if (uDrawVTime > 0.5) size *= organSize(times(aTL, uTplTMin, uTplTRange), uSeason) > 0.0 ? 1.0 : 0.0;
    size *= uLeafScale;
    if (uGrowIn > 0.0) size *= clamp((uGrow - appear) / uGrowIn, 0.15, 1.0);
    if (uSwellUntil > 0.0) { float now = swelling(uGrow, appear); size *= now < 0.05 ? 0.0 : now / max(1e-6, swelling(uLifeMax, appear)); }
    // (an instance out of its hairs' reach: its shells not drawn; half a metre for wind and load)
    if (size <= 0.0 || shellBeyond(uPosMin + iPos * uPosRange, iScale * size * max(length(uTplMin), length(uTplMin + uTplRange)) + 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vN = vec3(0.0); vC = vec3(0.0); vW = vec3(0.0); vP = vec3(0.0); vOrd = 0.0; vAO = 0.0; return; }
    vec3 tp = uTplMin + aPos * uTplRange, tn = templateNormal(aNorm);
    vec3 q = tp, n = tn;
    float th = uLifeMode > 0.5 && uLifeMode < 1.5 ? 0.0 : (iBend.z + iBend.w * 256.0) / 65535.0 * uBendMax;
    if (th > 1e-6) {
      vec2 b = vec2(iBend.x > 127.5 ? iBend.x - 256.0 : iBend.x, iBend.y > 127.5 ? iBend.y - 256.0 : iBend.y) / 127.0;
      float ph = th * tp.z, c = cos(ph), s = sin(ph);
      float h = dot(tp.xy, b), nh = dot(tn.xy, b);
      vec2 r = tp.xy - h * b, nr = tn.xy - nh * b;
      q = vec3(r + ((1.0 - c) / th + h * c) * b, s / th - h * s);
      n = vec3(nr + (tn.z * s + nh * c) * b, tn.z * c - nh * s);
    }
    if (uKind > 1.5 && uRipeNod > 0.0) {   // +Z toward +Y about its origin, by its ripeness
      float a = ripe * uRipeNod, c = cos(a), s = sin(a);
      q = vec3(q.x, q.y * c + q.z * s, q.z * c - q.y * s);
      n = vec3(n.x, n.y * c + n.z * s, n.z * c - n.y * s);
    }
    vec4 qt = normalize(iQuat);
    // a flower's or fruit's turn under the crop (InstanceSet.loadTurn: the wood's that carries
    // it, about its position, by the crop's weight; PlantOutput.cropLoad)
    float ta = length(iTurn) * uCrop;
    if (ta > 1e-6) {
      vec4 r = vec4(normalize(iTurn) * sin(0.5 * ta), cos(0.5 * ta));   // (q' = r q)
      qt = normalize(vec4(r.w * qt.xyz + qt.w * r.xyz + cross(r.xyz, qt.xyz), r.w * qt.w - dot(r.xyz, qt.xyz)));
    }
    vec3 p = uPosMin + iPos * uPosRange + iLoad * (uLoadMax * uCrop) + qrot(qt, q) * (iScale * size);
    vec3 wn = normalize(qrot(qt, n));
    // carried by its tube point as the wind bends the wood (WindTubes), then its own sway
    if (iAttach != 0xffffffffu) {
      ivec2 c = ivec2(int(iAttach % ${TubeTexW}u), int(iAttach / ${TubeTexW}u));
      vec4 R; vec3 d;
      windAt(c, R, d);
      vec3 rest = texelFetch(uWindRest, c, 0).xyz;
      p = rest + d + qrot(R, p - rest);
      wn = qrot(R, wn);
    }
    float phase = uPhRange.x + (iPhOrd.x + iPhOrd.y * 256.0) / 65535.0 * (uPhRange.y - uPhRange.x);
    vec3 w = vec3(iMisc.z * uSwayMax, min(iMisc.w + uTplFlutter.x + aWind.y * uTplFlutter.y, 1.0), phase);
    float sway = w.x * uWind;
    float flut = w.y * uWind;
    p.x += sin(uTime * 1.7 + w.z + p.y * 0.08) * sway * 0.22 + sin(uTime * 5.2 + w.z * 2.0) * flut * 0.03;
    p.z += cos(uTime * 1.3 + w.z * 1.4) * sway * 0.16;
    shellAt(p, normalize(wn));
    vHair = q * (iScale * size);
    gl_Position = uVP * vec4(p, 1.0);
    vP = p;
    vec3 col = uKind > 1.5 ? mix(templateColour(aCol), templateColour(aCol2), ripe) : keyedColour(templateColour(aCol), templateColour(aCol2), templateColour(aCol3), uDrawKeys);
    if (uPigmentMax > 0.0) {
      // its own pigment (byte 23, snorm8): colour x (colour / its greatest channel)^e
      float most = max(col.r, max(col.g, col.b)), e = max((iPhOrd.w > 127.5 ? iPhOrd.w - 256.0 : iPhOrd.w) / 127.0, -1.0) * uPigmentMax;
      if (most > 1e-4) col *= pow(max(col / most, vec3(1e-3)), vec3(e));
    }
    vN = wn; vC = clamp(col * mix(uColRange.x, uColRange.y, iMisc.y), 0.0, 1.0); vW = w; vOrd = iPhOrd.z / 20.0; vAO = iMisc.x * aAO; vUV = vec2(aUV.x * ${UScale.toFixed(1)}, aUV.y);
  }`;

export const RibFadeReach = 2.5;   // (base radii of a branch, along its parent)
/**
 * Tubes (PlantOutput.tubes, TubeSet) drawn from their points with no mesh. Points and
 * tubes are integer textures (the 16-byte records as they come); a segment (two points
 * of a tube) is one instance, its vertex id a ring (0, 1) and a side; a tube's tip is
 * one instance of a dome (rings 0..3). What changes with the growth time and the crop
 * is baked a point (FsTubeBake: place, radius, AO), and what each tube is drawn as is
 * picked a tube (FsTubeSel: its sides, the points a segment spans, its tip, its points
 * now): VsTube reads both, and hides an instance whose tube was not picked for its draw.
 * The wind bends the points (WindTubes) before the rings are made of them. The helpers
 * that read a point (VsTube, FsTubeBake):
 */
/**
 * An instance set's level pick (PickStart): a point an instance, its level for the view
 * recorded by transform feedback, as SortStep picks it (the same rules; this one in
 * single precision). Levels past the set's: its pruned ones, then not drawn.
 */
export const VsInstPick = `#version 300 es
  precision highp float; precision highp int;
  layout(location=0) in vec4 aPlace;       // an instance: its place, its scale
  layout(location=1) in float aShare;      // frac(index × golden ratio): which of a share it is among
  uniform vec3 uEye, uFo, uFf, uFr, uFu;   // the eye; the frustum's apex and axes (CullFrustum)
  uniform vec4 uFc;                        // and its half angles' cosines and sines
  uniform float uCull, uPx, uReach, uGive, uPrunePx, uLodSize, uNeedleWidth, uPerScale;
  uniform int uPrunes, uLast, uLevels, uReal, uKind, uHave;   // uKind 0 hull, 1 rows, 2 needles; uHave: a bit a level there
  uniform float uRows[8];
  flat out uint vLevel;
  const int PS = ${PruneSteps};
  const float NS[5] = float[5](${NeedleLodSteps.map(v => v.toFixed(1)).join(', ')});
  bool have(int L) { return ((uHave >> L) & 1) != 0; }
  void main() {
    vec3 p = aPlace.xyz; float sc = aPlace.w, dist = max(0.05, distance(p, uEye)), r = sc * uReach + uGive;
    vec3 d = p - uFo; float z = dot(d, uFf);
    int L = 0;
    if (uCull > 0.5 && (z < -r || abs(dot(d, uFr)) * uFc.z - z * uFc.w > r || abs(dot(d, uFu)) * uFc.x - z * uFc.y > r))
      L = uPrunes == 0 ? uLast : aShare < exp2(-float(PS)) ? uReal + uLast * PS + PS - 1 : uLevels;
    else {
      int q = 0;
      if (uPrunes != 0) {
        float share = pow(sc * uReach / dist * uPx / uPrunePx, 2.0);
        for (int i = 0; i < PS; i++) if (share < exp2(-float(i + 1))) q = i + 1;
      }
      float grow = pow(1.41421356237, float(q));
      if (q > 0 && aShare >= exp2(-float(q))) L = uLevels;
      else {
        if (uKind == 0) {
          float px = sc * uLodSize / dist * uPx;
          if (have(2) && px < ${OctahedronLodPx.toFixed(1)}) L = 2;
          else if (have(1) && px < ${HullLodPx.toFixed(1)}) L = 1;
        } else if (uKind == 1) {
          float px = sc * grow * (uPerScale > 0.5 ? uLodSize : 1.0) / dist * uPx;
          L = uReal - 1;
          for (int i = 0; i < 8; i++) if (L > 0 && (!have(L) || uRows[L] * ${BladeLodPx.toFixed(1)} < px)) L--;
        } else {
          float px = uNeedleWidth * grow * (uPerScale > 0.5 ? sc : 1.0) / dist * uPx;
          for (int i = 0; i < 4; i++) { if (L < uReal - 1 && px * NS[L] < 1.0) L++; else break; }
          for (int i = 0; i < 4; i++) if (L > 0 && !have(L)) L--;
        }
        if (q > 0) L = uReal + L * PS + q - 1;
      }
    }
    vLevel = uint(L);
    gl_Position = vec4(0.0);
  }`;
export const FsNone = `#version 300 es
  precision mediump float;
  void main() {}`;
/** The leaf cards' alpha test (PlantMaterials.leafCards: alphaMode MASK): a card is drawn where its mask covers alphaCutoff of a texel. */
const CardTestGlsl = `flat in float vCard;
  uniform highp sampler2DArray uCardMask;   // the cards' masks, packed in layers (CardMaskTexture)
  uniform float uCardCut;                   // Material.alphaCutoff
  void cardTest(vec2 uv) { if (vCard >= 0.0 && texture(uCardMask, vec3(uv, vCard)).a < uCardCut) discard; }
  // a card's leaves' normal (the mask's RGB: along +u, -v, out of the card)
  vec3 cardNormal(vec2 uv) { return texture(uCardMask, vec3(uv, vCard)).xyz * 2.0 - 1.0; }`;
/** The instances' shadow: nothing drawn but depth, with the cards' alpha test. */
export const FsInstShadow = `#version 300 es
  precision mediump float;
  in vec2 vUV;
  ${CardTestGlsl}
  void main() { cardTest(vUV); }`;

/**
 * The wind bending the tubes' points (WindTubes), a vertex a point, by transform feedback:
 * the point's own bend from its tube's base (WindFit's cubic in its tube's factor over the
 * fit's reach), then, carried (not held from its base to it), the base's move: the frame
 * of the tube it is borne by (on the CPU), after that tube's own bend where it is borne.
 */
export const VsTubeWind = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2D;
  uniform sampler2D uBakeA;                 // the points now (FsTubeBake): at rest, and radius
  uniform sampler2D uInfo;                  // a point's tube + 1 (negative: not carried; 0: no point)
  uniform sampler2D uTubeW;                 // a tube's parent's frame's slot (-1: none), the point it is borne at, its frequency's multiple, its phase
  uniform sampler2D uFrameR, uFrameT;       // a bearing tube's frame: rotation; move, and its factor
  uniform sampler2D uC0, uC1, uC2, uC3, uC4, uC5;   // a point's cubic: its rotation vector's coefficients, its move's
  uniform float uReach, uPush, uSteady, uFreqStep;
  uniform vec2 uCycle;                      // the cycles of the least frequency: whole 256ths, and the rest
  uniform bool uOwnOnly;                    // (the report's try: the parent's bend left out)
  uniform bool uBare;                       // (the report's try: nothing read, the output written)
  flat out uvec4 oW;                        // its rotation, and its move from rest, in halves (WindGlsl's windAt)
  const int TW = ${TubeTexW};
  ivec2 at(int i) { return ivec2(i % TW, i / TW); }
  vec4 qmul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
  vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  vec4 qexp(vec3 w) { float a = length(w); return a < 1e-9 ? vec4(0.5 * w, 1.0) : vec4(w * (sin(0.5 * a) / a), cos(0.5 * a)); }
  void own(int i, float b, vec3 rest, out vec4 R, out vec3 x) {
    ivec2 c = at(i);
    float s = b / uReach;
    vec3 w = s * (texelFetch(uC0, c, 0).xyz + s * (texelFetch(uC1, c, 0).xyz + s * texelFetch(uC2, c, 0).xyz));
    vec3 d = s * (texelFetch(uC3, c, 0).xyz + s * (texelFetch(uC4, c, 0).xyz + s * texelFetch(uC5, c, 0).xyz));
    R = qexp(w);
    x = rest + d;
  }
  void main() {
    int i = gl_VertexID;
    if (uBare) { oW = uvec4(i, floatBitsToUint(uPush), floatBitsToUint(uSteady), 0u); return; }
    ivec2 c = at(i);
    vec4 rest = texelFetch(uBakeA, c, 0);
    float info = texelFetch(uInfo, c, 0).r;
    if (info == 0.0) { oW = uvec4(0u); return; }
    vec4 tw = texelFetch(uTubeW, at(int(abs(info)) - 1), 0);
    // its tube's factor: the pressure times a steady push that gusts, and its swing
    float f = tw.z * uFreqStep, fs = f / ${WindSwingHz.toFixed(4)};
    float cyc = fract(fract(tw.z * uCycle.x) + tw.z * uCycle.y);
    float b = uPush * (uSteady + ${WindSwing.toFixed(4)} / (1.0 + fs * fs) * sin(6.28318530718 * cyc + tw.w));
    vec4 R; vec3 x;
    own(i, b, rest.xyz, R, x);
    if (info > 0.0 && tw.x >= 0.0 && !uOwnOnly) {
      ivec2 sl = at(int(tw.x));
      int q = int(tw.y);
      vec4 FR = texelFetch(uFrameR, sl, 0), FT = texelFetch(uFrameT, sl, 0);
      vec3 rq = texelFetch(uBakeA, at(q), 0).xyz, xq;
      vec4 Rq;
      own(q, FT.w, rq, Rq, xq);
      vec3 T = xq - qrot(Rq, rq);
      if (texelFetch(uInfo, at(q), 0).r > 0.0) { T = qrot(FR, T) + FT.xyz; Rq = qmul(FR, Rq); }
      x = qrot(Rq, x) + T;
      R = qmul(Rq, R);
    }
    vec3 d = x - rest.xyz;
    oW = uvec4(packHalf2x16(R.xy), packHalf2x16(R.zw), packHalf2x16(d.xy), packHalf2x16(vec2(d.z, 0.0)));
  }`;

export const TubeFuncs = `
  uniform usampler2D uPts;                 // point records
  const int TW = ${TubeTexW};
  ivec2 at(uint i) { return ivec2(int(i % uint(TW)), int(i / uint(TW))); }
  uvec4 P(uint i) { return texelFetch(uPts, at(i), 0); }
  float s8(uint b) { return max(-1.0, float(int(b) - (b > 127u ? 256 : 0)) / 127.0); }
`;
export const VsTube = `#version 300 es
  precision highp float; precision highp int;
  precision highp usampler2D; precision highp isampler2D; precision highp sampler2D;
  layout(location=0) in uvec2 iSeg;        // a segment: its first point, its tube; a tip: its tube, and 1 for a round start's dome (its first point's, facing back)
  uniform usampler2D uTubes;               // tube records
  uniform usampler2D uSel;                 // a tube: its class + 1 (0: not drawn), the points its segments span, its tip (0, 1), its points now (FsTubeSel)
  uniform usampler2D uBorne;               // a ribbed tube's point near a branch's base: the branch's tube + 1
  uniform sampler2D uBakeA, uBakeB;        // baked (FsTubeBake): position and radius; AO and the lobes grown in
  uniform sampler2D uLen;                  // each point's length along its tube from the tube's base (m), and its bark's place along it (a fork's shoot's running on from its parent's)
  uniform int uSides, uTip, uClass, uCone, uRings;
  uniform float uJunction, uRootJunction;  // TubeSet.junctionSwell, rootJunctionSwell
  uniform vec4 uRib;                       // TubeSet.crossSection: ribCount, ribDepth, buttressCount, buttressReach
  uniform vec3 uPad;                       // and padWidth, padThickness, padRadius
  uniform vec3 uCorner;                    // and cornerRounding, cornerRoundRadius (a tube's corners: its record's byte 12)
  uniform vec4 uFlute;                     // and old wood's: fluteCount, fluteDepth, fluteTwist, lumpDepth
  uniform vec4 uOld;                       // lumpLength, lobeMax, oldWoodRadius
  uniform usampler2D uShed;                // a point's lobes of limbs shed (TubeGrowth.shedLobes): the lobes, their times
  uniform vec3 uShedT;                     // the growth time shown, the age, 1 with shed lobes
  uniform vec3 uTint[4];
  uniform vec2 uDieDown;                   // tubes.dieDown, or a span past the year's end
  ${WindGlsl}
  ${FrameGlsl}
  uniform float uThin;  // the thinnest a tube is drawn, in radians at the eye (TUBE_THIN_PX)
  out vec3 vN, vC, vW, vP;
  out float vOrd, vAO;
  out float vGroove;                       // a groove's floor's share of the sky (oldWood's), in vAO too
  out vec4 vBark;                          // for the bark's pattern (BARK_GLSL)
  out vec4 vBarkP;                         // and its parent's, at a joint: the place in the parent's space
  out vec4 vJoint;                         // at a joint: how far out of the parent's bark (0 at it, 1 the collar's end and beyond), the crotch side, its base radius, how squarely it faces out from the parent's axis
  ${TubeFuncs}
  float bLen(uint i) { return texelFetch(uLen, at(i), 0).x; }
  float bBark(uint i) { return texelFetch(uLen, at(i), 0).y; }
  vec3 bPos(uint i) { vec4 R; vec3 d; windAt(at(i), R, d); return texelFetch(uBakeA, at(i), 0).xyz + d; }   // (bent by the wind, WindTubes)
  float bRadius(uint i) { return texelFetch(uBakeA, at(i), 0).w; }
  float bAO(uint i) { return texelFetch(uBakeB, at(i), 0).x; }
  vec3 frameNormal(uint i) {   // octahedral
    uvec4 a = P(i);
    float u = s8((a.y >> 16) & 0xffu), v = s8(a.y >> 24), z = 1.0 - abs(u) - abs(v);
    vec3 n = z < 0.0 ? vec3((1.0 - abs(v)) * (u < 0.0 ? -1.0 : 1.0), (1.0 - abs(u)) * (v < 0.0 ? -1.0 : 1.0), z) : vec3(u, v, z);
    vec4 R; vec3 d;
    windAt(at(i), R, d);
    return normalize(qrot(R, n));
  }
  vec3 tintColour(float x) { float s = clamp(x, 0.0, 1.0) * 3.0; int k = min(int(s), 2); return mix(uTint[k], uTint[k + 1], s - float(k)); }
  // a point's colour by its tint, a green stem's turned dead over tubes.dieDown
  vec3 barkTint(float tint) {
    vec3 stem = tintColour(tint);
    if (tint > 0.34 && tint < 0.995) stem = mix(stem, uTint[0], smoothstep(uDieDown.x, uDieDown.y, uSeason));
    return stem;
  }
  // how far a point is from a parent's axis at its seat (past the parent's tip, from the tip)
  float seatDistance(vec3 v, vec3 seat, vec3 axis, bool atTip) { vec3 q = v - seat; float past = dot(q, axis); return length(q - axis * (atTip ? min(past, 0.0) : past)); }
  void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vN = vec3(0.0); vC = vec3(0.0); vW = vec3(0.0); vP = vec3(0.0); vOrd = 0.0; vAO = 0.0; vBark = vec4(0.0); vBarkP = vec4(0.0); vJoint = vec4(1.0, 0.0, 0.0, 0.0); }
  // a polygonal stem's radius at th (TubeSet.crossSection: N corners on r, rounded, rounding off
  // as it thickens) and its slope round
  vec2 cornered(float r, float th, float N) {
    float round_ = uCorner.z > 0.0 ? mix(uCorner.x, 1.0, smoothstep(uCorner.y, uCorner.z, r)) : uCorner.x;
    float wedge = 3.14159265359 / N, q = round_ * r, c = r - q;
    float psi = th - 2.0 * wedge * floor(th / (2.0 * wedge) + 0.5), a = abs(psi), sa = sin(a), ca = cos(a);
    float side = (c * cos(wedge) + q) / cos(a - wedge);
    float arc = c * ca + sqrt(max(0.0, q * q - c * c * sa * sa));
    bool onFlat = atan(q * sin(wedge), c + q * cos(wedge)) <= a;
    float R = onFlat ? side : arc;
    float tilt = onFlat ? wedge - a : atan(R * sa, R * ca - c) - a;
    return vec2(R, -R * tan(tilt) * (psi < 0.0 ? -1.0 : 1.0));
  }
  vec4 lobes8(uint w) { return vec4(s8(w & 0xffu), s8((w >> 8) & 0xffu), s8((w >> 16) & 0xffu), s8(w >> 24)); }
  // a point's lobes under limbs at the time shown (× lobeMax): its own grown in (the bake's), and
  // those of limbs shed, rising from when they began to when shed and gone once grown over
  vec4 lobesAt(uint i) {
    vec4 lobes = lobes8(P(i).w) * texelFetch(uBakeB, at(i), 0).y;
    if (uShedT.z > 0.0) {
      uvec2 sh = texelFetch(uShed, at(i), 0).xy;
      vec3 t = vec3(sh.y & 0xffu, (sh.y >> 8) & 0xffu, (sh.y >> 16) & 0xffu) / 255.0 * uShedT.y;
      float g = uShedT.x, share = g < t.y ? (g - t.x) / max(t.y - t.x, 1e-6) : 1.0 - (g - t.y) / max(t.z - t.y, 1e-6);
      if (sh.x != 0u) lobes = clamp(lobes + lobes8(sh.x) * clamp(share, 0.0, 1.0), -1.0, 1.0);
    }
    return lobes;
  }
  // old wood's cross-section (TubeSet.crossSection): the radius it adds at th, v along a tube of
  // radius r (grown in over oldWoodRadius, faded by f), its slopes round and along added to slope
  // and slopeAlong, a groove's floor's share of the sky on sky (its AO); no flutes where too few
  // sides to show them
  float oldWood(float r, float th, float v, float ct, float st, float f, float sides, uint tube, uint kp, uint k, float s, inout float slope, inout float slopeAlong, inout float sky) {
    float m = smoothstep(uOld.z, uOld.w, r) * f;
    if (m <= 0.0) return 0.0;
    uint h = (tube + 1u) * 0x9e3779b1u;
    vec4 ph = vec4(h & 0xffu, (h >> 8) & 0xffu, (h >> 16) & 0xffu, h >> 24) * (6.28318530718 / 256.0);
    float sl = v / uOld.x, add = 0.0, dth = 0.0, dv = 0.0;
    float flutes = uFlute.x >= 2.0 ? uFlute.y * clamp((sides - 2.0 * uFlute.x) / (2.0 * uFlute.x), 0.0, 1.0) : 0.0;
    if (flutes > 0.0) {
      float tw = th - uFlute.z * v, wa = tw + ph.x + sl, X = uFlute.x * tw + 0.6 * sin(wa), cw = 0.6 * cos(wa), sx = sin(X), cx = cos(X);
      add = flutes * cx;
      dth = -flutes * sx * (uFlute.x + cw);
      dv = -flutes * sx * (-uFlute.z * (uFlute.x + cw) + cw / uOld.x);
      // (a groove's floor sees the sky between its ridges, as a trench's floor does)
      float wedge = 3.14159265359 / uFlute.x, deep = 2.0 * m * flutes;
      sky *= mix(1.0, wedge * inversesqrt(wedge * wedge + deep * deep), 0.5 - 0.5 * cx);
    }
    if (uFlute.w > 0.0) {
      float a2 = 2.0 * th + ph.y + sl, a3 = 3.0 * th + ph.z - 1.3 * sl, s2 = sin(a2), s3 = sin(a3);
      add += uFlute.w * (0.6 * cos(a2) + 0.4 * cos(a3));
      dth -= uFlute.w * (1.2 * s2 + 1.2 * s3);
      dv -= uFlute.w * (0.6 * s2 - 0.52 * s3) / uOld.x;
    }
    if (uOld.y > 0.0) {
      vec4 lobes = mix(lobesAt(kp), lobesAt(k), kp == k ? 0.0 : s) * uOld.y;
      for (int j = 0; j < 2; j++) {
        vec2 lobe = j == 0 ? lobes.xy : lobes.zw;
        float size = length(lobe);
        if (size < 1e-4) continue;
        float c = (ct * lobe.x + st * lobe.y) / size, q = 0.5 + 0.5 * c, q2 = q * q;
        add += size * q2 * q2;
        dth += 2.0 * q2 * q * (ct * lobe.y - st * lobe.x);
      }
    }
    slope += r * m * dth;
    slopeAlong += r * m * dv;
    return r * m * add;
  }
  // the angle round a parent from its frame normal n at its seat to the direction v (its axis a)
  float seatAngle(vec3 v, vec3 a, vec3 n) { return atan(dot(v, cross(a, n)), dot(v, n)); }
  // a parent's bark at its point pk at angle th round it, past along it from there (VsTube's
  // cross-section there, with sides to show it): a ribbed parent's ribs faded round the base of
  // the branch, tube, it bears there
  // (v the place, the branch from base along out, of base radius rb), a pad's ellipse, a polygon's
  // flats and corners, a trunk's buttresses and old wood's flutes, lumps and lobes
  float surfaceAt(uvec4 PT, uint parent, uint pk, float rp, float th, float past, uint tube, vec3 v, vec3 base, vec3 out_, float rb) {
    if (((PT.w >> 24) & 32u) == 0u) return rp;
    float R = rp, ct = cos(th), st = sin(th), slope = 0.0, slopeAlong = 0.0, shade = 1.0, corners = float(PT.w & 0xffu);
    if (corners >= 3.0) R = cornered(rp, th, corners).x;
    else if (uRib.x > 0.0) {
      vec3 rel = v - base;
      float fade = texelFetch(uBorne, at(pk), 0).x == tube + 1u ? smoothstep(1.1 * rb, 2.2 * rb, length(rel - out_ * max(0.0, dot(rel, out_)))) : 1.0;
      R = rp * (1.0 + uRib.y * fade * cos(th * uRib.x));
    } else if (uPad.z > 0.0) {
      float padded = min(rp, uPad.z), excess = max(0.0, rp - uPad.z), ex = padded * uPad.x + excess, ey = padded * uPad.y + excess;
      R = 1.0 / length(vec2(ct / ex, st / ey));
    }
    uint plast = PT.x + max(1u, texelFetch(uSel, at(parent), 0).w) - 1u;
    float along = float(pk - PT.x) / float(max(1u, plast - PT.x)), bc = cos(th * uRib.z);
    if (((PT.w >> 16) & 0xffu) == 0u && uRib.z > 0.0 && bc > 0.0) R += rp * uRib.w * pow(max(0.0, 1.0 - along / 0.45), 1.8) * pow(bc, 5.0);
    if (uOld.w > 0.0) R += oldWood(rp, th, bLen(pk) + past, ct, st, 1.0, 48.0, parent, pk, pk, 0.0, slope, slopeAlong, shade);
    return R;
  }
  void main() {
    // (a segment's instance: its first point, and its tube with the top bit set on a tube's collar, the first piece of its first segment)
    bool collarPiece = uTip != 1 && (iSeg.y & 0x80000000u) != 0u;
    uint tube = uTip == 1 ? iSeg.x : iSeg.y & 0x7fffffffu;
    uvec4 T = texelFetch(uTubes, at(tube), 0), sel = texelFetch(uSel, at(tube), 0);
    // (its tube not picked for this draw: of another class, without a tip, out of view)
    if (sel.x != uint(uClass) || sel.w == 0u || (uTip == 1 && sel.z == 0u)) { hide(); return; }
    uint first = T.x, last = T.x + sel.w - 1u;
    int around = uSides == 2 ? 2 : uSides + 1;   // (a ribbon: its two edges)
    int ring = gl_VertexID / around, side = gl_VertexID - ring * around;
    if (uCone == 1 && ring == 1) ring = 3;   // (a small tube's tip: a cone, its rings 0 and 3)
    uint k = last, k0 = iSeg.x;
    bool startCap = uTip == 1 && iSeg.y == 1u;
    if (uTip == 1) { if (startCap) k = first; k0 = k; }
    else if (k0 >= last) { hide(); return; }   // (a segment spans its tube's step: a small tube far off is drawn over fewer points)
    // its seat on its parent, where it leaves the parent's bark (TubeSet.junctionSwell): the
    // parent's point and axis there, the bark's radius, its own base radius
    uint parent = (T.y >> 16) | ((T.z & 0xffffu) << 16);
    float swell = ((T.w >> 24) & 16u) != 0u ? uRootJunction : uJunction;
    vec3 seat = vec3(0.0), seatAxis = vec3(0.0), seatNormal = vec3(0.0), seatOut = vec3(0.0); float seatBark = 0.0, seatRadius = 0.0, parentRadius = 0.0; bool seatAtTip = false; uint seatPoint = 0u;
    uvec4 PT = uvec4(0u);
    if (parent != 0xffffffffu && k0 - first < 12u && uSides != 2) {   // (not a ribbon's: under a pixel)
      PT = texelFetch(uTubes, at(parent), 0);
      uint pk0 = PT.x + (T.z >> 16);
      vec3 pp = bPos(pk0);
      float rp = bRadius(pk0);
      if (distance(bPos(first), pp) < rp * 0.75 + 1e-4) {
        uint pfirst = PT.x, plast = PT.x + max(1u, texelFetch(uSel, at(parent), 0).w) - 1u;
        seat = pp; seatPoint = pk0; seatAtTip = pk0 == plast;
        seatAxis = normalize(bPos(min(pk0 + 1u, plast)) - bPos(pk0 > pfirst ? pk0 - 1u : pk0) + vec3(0.0, 1e-9, 0.0));
        seatRadius = max(bRadius(first), 1e-5); parentRadius = rp;
        vec3 pn = frameNormal(pk0);
        pn = pn - seatAxis * dot(pn, seatAxis);
        seatNormal = dot(pn, pn) > 1e-8 ? normalize(pn) : normalize(cross(seatAxis, abs(seatAxis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        seatOut = normalize(bPos(min(first + 1u, last)) - bPos(first) + vec3(0.0, 1e-9, 0.0));
        // (the parent's bark where the tube leaves it: its cross-section's radius toward the tube)
        seatBark = surfaceAt(PT, parent, pk0, rp, seatAngle(seatOut, seatAxis, seatNormal), dot(seatOut, seatAxis) * rp, tube, pp + seatOut * rp, bPos(first), seatOut, seatRadius);
      }
    }
    // the ring's place s along its segment, from point k0 to k. A child's first segment runs to
    // its second point whatever its step, in two pieces: its collar, from its base to where it
    // is 1.5 of its radii out of the bark, its rings closing on the bark; and the rest
    float s = 0.0;
    if (uTip != 1) {
      bool firstOfChild = k0 == first && parent != 0xffffffffu && uSides != 2;
      k = min(k0 + (firstOfChild ? 1u : sel.y), last);
      float f = float(ring) / float(uRings - 1);
      s = f;
      if (firstOfChild) {
        float collarEnd = 0.0;
        if (seatRadius > 0.0) {
          float dA = seatDistance(bPos(k0), seat, seatAxis, seatAtTip), span = max(1e-6, seatDistance(bPos(k), seat, seatAxis, seatAtTip) - dA);
          collarEnd = clamp((seatBark + 1.5 * seatRadius - dA) / span, 0.0, 1.0);
          if (collarPiece) s = ring == 0 ? 0.0 : clamp((seatBark + 1.5 * seatRadius * f * f - dA) / span, 0.0, collarEnd);
        }
        if (collarPiece ? collarEnd <= 0.0 : collarEnd >= 0.999) { hide(); return; }   // (no seat: the rest is all of it; a second point within the collar: the collar is)
        if (!collarPiece) s = mix(collarEnd, 1.0, f);
      } else if (collarPiece) { hide(); return; }
    }
    vec3 a = bPos(k0), pk = bPos(k), c, tan; float r;
    uint kp = s >= 1.0 ? k : k0;   // (the point whose wind, tint and AO the ring takes; between, both mixed)
    if (s <= 0.0 || s >= 1.0) {
      c = bPos(kp); r = bRadius(kp);
      tan = normalize(bPos(min(kp + 1u, last)) - bPos(kp > first ? kp - 1u : kp) + vec3(0.0, 1e-9, 0.0));
      if (startCap) tan = -tan;   // (a start's dome: as a tip's of the tube run the other way)
    } else {
      // a Catmull-Rom curve through its points k0 and k
      vec3 m0 = (pk - bPos(k0 > first ? k0 - 1u : k0)) * 0.5, m1 = (bPos(min(k + 1u, last)) - a) * 0.5;
      float s2 = s * s, s3 = s2 * s;
      c = (2.0 * s3 - 3.0 * s2 + 1.0) * a + (s3 - 2.0 * s2 + s) * m0 + (-2.0 * s3 + 3.0 * s2) * pk + (s3 - s2) * m1;
      tan = normalize((6.0 * s2 - 6.0 * s) * a + (3.0 * s2 - 4.0 * s + 1.0) * m0 + (-6.0 * s2 + 6.0 * s) * pk + (3.0 * s2 - 2.0 * s) * m1 + vec3(0.0, 1e-9, 0.0));
      // (the radius on a curve as well, held between its ends: no kink at a point)
      float r0 = bRadius(k0), rk = bRadius(k), rm = k0 > first ? bRadius(k0 - 1u) : r0, rn = k < last ? bRadius(k + 1u) : rk;
      r = clamp((2.0 * s3 - 3.0 * s2 + 1.0) * r0 + (s3 - 2.0 * s2 + s) * (rk - rm) * 0.5 + (-2.0 * s3 + 3.0 * s2) * rk + (s3 - s2) * (rn - r0) * 0.5, min(r0, rk), max(r0, rk));
    }
    float w = s > 0.0 && s < 1.0 ? s : 0.0;
    float ribsIn = 1.0;   // (a profiled tube's ribs rise out of a round base as it leaves its parent)
    float ringFromAxis = 0.0;
    if (seatRadius > 0.0) {
      ringFromAxis = seatDistance(c, seat, seatAxis, seatAtTip);
      float x = clamp((ringFromAxis - seatBark) / (1.5 * seatRadius), 0.0, 1.0);
      ribsIn = x * x * (3.0 - 2.0 * x);
    }
    float rOwn = r;
    r = max(r, uThin * distance(c, uEye));
    vec3 nf = vec3(0.0, 1.0, 0.0);   // (a round ribbon has no use for its frame)
    if (uSides != 2 || ((T.w >> 24) & 32u) != 0u) nf = w > 0.0 ? mix(frameNormal(k0), frameNormal(k), w) : frameNormal(kp);
    nf = nf - tan * dot(nf, tan);
    nf = dot(nf, nf) > 1e-8 ? normalize(nf) : normalize(cross(tan, abs(tan.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 bf = cross(tan, nf);
    float th = float(side) / float(uSides) * 6.28318530718;
    float ct = cos(th), st = sin(th), phi = uTip == 1 ? float(ring) / 3.0 * 1.57079632679 : 0.0;   // (phi: up a dome over the tip)
    // the cross-section: round, or a profiled tube's ribs, flattened pad or buttresses
    float rx = r, ry = r, slope = 0.0, slopeAlong = 0.0, shade = 1.0, sky = 1.0;
    if (((T.w >> 24) & 32u) != 0u) {
      float fade = cos(phi), corners = float(T.w & 0xffu);
      if (corners >= 3.0) {
        // (fewer sides than twice its corners: towards round)
        float shown = clamp((float(uSides) - corners) / corners, 0.0, 1.0) * fade * ribsIn;
        vec2 section = cornered(r, th, corners);
        rx = ry = mix(r, section.x, shown);
        slope = section.y * shown;
      } else if (uRib.x > 0.0) {
        // a ribbed tube's ribs fade round the base of a branch it bears
        uint borne = texelFetch(uBorne, at(kp), 0).x;
        if (borne != 0u) {
          uint bfirst = texelFetch(uTubes, at(borne - 1u), 0).x, bcount = texelFetch(uSel, at(borne - 1u), 0).w;
          uint blast = bfirst + max(1u, bcount) - 1u;
          if (bcount > 0u) {
            vec3 pj = bPos(bfirst), out_ = normalize(bPos(min(bfirst + 1u, blast)) - pj + vec3(0.0, 1e-9, 0.0)), rel = c + (nf * ct + bf * st) * r - pj;
            float rb2 = bRadius(bfirst);
            ribsIn *= smoothstep(1.1 * rb2, 2.2 * rb2, length(rel - out_ * max(0.0, dot(rel, out_))));
          }
        }
        float depth = uRib.y * fade * ribsIn * clamp((float(uSides) - 2.0 * uRib.x) / (2.0 * uRib.x), 0.0, 1.0);   // (no ribs where too few sides to show them)
        rx = ry = r * (1.0 + depth * cos(th * uRib.x));
        slope = -r * depth * uRib.x * sin(th * uRib.x);
        shade = 0.86 + 0.14 * cos(th * uRib.x) * fade;
      } else if (uPad.z > 0.0) {
        float padded = min(r, uPad.z), excess = max(0.0, r - uPad.z);
        rx = padded * uPad.x + excess; ry = padded * uPad.y + excess;
      }
      if (uOld.w > 0.0 && uSides >= 8) {
        float add = oldWood(r, th, kp != k ? mix(bLen(kp), bLen(k), s) : bLen(kp), ct, st, fade * ribsIn, float(uSides), tube, kp, k, s, slope, slopeAlong, sky);
        rx += add; ry += add;
      }
      uint order = (T.w >> 16) & 0xffu;
      float along = mix(float(k0 - first), float(k - first), s) / float(max(1u, last - first));
      float bf2 = order == 0u && uRib.z > 0.0 ? pow(max(0.0, 1.0 - along / 0.45), 1.8) * fade : 0.0, bc = cos(th * uRib.z);
      if (bf2 > 0.002 && bc > 0.0) {
        float add = r * uRib.w * bf2 * pow(bc, 5.0);
        rx += add; ry += add;
        slope += -r * uRib.w * bf2 * 5.0 * pow(bc, 4.0) * uRib.z * sin(th * uRib.z);
      }
    }
    vec3 radial = nf * ct + bf * st, n = radial, p;
    if (rx != ry || slope != 0.0) {
      vec3 around = nf * (-st * rx + ct * slope) + bf * (ct * rx + st * slope);
      n = abs(slope) > 1e-7 ? normalize(cross(around, tan + radial * slopeAlong)) : normalize(nf * (ct / max(1e-5, rx)) + bf * (st / max(1e-5, ry)));
    }
    vec3 rim = nf * (ct * rx) + bf * (st * ry);
    // the collar and the fillet into the parent, by the vertex: by how far it is out of the
    // bark and how its side faces the parent's (TubeSet.junctionSwell)
    if (seatRadius > 0.0 && swell > 0.0) {
      vec3 q = c + rim - seat;
      float past = dot(q, seatAxis);
      vec3 fromAxis = q - seatAxis * (seatAtTip ? min(past, 0.0) : past);
      float away = length(fromAxis), bark = surfaceAt(PT, parent, seatPoint, parentRadius, seatAngle(fromAxis, seatAxis, seatNormal), past, tube, c + rim, bPos(first), seatOut, seatRadius);
      float x = clamp((away - bark) / (1.5 * seatRadius), 0.0, 1.0);
      float facing = clamp(1.0 - dot(radial, fromAxis / max(away, 1e-6)), 0.0, 1.5);
      float grow = 1.0 + swell * facing * (1.0 - x) * (1.0 - x);
      // (within the parent: the swell kept under its bark, a fork's stem its own width)
      if (ringFromAxis < seatBark) grow = min(grow, max(seatBark * (0.7 + 0.2 * ringFromAxis / seatBark), min(rOwn, 0.97 * seatBark)) / max(rOwn, 1e-6));
      rim *= grow;
    }
    if (uSides == 2) {
      // a ribbon facing the eye, as wide as the tube is seen from there, its normals a round stem's
      vec3 toEye = normalize(uEye - c), across = normalize(cross(tan, toEye) + vec3(1e-9, 0.0, 0.0));
      float edge = side == 0 ? -1.0 : 1.0;
      rim = across * (edge * length(vec2(rx * dot(across, nf), ry * dot(across, bf))));
      n = normalize(across * (edge * 0.8) + toEye * 0.6);
    }
    if (uTip == 1) {   // a dome over the tip, as the mesh's three cap rings
      p = c + tan * (sin(phi) * max(rx, ry) * 0.65) + rim * max(1e-4, cos(phi));
      n = normalize(n * cos(phi) + tan * sin(phi));
    } else {
      p = c + rim;
    }
    uvec4 b = P(kp), b1 = b;
    if (w > 0.0) b1 = P(k);
    gl_Position = uVP * vec4(p, 1.0);
    float tint = mix(float(b.z >> 24), float(b1.z >> 24), w) / 255.0;
    vC = barkTint(tint) * shade;
    // (each tube's pattern starts at its own place, a fork's shoot's at its parent's; bark and dead bark, not green stems)
    float along = 0.0;   // (three sides or fewer: no pattern to place, progTubeFar)
    if (uSides > 3) along = mix(bBark(kp), bBark(k), w) + (uTip == 1 ? (startCap ? -1.0 : 1.0) * sin(phi) * max(rx, ry) * 0.65 : 0.0);   // (up a tip's dome, as far as it leans along)
    vBark = vec4(ct * rx, st * ry, along, 1.0 - smoothstep(0.38, 0.6, tint));
    vW = vec3(0.0); vOrd = float((T.w >> 16) & 0xffu);
    vAO = mix(bAO(kp), bAO(k), w) * sky;
    vGroove = sky;
    vJoint = vec4(1.0, 0.0, 0.0, 0.0); vBarkP = vec4(0.0);
    // where it comes out of its parent: its surface turns into the parent's bark and takes the
    // parent's bark over its collar, its colour, AO and pattern (TubeSet.junctionSwell)
    if (seatRadius > 0.0) {
      vec3 q = p - seat;
      float past = dot(q, seatAxis);
      vec3 fromAxis = q - seatAxis * (seatAtTip ? min(past, 0.0) : past);
      float away = length(fromAxis), bark = surfaceAt(PT, parent, seatPoint, parentRadius, seatAngle(fromAxis, seatAxis, seatNormal), past, tube, p, bPos(first), seatOut, seatRadius);
      float x = clamp((away - bark) / (1.5 * seatRadius), 0.0, 1.0), share = 1.0 - smoothstep(0.0, 1.0, x);
      if (uTip != 1) n = normalize(mix(n, fromAxis / max(away, 1e-6), 0.85 * (1.0 - smoothstep(bark, bark + 1.2 * seatRadius, away))));
      // (the parent's pattern, laid round its axis, stretches on a surface that does not face out from it)
      float facing = smoothstep(0.1, 0.6, dot(n, fromAxis / max(away, 1e-6)));
      // (the crotch: square to its first segment, toward the parent's tip)
      vec3 up = seatAxis - seatOut * dot(seatAxis, seatOut);
      float crotch = dot(up, up) > 1e-6 ? smoothstep(0.1, 0.9, dot(radial, normalize(up))) : 0.0;
      vJoint = vec4(x, crotch, seatRadius, facing);
      if (share > 0.0) {
        float parentTint = float(P(seatPoint).z >> 24) / 255.0;
        vBarkP = vec4(dot(q, seatNormal), dot(q, cross(seatAxis, seatNormal)), bBark(seatPoint) + past, 1.0 - smoothstep(0.38, 0.6, parentTint));
        vC = mix(vC, barkTint(parentTint), share);
        vAO = mix(vAO, bAO(seatPoint), share);
      }
    }
    vP = p; vN = n;
  }`;


/**
 * The bake (BakeTubes): what the tube vertices read of each point (a point is read by
 * some 20 to 50 of them), once, into float textures: its place with the crop's move,
 * its radius and its AO. A set as it is, or with its growth stream (TubeGrowth) at an
 * earlier growth time uGrow: a tube's growing tip placed where it had got to, each
 * radius from its keys, the AO from its keys. A full-screen triangle over a TubeTexW-wide
 * target, a pixel a point
 */
export const VsTubeBake = `#version 300 es
  void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;
export const FsTubeBake = `#version 300 es
  precision highp float; precision highp int;
  precision highp usampler2D; precision highp isampler2D; precision highp sampler2D;
  uniform isampler2D uLoad;                // the points' moves under the full crop
  uniform usampler2D uGrowPts;             // the growth stream's point records (byte 15: bits 0..6 when its lobes begin, × age / 127; bit 7 on a tube's first point)
  uniform usampler2D uAoK;                 // the points' AO at 1, 2, 4, 6 eighths of the age (TubeGrowth.aoKeys)
  uniform sampler2D uEnd;                  // each point's tube's end: the age, or its death if before
  uniform int uHasLoad, uHasAoK;
  uniform int uPlay;                       // 1: at uGrow, from the growth stream; 0: the set as it is
  uniform vec3 uPosMin, uPosRange;
  uniform float uRadiusMax, uGrowRadiusMax, uTimeMax, uAge, uLoadMax, uCrop, uGrow;
  layout(location=0) out vec4 oA;
  layout(location=1) out vec4 oB;
  ${TubeFuncs}
  vec3 pos(uint i) {
    uvec4 a = P(i);
    vec3 p = uPosMin + vec3(float(a.x & 0xffffu), float(a.x >> 16), float(a.y & 0xffffu)) / 65535.0 * uPosRange;
    if (uHasLoad == 1) p += vec3(texelFetch(uLoad, at(i), 0).xyz) / 32767.0 * uLoadMax * uCrop;
    return p;
  }
  float formed(uvec4 g) { return float(g.x & 0xffffu) / 65535.0 * uTimeMax; }
  // the radius at t from the point's six keys (linear, held outside)
  float radius(uvec4 g, float end, float t) {
    float f = formed(g), span = max(0.0, end - f);
    float rl = float(g.x >> 16) / 65535.0 * uGrowRadiusMax;   // the largest key's
    uint tb[5] = uint[5](g.y & 0xffu, (g.y >> 8) & 0xffu, (g.y >> 16) & 0xffu, g.y >> 24, g.z & 0xffu);
    uint qb[6] = uint[6]((g.z >> 8) & 0xffu, (g.z >> 16) & 0xffu, g.z >> 24, g.w & 0xffu, (g.w >> 8) & 0xffu, (g.w >> 16) & 0xffu);
    float q = float(qb[0]) / 255.0, t0 = f, r0 = rl * q * q;
    if (t <= t0) return r0;
    for (int k = 0; k < 5; k++) {
      float t1 = f + float(tb[k]) / 255.0 * span;
      q = float(qb[k + 1]) / 255.0;
      float r1 = rl * q * q;
      if (t <= t1) return t1 > t0 ? mix(r0, r1, (t - t0) / (t1 - t0)) : r1;
      t0 = t1; r0 = r1;
    }
    return r0;
  }
  // the AO at t: the keys' (linear between, held before the first), the record's at the age
  float aoAt(uint i, float rec, float t) {
    if (uHasAoK == 0) return rec;
    uint w = texelFetch(uAoK, at(i), 0).x;
    float a[5] = float[5](float(w & 0xffu) / 255.0, float((w >> 8) & 0xffu) / 255.0, float((w >> 16) & 0xffu) / 255.0, float(w >> 24) / 255.0, rec);
    float tk[5] = float[5](0.125, 0.25, 0.5, 0.75, 1.0);
    float x = t / max(uAge, 1e-6);
    if (x <= tk[0]) return a[0];
    for (int q = 1; q < 5; q++) if (x <= tk[q]) return mix(a[q - 1], a[q], (x - tk[q - 1]) / (tk[q] - tk[q - 1]));
    return rec;
  }
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy);
    uint i = uint(c.y * TW + c.x);
    uvec4 a = P(i);
    vec3 p = pos(i);
    float r = float(a.z & 0xffffu) / 65535.0 * uRadiusMax, ao = float((a.z >> 16) & 0xffu) / 255.0, lobesIn = 1.0;   // (lobesIn: the share of its lobes under limbs grown in)
    if (uPlay == 1) {
      uvec4 g = texelFetch(uGrowPts, c, 0);
      float f = formed(g);
      // (the growing tip: from the last point formed toward this one)
      if (f > uGrow && (g.w >> 31) == 0u) {
        float f0 = formed(texelFetch(uGrowPts, at(i - 1u), 0));
        if (f0 <= uGrow) p = mix(pos(i - 1u), p, clamp((uGrow - f0) / max(f - f0, 1e-9), 0.0, 1.0));
      }
      r = radius(g, texelFetch(uEnd, c, 0).x, uGrow);
      ao = aoAt(i, ao, uGrow);
      float onset = float((g.w >> 24) & 0x7fu) / 127.0 * uAge;
      lobesIn = clamp((uGrow - onset) / max(uAge - onset, 1e-6), 0.0, 1.0);
    }
    oA = vec4(p, r);
    oB = vec4(ao, lobesIn, 0.0, 1.0);
  }`;

/**
 * The pick (PickTubes): what each tube is drawn as, a pixel a tube, for VsTube: its
 * class for its size on screen (TubeClasses; none: out of view or too thin), the
 * points its segments span there, whether its tip is drawn, and its points now (a set
 * played back: those formed by uGrow and the growing tip; none once shed). On the GPU,
 * so the CPU does nothing a tube each frame
 */
export const FsTubeSel = `#version 300 es
  precision highp float; precision highp int;
  precision highp usampler2D; precision highp sampler2D;
  uniform usampler2D uTubes, uGrowPts, uGrowTubes;   // tube records; the growth stream's points and tubes
  uniform usampler2D uStepAt;              // a tube's step in each class, two bits a class (an index of uSteps)
  uniform sampler2D uBakeA;                // the points' places now
  uniform sampler2D uSelA, uSelB;          // a tube: its bounding sphere; its radius for its sides (m), its most sides, the wind's reach at its reference
  uniform float uWindPush;                 // the wind's pressure now over the reference's
  uniform int uPlay, uLod, uCull;
  uniform float uGrow, uTimeMax, uAge;
  uniform float uPx;                       // pixels a radian
  uniform vec3 uEye, uFo, uFf, uFr, uFu;   // the eye; the frustum's apex and axes
  uniform vec4 uFc;                        // and its half angles' cosines and sines (vertical, horizontal)
  uniform float uClassHi[16]; uniform int uClassSides[16]; uniform int uClassCount;   // TubeClasses' spans: the radius in pixels each does up to, its sides
  uniform ivec2 uOver;                     // TubeOverSides, and its class above its span
  uniform ivec3 uSteps;                    // TubeSteps
  uniform float uThinPx, uCapPx;
  uniform float uProfilePx, uProfileBend;  // TubeProfilePx; old wood's bend over its widening (TubeGl.profileBend)
  layout(location=0) out uvec4 oSel;
  const int TW = ${TubeTexW};
  ivec2 at(uint i) { return ivec2(int(i % uint(TW)), int(i / uint(TW))); }
  float formed(uint i) { return float(texelFetch(uGrowPts, at(i), 0).x & 0xffffu) / 65535.0 * uTimeMax; }
  float away(uint i) { return distance(texelFetch(uBakeA, at(i), 0).xyz, uEye); }
  // (the class a tube of at most "most" sides is in above that count's span)
  int capped(int most) {
    if (most == uOver.x) return uOver.y;
    int k = uClassCount - 1;
    while (k > 0 && uClassSides[k] > most) k--;
    return k;
  }
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy);
    uint i = uint(c.y * TW + c.x);
    uvec4 T = texelFetch(uTubes, c, 0);
    uint first = T.x, count = T.y & 0xffffu;
    if (uPlay == 1) {
      uint g = texelFetch(uGrowTubes, c, 0).x, n = g & 0xffffu, dc = g >> 16;
      count = 0u;
      if ((dc == 0xffffu || float(dc) / 65534.0 * uAge > uGrow) && n > 0u && formed(first) <= uGrow) {
        uint lo = first, hi = first + n - 1u;   // (formed times rise along a tube)
        while (lo < hi) { uint mid = (lo + hi + 1u) / 2u; if (formed(mid) <= uGrow) lo = mid; else hi = mid - 1u; }
        count = min(n, lo - first + 2u);
      }
    }
    oSel = uvec4(0u, 0u, 0u, count);
    if (count == 0u) return;
    vec4 B = texelFetch(uSelA, c, 0), D = texelFetch(uSelB, c, 0);
    B.w += D.z * uWindPush;   // (as far as the wind takes it now)
    if (uCull == 1) {
      vec3 d = B.xyz - uFo;
      float z = dot(d, uFf);
      if (z < -B.w || abs(dot(d, uFr)) * uFc.z - z * uFc.w > B.w || abs(dot(d, uFu)) * uFc.x - z * uFc.y > B.w) return;
    }
    int most = int(D.y), k = capped(most);
    uint tip = 1u;
    if (uLod == 1) {
      // (its nearest point: the base, the tip or the middle)
      float d = max(0.05, min(min(away(first), away(first + count - 1u)), away(first + count / 2u)));
      float rPx = D.x / d * uPx;
      // (which of the thin ones: by the tube's number, so the same ones as the eye moves)
      if (rPx < uThinPx && float((i + 1u) * 0x9e3779b1u) / 4294967296.0 * uThinPx > rPx) return;
      // (old wood that shows: its sides as for a circle as much wider as its outline bends, TubeProfiledPx)
      if (D.w > 0.0 && rPx * D.w >= uProfilePx) rPx *= 1.0 + D.w * uProfileBend;
      int q = 0;
      while (q < uClassCount - 1 && rPx > uClassHi[q]) q++;
      if (uClassSides[q] <= most) k = q;
      if (rPx < uCapPx) tip = 0u;
    }
    uint span = uint(uSteps[int((texelFetch(uStepAt, c, 0).x >> uint(2 * k)) & 3u)]);
    oSel = uvec4(uint(k + 1), span, tip, count);
  }`;

// Parametric organs (OrganSet, docs/parametric-organs.md), at the age fraction uX, as the
// generator makes them: one instance an organ, its inputs a texture row, the vertex from
// gl_VertexID. BladeGlsl is bladeMesh (the walk along a blade's frames from its base to
// the vertex's row); VsOrgan draws blade sets, VsFrond fronds (frondMesh: the rachis
// walk to a pinna, then its blade; the stipe and rachis tubes). The rest as VsMain.
/** Texels an organ. */
export const OrganTexels = 11;
/** Organs a texture row. */
export const OrganTexRow = 64;
export const FrondTexels = 10;                       // texels a frond's inputs (its draws after them)
export const BladeGlsl = `
  uniform float uX;
  uniform float uPeakPow, uVFold, uNBias, uSag, uApex, uBase, uFalcate, uLobes, uLobeDepth, uSerr, uTeeth, uRuffleRad, uBendDeg, uVarieg, uCoil, uGrav, uFloor, uThick;
  uniform vec3 uVarCol, uGravDir, uUp, uAbax;
  uniform vec4 uPetiole;               // BladeShape.petioleColor (rgb), present (a)
  uniform vec3 uBull;                  // BladeShape.bullate, bullaeAlong, bullaeAcross
  ${FrameGlsl}
  ${SeasonGlsl}
  out vec3 vN, vC, vW, vP;
  out float vOrd, vAO;
  out vec2 vUV;                        // the texture's place (MeshStream.uv; a blade: across, along its lamina)
  ${ShellGlsl}
  const float PI = 3.14159265358979;
  vec3 nrm(vec3 a) { float l = length(a); return l > 1e-7 ? a / l : vec3(0.0, 1.0, 0.0); }
  vec3 perp(vec3 v, vec3 t) { return v - t * dot(v, t); }
  vec2 gUV = vec2(0.0);                 // the next vertex's uv (emitVertex)
  void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vN = vec3(0.0); vC = vec3(0.0); vW = vec3(0.0); vP = vec3(0.0); vOrd = 0.0; vAO = 0.0; vUV = vec2(0.0); }
  // a blade's vertex (row s, column c; under: its underside), bladeMesh's walk step for step
  void bladeVertex(vec3 base, vec3 sDir, vec3 sHint, float len, float halfW, float arch, float camber, float ruffle, float pet,
      float phase, float tint, vec3 k1, vec3 k2, vec3 k3, int rows, int cols, int s, int c, int under,
      out vec3 pt, out vec3 n, out vec3 c1, out vec3 c2, out vec3 c3, out float aoMul, out float u) {
    float du = 1.0 / float(rows), ds = len * du, coil = (1.0 - uX) * uCoil;
    vec3 p = base, d = nrm(sDir);
    vec3 side = -nrm(perp(sHint, d));
    vec3 up = nrm(cross(side, d));
    for (int k = 0; k < s; k++) {
      float uk = float(k) * du;
      if (uBendDeg != 0.0 && pet > 0.01 && uk < pet && float(k + 1) * du >= pet) {
        float ba = radians(uBendDeg);
        d = nrm(d * cos(ba) - up * sin(ba));
        side = nrm(perp(side, d)); up = nrm(cross(side, d));
      }
      float ib = (arch + coil * pow(uk, 1.5)) * du, gb = uGrav * uSag * 0.42 * ds;
      vec3 fB = -up * ib + perp(uGravDir, d) * gb;
      float fm = length(fB);
      if (fm > 1e-5) {
        float ang = min(0.62, fm);
        vec3 nd = nrm(d * cos(ang) + (fB / fm) * sin(ang));
        side = nrm(perp(side, nd)); up = nrm(cross(side, nd)); d = nd;
      }
      p += d * ds;
      float h = dot(p, uUp);
      if (h < uFloor) {
        p += uUp * (uFloor - h);
        if (dot(d, uUp) < 0.0) { d = nrm(d - uUp * dot(d, uUp)); side = nrm(perp(side, d)); up = nrm(cross(side, d)); }
      }
    }
    u = float(s) * du;
    float hw, lu = 0.0;
    if (u < pet && pet > 0.01) hw = max(0.0015, halfW * 0.045);
    else {
      lu = clamp((u - pet) / max(0.05, 1.0 - pet), 0.0, 1.0);
      float tw = pow(lu, uPeakPow);
      // (the ends closed: sin(pi) is not 0 in floats)
      float env = (tw <= 0.0 || tw >= 1.0) ? 0.0 : sin(tw * PI);
      float sh = tw > 0.5 ? uApex : uBase;
      if (sh > 0.001) env = env > 1e-9 ? pow(env, 1.0 - 0.85 * clamp(sh, 0.0, 1.0)) : 0.0;
      hw = halfW * env;
      if (uLobes > 0.0) hw *= 1.0 - clamp(uLobeDepth, 0.0, 0.95) * pow(1.0 - abs(sin(PI * uLobes * lu)), 2.2);
      if (uSerr > 0.01) hw *= 1.0 + uSerr * pow(abs(sin(lu * PI * uTeeth)), 2.6) * sin(lu * PI);
    }
    float halfC = float(cols - 1) * 0.5, x = (float(c) - halfC) / halfC, ax = abs(x);
    gUV = vec2(float(c) / float(cols - 1), lu);
    float lift = sin(uVFold) * hw * ax + camber * hw * 0.55 * x * x + ruffle * hw * 0.34 * x * x * pow(u, 0.7) * sin(u * uRuffleRad + phase + x * 1.6);
    // blisters (BladeShape.bullate): the lift, and its slope across and along
    float gx = 0.0, gu = 0.0;
    if (uBull.x > 0.005 && lu > 0.0) {
      float al = sin(PI * uBull.y * lu), ac = sin(PI * uBull.z * ax), hb0 = uBull.x * 0.12;
      lift += hb0 * hw * al * al * ac * ac;
      gx = hb0 * al * al * PI * uBull.z * sin(2.0 * PI * uBull.z * ax) * sign(x) / cos(uVFold);
      gu = hb0 * hw * ac * ac * PI * uBull.y * sin(2.0 * PI * uBull.y * lu) / (len * max(0.05, 1.0 - pet));
    }
    // (a falcate blade: BladeShape.falcate)
    pt = p + side * (x * hw * cos(uVFold) + (lu > 0.0 ? uFalcate * len * lu * lu : 0.0)) + up * lift;
    float h = dot(pt, uUp);
    if (h < uFloor) pt += uUp * (uFloor - h);
    n = nrm(mix(nrm(up - side * (x * (sin(uVFold) + camber * 0.5) + gx) - d * gu), vec3(0.0, 1.0, 0.0), uNBias));
    float cm = tint * mix(0.88, 1.12, u), vm = uVarieg > 0.01 ? uVarieg * clamp((ax - 0.52) * 2.2, 0.0, 1.0) : 0.0;
    c1 = clamp(mix(k1 * cm, uVarCol, vm), 0.0, 1.0); c2 = clamp(mix(k2 * cm, uVarCol, vm), 0.0, 1.0); c3 = clamp(mix(k3 * cm, uVarCol, vm), 0.0, 1.0);
    bool petRow = u < pet && pet > 0.01;
    if (petRow && uPetiole.a > 0.5) { c1 = clamp(uPetiole.rgb * tint, 0.0, 1.0); c2 = c1; c3 = c1; }
    aoMul = 1.0;
    if (under == 1) {
      pt -= up * (uThick * sin(pow(lu, 0.55) * PI) * (1.0 - x * x));
      float hb = dot(pt, uUp);
      if (hb < uFloor) pt += uUp * (uFloor - hb);
      n = nrm(-up + side * (x * 0.75));
      c1 = clamp((petRow && uPetiole.a > 0.5 ? uPetiole.rgb : uAbax) * tint, 0.0, 1.0); c2 = c1; c3 = c1; aoMul = 0.85;
    }
  }
  // the vertex out: grown from base by its timeline, swayed, as VS_MAIN
  void emitVertex(vec3 pt, vec3 n, vec3 c1, vec3 c2, vec3 c3, vec3 base, float timed, vec4 tl, vec3 w, float ord, float ao) {
    float size = timed > 0.5 ? organSize(tl, uSeason) : 1.0;
    if (size <= 0.0) { hide(); return; }
    pt = base + (pt - base) * size;
    vHair = pt;
    float sway = w.x * uWind, flut = w.y * uWind;
    pt.x += sin(uTime * 1.7 + w.z + pt.y * 0.08) * sway * 0.22 + sin(uTime * 5.2 + w.z * 2.0) * flut * 0.03;
    pt.z += cos(uTime * 1.3 + w.z * 1.4) * sway * 0.16;
    shellAt(pt, normalize(n));
    gl_Position = uVP * vec4(pt, 1.0);
    vP = pt; vN = n; vC = keyedColour(c1, c2, c3); vW = w; vOrd = ord; vAO = ao; vUV = gUV;
  }`;
export const VsOrgan = `#version 300 es
  precision highp float; precision highp int;
  uniform highp sampler2D uOrg;
  uniform int uRows, uCols;
  ${BladeGlsl}
  vec4 R(int j) { int i = gl_InstanceID; return texelFetch(uOrg, ivec2((i % ${OrganTexRow}) * ${OrganTexels} + j, i / ${OrganTexRow}), 0); }
  void main() {
    vec4 r0 = R(0), r1 = R(1), r2 = R(2), r3 = R(3), r4 = R(4), r5 = R(5), r6 = R(6), r7 = R(7), r8 = R(8), r9 = R(9), r10 = R(10);
    vec3 base = vec3(r0.xyz) + vec3(r0.w, r1.xy) * uX;
    float len = r3.x + r3.y * uX;
    // (a blade out of its hairs' reach: its shells not drawn; its length and its sway's room)
    if (shellBeyond(base, 1.2 * len + 0.5)) { hide(); return; }
    // (a thick blade: the underside shell, a second layer of the grid)
    int grid = (uRows + 1) * uCols, vid = gl_VertexID, under = vid >= grid ? 1 : 0;
    if (under == 1) vid -= grid;
    int s = vid / uCols, c = vid - s * uCols;
    vec3 pt, n, c1, c2, c3; float aoMul, u;
    bladeVertex(base, vec3(r1.zw, r2.x), r2.yzw, len, len * r3.z * 0.5, r3.w, r4.x, r4.y, r4.z, r6.x, r4.w,
      r8.xyz, vec3(r8.w, r9.xy), vec3(r9.zw, r10.x), uRows, uCols, s, c, under, pt, n, c1, c2, c3, aoMul, u);
    emitVertex(pt, n, c1, c2, c3, base, r6.z, r7, vec3(r5.x, clamp(r5.y + u * 0.5, 0.0, 1.0), r5.z), r6.y, clamp(r5.w, 0.22, 1.0) * aoMul);
  }`;
export const VsFrond = `#version 300 es
  precision highp float; precision highp int;
  uniform highp sampler2D uOrg, uLay;
  uniform int uPairs, uBip, uSubPairs, uSegs, uStipeEnd, uEntries;
  uniform float uPinLen, uPinExp, uPinAng, uSweep, uDroop, uCirc, uRachR, uRachTip, uRachilR, uAspect, uStipe;   // (uRachTip: FrondShape.rachisTip)
  uniform vec3 uStipeCol;
  ${BladeGlsl}
  vec4 R(int j) { return texelFetch(uOrg, ivec2(j, gl_InstanceID), 0); }
  float draw(int i) { vec4 t = R(${FrondTexels} + i / 4); int m = i - (i / 4) * 4; return m == 0 ? t.x : m == 1 ? t.y : m == 2 ? t.z : t.w; }
  // one rachis segment (frondMesh's): bend, step, kept above the floor
  void rstep(int si, inout vec3 p, inout vec3 d, inout vec3 side, inout vec3 up, float arch, float ageF, float coil, float du, float ds) {
    float u = (float(si) + 0.5) * du;
    float bend = arch * ageF * du - coil * pow(u, 2.2) * du * 3.0 + uGrav * uSag * 0.35 * ds * ageF;
    vec3 nd = nrm(d + up * (-bend));
    side = nrm(perp(side, nd)); up = nrm(cross(side, nd)); d = nd;
    p += d * ds;
    float h = dot(p, uUp);
    if (h < uFloor) p += uUp * (uFloor - h);
  }
  vec3 initNormal(vec3 d) { return nrm(cross(abs(d.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), d)); }
  vec3 transport(vec3 d0, vec3 n0, vec3 d1) {
    vec3 ax = cross(d0, d1); float s = length(ax);
    if (s < 1e-6) return n0;
    float ang = atan(s, clamp(dot(d0, d1), -1.0, 1.0)), c = cos(ang), sn = sin(ang);
    vec3 a = ax / s;
    return nrm(perp(n0 * c + cross(a, n0) * sn + a * dot(a, n0) * (1.0 - c), d1));
  }
  void main() {
    // its blade grid or tube: the last entry starting at or before this vertex
    int vid = gl_VertexID, e = 0;
    for (int i = 1; i < uEntries; i++) if (int(texelFetch(uLay, ivec2(1, i), 0).w) <= vid) e = i;
    vec4 L0 = texelFetch(uLay, ivec2(0, e), 0), L1 = texelFetch(uLay, ivec2(1, e), 0);
    int type = int(L0.x), local = vid - int(L1.w);
    vec4 r0 = R(0), r1 = R(1), r2 = R(2), r3 = R(3), r4 = R(4), r5 = R(5), r6 = R(6), r7 = R(7), r8 = R(8), r9 = R(9);
    vec3 base = vec3(r0.xyz) + vec3(r0.w, r1.xy) * uX;
    float sz = r3.x + r3.y * uX, arch = r3.z, ftint = r3.w, light = r4.w, ageF = r5.x, timed = r5.y;
    vec3 wind = r4.xyz, k1 = r7.xyz, k2 = vec3(r7.w, r8.xy), k3 = vec3(r8.zw, r9.x);
    float coil = (1.0 - ageF) * uCirc + (1.0 - uX) * uCoil, pinFrac = uPinLen * pow(ageF, 1.5);
    float du = 1.0 / float(uSegs), ds = sz * du, span = max(0.05, 1.0 - uStipe), ao = clamp(light, 0.22, 1.0);
    vec3 p = base, d = nrm(vec3(r1.zw, r2.x));
    vec3 side = -nrm(perp(r2.yzw, d));
    vec3 up = nrm(cross(side, d));
    if (type <= 1) {
      // a pinna's blade (type 1: the end leaflet)
      int k = int(L0.y), nb = uBip == 1 ? 4 * uSubPairs : 2, si = 0;
      float sg = L0.z, sk = L0.w, ss = L1.x;
      int rows = int(L1.y), cols = int(L1.z), grid = (rows + 1) * cols, under = local >= grid ? 1 : 0;
      if (under == 1) local -= grid;
      int s = local / cols, c = local - s * cols;
      vec3 bb, bd, bh; float bl, bw, ba, phase, tint;
      if (type == 1) {
        for (int i = 0; i < uSegs; i++) rstep(i, p, d, side, up, arch, ageF, coil, du, ds);
        bl = sz * pinFrac * 1.15;
        if (bl <= 0.006) { hide(); return; }
        bb = p; bd = d; bh = nrm(cross(up, d)); bw = bl * uAspect * 0.5; ba = arch * 0.35;
        phase = draw(uPairs * (1 + nb)) * 2.0 * PI; tint = ftint;
      } else {
        float pu = (float(k) + 0.5) / float(uPairs);
        // (the segment it leaves from: the first whose end passes it)
        while (si < uSegs && !(pu < ((float(si + 1) * du - uStipe) / span))) { rstep(si, p, d, side, up, arch, ageF, coil, du, ds); si++; }
        float pLen = sz * pinFrac * sin(pow(pu, uPinExp) * PI);
        if (pLen < 0.006) { hide(); return; }
        float angB = radians(uPinAng) - radians(uSweep) * clamp((pu - 0.55) / 0.45, 0.0, 1.0), droop = radians(uDroop);
        int d0 = k * (1 + nb);
        tint = ftint * (1.0 + 0.06 * (draw(d0) * 2.0 - 1.0));
        vec3 pDir = nrm(side * (sg * sin(angB)) + d * cos(angB));
        pDir = nrm(pDir * cos(droop) - up * sin(droop));
        vec3 pSide = nrm(cross(up, pDir));
        int j = sg < 0.0 ? 0 : 1;
        if (uBip == 1) {
          float su = (sk + 0.5) / float(uSubPairs);
          bl = pLen * 0.32 * sin(su * PI);
          bb = p + pDir * (su * pLen); bd = nrm(pSide * (ss * 0.85) + pDir * 0.52); bh = nrm(cross(up, bd));
          ba = arch * 0.2; j = j * 2 * uSubPairs + int(sk) * 2 + (ss < 0.0 ? 0 : 1);
        } else { bl = pLen; bb = p; bd = pDir; bh = pSide; ba = arch * 0.35; }
        bw = bl * uAspect * 0.5;
        phase = draw(d0 + 1 + j) * 2.0 * PI;
      }
      vec3 pt, n, c1, c2, c3; float aoMul, u;
      bladeVertex(bb, bd, bh, bl, bw, ba, 0.0, 0.0, 0.0, phase, tint, k1, k2, k3, rows, cols, s, c, under, pt, n, c1, c2, c3, aoMul, u);
      emitVertex(pt, n, c1, c2, c3, base, timed, r6, vec3(wind.x, clamp(wind.y + u * 0.5, 0.0, 1.0), wind.z), 1.0, ao * aoMul);
      return;
    }
    if (type == 4) {
      // a pinna's rachilla (bipinnate): walked to its pinna's segment as its blades are, then
      // straight along it to its last pinnules, tapering to half (frondMesh's polyTube)
      int k = int(L0.y), si = 0;
      float sg = L0.z, pu = (float(k) + 0.5) / float(uPairs);
      while (si < uSegs && !(pu < ((float(si + 1) * du - uStipe) / span))) { rstep(si, p, d, side, up, arch, ageF, coil, du, ds); si++; }
      float pLen = sz * pinFrac * sin(pow(pu, uPinExp) * PI);
      if (pLen < 0.006) { hide(); return; }
      float angB = radians(uPinAng) - radians(uSweep) * clamp((pu - 0.55) / 0.45, 0.0, 1.0), droop = radians(uDroop);
      vec3 pDir = nrm(side * (sg * sin(angB)) + d * cos(angB));
      pDir = nrm(pDir * cos(droop) - up * sin(droop));
      int ring = local / 6, j = local - ring * 6;
      float t = float(ring), R0 = sz * uRachilR, r = mix(R0, R0 * 0.5, t);
      vec3 q = p + pDir * (t * (float(uSubPairs) - 0.5) / float(uSubPairs) * pLen);
      vec3 nn = initNormal(pDir), bn = cross(pDir, nn);
      float th = float(j) / 5.0 * 2.0 * PI;
      vec3 nr = nn * cos(th) + bn * sin(th);
      gUV = vec2(float(j) / 5.0, t);
      emitVertex(q + nr * r, nr, clamp(k1 * 0.8, 0.0, 1.0), clamp(k2 * 0.8, 0.0, 1.0), clamp(k3 * 0.8, 0.0, 1.0), base, timed, r6, vec3(wind.x, wind.y * t, wind.z), 1.0, ao);
      return;
    }
    // the stipe (type 2: rachis points 0..stipeEnd) or the rachis (3: stipeEnd..segments)
    // tube, its frames carried by parallel transport from its start (polyTube's)
    int g0 = type == 2 ? 0 : uStipeEnd, last = (type == 2 ? uStipeEnd : uSegs) - g0;
    int ring = local / 6, j = local - ring * 6;
    for (int i = 0; i < g0; i++) rstep(i, p, d, side, up, arch, ageF, coil, du, ds);
    vec3 q0 = p;
    rstep(g0, p, d, side, up, arch, ageF, coil, du, ds);
    int stepped = g0 + 1;
    vec3 prevD = nrm(p - q0), nn = initNormal(prevD), a = q0, b = q0, cp = p, tan = prevD;
    for (int m = 0; m <= ring; m++) {
      tan = nrm(cp - a);
      nn = transport(prevD, nn, tan); prevD = tan;
      if (m == ring) break;
      a = b; b = cp;
      if (m + 2 <= last) { rstep(stepped, p, d, side, up, arch, ageF, coil, du, ds); stepped++; cp = p; }
    }
    float t = float(ring) / float(last), R0 = max(0.0015, sz * uRachR);
    float r = type == 2 ? mix(R0 * 1.15, R0, t) : mix(R0, R0 * uRachTip, t);   // (the rachis to its tip's share, FrondShape.rachisTip)
    float th = float(j) / 5.0 * 2.0 * PI;
    vec3 nr = nn * cos(th) + cross(tan, nn) * sin(th);
    vec3 g1 = k1 * 0.8, g2 = k2 * 0.8, g3 = k3 * 0.8;
    if (type == 2) { g1 = mix(g1, uStipeCol, 0.6); g2 = mix(g2, uStipeCol, 0.6); g3 = mix(g3, uStipeCol, 0.6); }
    gUV = vec2(float(j) / 5.0, t);
    emitVertex(b + nr * r, nr, clamp(g1, 0.0, 1.0), clamp(g2, 0.0, 1.0), clamp(g3, 0.0, 1.0), base, timed, r6, vec3(wind.x, wind.y * t, wind.z), 1.0, ao);
  }`;

/**
 * The bark's pattern (the wood material's extras.bark) on a tube's surface: FsMain's for
 * tubes. Its maps (BarkExtras.texture: a normal map, and the occlusion, the second colour's
 * share, the first colour's brightness and the height), tiled round the tube a whole number
 * of times (two such counts blended where the tube's width moves between them) and along it.
 */
export const BarkGlsl = `
  in vec4 vBark;                       // on the cross-section (m, xy), along the tube (m), how much its tint is bark's
  in vec4 vBarkP;                      // the same in its parent's space, at a joint
  in vec4 vJoint;                      // at a joint: how far out of the parent's bark (0..1), the crotch side, the tube's base radius (m), how squarely it faces out from the parent's axis
  uniform vec2 uJointBark;             // TubeSet.barkRidge, collarWrinkles
  uniform vec3 uBark;                  // maps (1) or none (0), pattern size (m), relief (wood.barkRelief01)
  uniform vec2 uBarkTile;              // a tile's size round the stem and along it (m)
  uniform vec3 uBark2;                 // the second colour (linear)
  uniform vec4 uBarkOuter;             // the outer bark's colour where the pattern is drawn (linear; a 0: none)
  uniform vec4 uBarkOld;               // the old bark's colour (linear) and the stem radius it starts at (m; 0 none)
  uniform float uBarkOldKind;          // the old bark has maps of its own (1) or none (0)
  uniform vec4 uBarkYoung;             // the young bark's colour (linear) and the stem radius it ends at (m; 0 none)
  uniform sampler2D uBarkN, uBarkD, uBarkOldN, uBarkOldD;   // the maps: normal; occlusion, second share, brightness / 2, height, each channel as a Gaussian (128 + 32 × the deviate)
  uniform sampler2D uBarkLut;          // the tables back: a row an image (256 deviates over ±4σ to the channel)
  uniform vec4 uBarkLutRow;            // the rows of uBarkN, uBarkD, uBarkOldN, uBarkOldD
  float bHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float bNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(bHash(i), bHash(i + vec3(1, 0, 0)), f.x), mix(bHash(i + vec3(0, 1, 0)), bHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(bHash(i + vec3(0, 0, 1)), bHash(i + vec3(1, 0, 1)), f.x), mix(bHash(i + vec3(0, 1, 1)), bHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  // a lattice point's offset into the tile (tiles round, along): its cell's own (an integer hash)
  vec2 bOffset(ivec3 c) {
    uvec3 h = uvec3(c) * uvec3(1597334673u, 3812015801u, 2798796415u);
    uint k = (h.x ^ h.y ^ h.z) * 1597334677u;
    return vec2(k >> 16, k & 65535u) / 65536.0;
  }
  // stochastic tiling (Heitz and Neyret 2018): the tile read at three offsets, one a corner of
  // the lattice's triangle the point is in (cells 2 pattern sizes round and 4 along, a whole
  // number round the stem, so the lattice closes where the angle wraps), their Gaussians
  // weighted by the point's place in the triangle and summed keeping their variance. Offsets
  // only: the furrows keep running along the stem. (tile: tiles round and along; n the tiles
  // round, of a share; g, w2: the weighted sums, of the normal and detail maps' Gaussians)
  void bStochastic(vec2 tile, vec2 gx, vec2 gy, float n, float share, bool old, inout vec4 gn, inout vec4 gd, inout float w2) {
    vec2 cell = tile * 2.0;
    vec2 p = vec2(cell.x - 0.5 * cell.y, cell.y), base = floor(p), f = p - base;
    float z = 1.0 - f.x - f.y;
    vec3 w; ivec2 v1, v2, v3;
    ivec2 b = ivec2(base);
    if (z > 0.0) { w = vec3(z, f.y, f.x); v1 = b; v2 = b + ivec2(0, 1); v3 = b + ivec2(1, 0); }
    else { w = vec3(-z, 1.0 - f.y, 1.0 - f.x); v1 = b + ivec2(1, 1); v2 = b + ivec2(1, 0); v3 = b + ivec2(0, 1); }
    // (sharpened, so each offset holds most of its cell: less of three patterns at once)
    w = w * w * w; w /= w.x + w.y + w.z;
    int around = int(2.0 * n);
    ivec2 vs[3] = ivec2[3](v1, v2, v3);
    for (int k = 0; k < 3; k++) {
      // (a lattice point's place round the stem: x - y/2 in cells, wrapped)
      ivec2 c = vs[k];
      int x = c.x + (c.y >> 1);
      x = ((x % around) + around) % around;
      vec2 o = bOffset(ivec3(x, c.y, int(n) * 2 + (c.y & 1)));
      vec2 at = tile + o;
      vec4 tn = old ? textureGrad(uBarkOldN, at, gx, gy) : textureGrad(uBarkN, at, gx, gy);
      vec4 td = old ? textureGrad(uBarkOldD, at, gx, gy) : textureGrad(uBarkD, at, gx, gy);
      float wk = share * w[k];
      gn += wk * (tn - 128.0 / 255.0); gd += wk * (td - 128.0 / 255.0); w2 += wk * wk;
    }
  }
  // a channel's value from its Gaussian (deviates over ±4σ, as the maps keep them), by its row's table
  vec4 bBack(vec4 g, float row) {
    vec4 u = clamp((g * 255.0 + 128.5) / 256.0, 0.5 / 256.0, 255.5 / 256.0);
    return vec4(texture(uBarkLut, vec2(u.r, row)).r, texture(uBarkLut, vec2(u.g, row)).g, texture(uBarkLut, vec2(u.b, row)).b, texture(uBarkLut, vec2(u.a, row)).a);
  }
  // the maps at q (vBark.xyz): their normal (round, along, out) and detail, the tile read
  // stochastically at the two whole numbers of tiles round the stem nearest its girth, the two
  // blended in keeping their variance too
  void barkMaps(vec3 q, bool old, out vec3 m, out vec4 d) {
    float turn = atan(q.y, q.x) / 6.2831853, girth = 6.2831853 * length(q.xy) / uBarkTile.x;
    float n0 = max(1.0, floor(girth)), w = clamp(girth - n0, 0.0, 1.0), v = q.z / uBarkTile.y;
    // (the gradients without the jump where the angle wraps)
    float tx = dFdx(turn), ty = dFdy(turn); tx -= floor(tx + 0.5); ty -= floor(ty + 0.5);
    vec2 gx = vec2(tx, dFdx(v)), gy = vec2(ty, dFdy(v));
    vec4 gn = vec4(0.0), gd = vec4(0.0); float w2 = 0.0;
    if (w < 0.999) bStochastic(vec2(turn * n0, v), gx * vec2(n0, 1.0), gy * vec2(n0, 1.0), n0, 1.0 - w, old, gn, gd, w2);
    if (w > 0.001) bStochastic(vec2(turn * (n0 + 1.0), v), gx * vec2(n0 + 1.0, 1.0), gy * vec2(n0 + 1.0, 1.0), n0 + 1.0, w, old, gn, gd, w2);
    float keep = inversesqrt(max(w2, 1e-6));
    vec4 n_ = bBack(gn * keep, old ? uBarkLutRow.z : uBarkLutRow.x), d_ = bBack(gd * keep, old ? uBarkLutRow.w : uBarkLutRow.y);
    // (made at full relief: the lean and the occlusion times the relief, as glTF's scale and strength)
    m = n_.xyz * 2.0 - 1.0; m.y = -m.y; m.xy *= uBark.z;
    d = d_; d.r = 1.0 + uBark.z * (d.r - 1.0);
  }
  // a height (m) over the surface as a bend of its normal N, from how it changes between pixels
  vec3 bumped(vec3 N, float h) {
    vec3 dpx = dFdx(vP), dpy = dFdy(vP), r1 = cross(dpy, N), r2 = cross(N, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    vec3 bent = abs(det) * N - grad;
    return dot(bent, bent) > 1e-30 ? normalize(bent) : N;
  }
  // the bark at a place qb (vBark, or vBarkP: the parent's): its albedo over the base colour, its
  // occlusion, and the surface's normal ns bent by its maps
  void barkAt(vec4 qb, vec3 base, vec3 ns, out vec3 albedo, out float cavity, out vec3 bent, out float height) {
    // old bark (extras.bark.old): on stems past its radius, the two meeting over a ragged band
    float old = uBarkOld.a > 0.0 ? qb.w * smoothstep(0.85, 1.15, length(qb.xy) / uBarkOld.a + 0.3 * (bNoise(qb.xyz / uBark.y * 0.6) - 0.5)) : 0.0;
    // young bark (extras.bark.young): on stems thinner than its radius
    float young = uBarkYoung.a > 0.0 ? qb.w * (1.0 - smoothstep(0.8, 1.25, length(qb.xy) / uBarkYoung.a)) : 0.0;
    vec3 barkColor = mix(mix(base, uBarkYoung.rgb, young), uBarkOld.rgb, old);
    float barkKind = old > 0.5 ? uBarkOldKind : uBark.x;
    albedo = barkColor; cavity = 1.0; bent = ns; height = 0.5;
    // bark: full on stems wider than four fifths of the pattern's size, none under a fifth
    float barkShare = barkKind > 0.5 ? qb.w * smoothstep(0.2, 0.8, length(qb.xy) / uBark.y) : 0.0, crevice = 0.0;
    // the outer bark's own colour (extras.bark.outer) where the pattern is, not on the old bark
    barkColor = mix(barkColor, uBarkOuter.rgb, uBarkOuter.a * (1.0 - old) * barkShare);
    albedo = barkColor;
    if (barkShare > 0.01) {
      vec3 m; vec4 d;
      barkMaps(qb.xyz, old > 0.5, m, d);
      vec3 outer = barkColor * mix(1.0, 2.0 * d.b, barkShare);
      outer = mix(outer, vec3(dot(outer, vec3(0.3, 0.6, 0.1))) * 1.08, 0.2 * barkShare);   // (weathered: greyer)
      albedo = mix(outer, uBark2, d.g * barkShare);
      cavity = mix(1.0, d.r, barkShare);
      height = mix(0.5, d.a, barkShare);
      crevice = barkShare * (1.0 - d.r);
      // the normal map in the surface's frame: round the stem and along it, from how the
      // pattern's place and the point change between pixels
      vec3 q = qb.xyz, dqx = dFdx(q), dqy = dFdy(q), dpx = dFdx(vP), dpy = dFdy(vP);
      vec3 round_ = normalize(vec3(-q.y, q.x, 1e-9)), up = vec3(0.0, 0.0, 1.0);
      float ux = dot(dqx, round_), uy = dot(dqy, round_), vx = dot(dqx, up), vy = dot(dqy, up), det = ux * vy - uy * vx;
      if (abs(det) > 1e-20) {
        vec3 alongRound = normalize((vy * dpx - vx * dpy) / det), alongUp = normalize((ux * dpy - uy * dpx) / det);
        vec3 mapped = normalize(alongRound * m.x + alongUp * m.y + ns * m.z);
        bent = normalize(mix(ns, mapped, barkShare));
      }
    }
    // moss and lichen over the bark: lichen crusts flat on its ridges, moss cushions over them
    // gathered in its crevices, a pile of shoots (about 1.5 mm) shading their own bases
    float footprint = length(fwidth(qb.xyz)), shoots = 1.0 - smoothstep(0.0006, 0.0025, footprint);
    float tuft = eNoise(qb.xyz / 0.0015 + 3.0), rag = eNoise(qb.xyz / 0.004 + 11.0);
    float lichen = epiphyteShare(uLichen, uLichenAt, uLichenForm, ns, qb, vAO, vP.y, true, 0.0, crevice, rag);
    float moss = epiphyteShare(uMoss, uMossAt, uMossForm, ns, qb, vAO, vP.y, true, 31.0, crevice, rag);
    float pile = mix(0.5, tuft, shoots);
    // (a crust's areoles, about a millimetre, and its margin a little darker)
    float areoles = mix(0.5, eNoise(qb.xyz / 0.0012 + 23.0), shoots);
    vec3 crust = uLichen.rgb * mix(0.8, 1.15, areoles) * (1.0 - 0.6 * lichen * (1.0 - lichen));
    albedo = mix(mix(albedo, crust, lichen), uMoss.rgb * mix(0.65, 1.35, pile), moss);
    cavity = mix(mix(cavity, 1.0, 0.6 * lichen), mix(0.6, 1.0, pile), moss);
    bent = normalize(mix(bent, ns, max(moss, 0.6 * lichen)));
    if (moss > 0.0 && shoots > 0.0) bent = bumped(bent, 0.0015 * tuft * moss * shoots);
  }
`;

/**
 * Moss and lichen over the bark (BarkExtras.moss, lichen): each layer's share at a point, as
 * PlantOutput's BarkEpiphyte gives it, in patches of value noise on the tube's surface; far
 * off (patchy false) its mean.
 */
export const EpiphyteGlsl = `
  uniform vec4 uMoss, uLichen;         // colour (linear), cover01 (0: none)
  uniform vec4 uMossAt, uLichenAt;     // upward01, shade01, the stem radius it covers fully from (m), its patches' size (m)
  uniform vec4 uMossForm, uLichenForm; // furrowToRidgeRatio, halfHeightM (0 none), patchiness01
  float eHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float eNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(eHash(i), eHash(i + vec3(1, 0, 0)), f.x), mix(eHash(i + vec3(0, 1, 0)), eHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(eHash(i + vec3(0, 0, 1)), eHash(i + vec3(1, 0, 1)), f.x), mix(eHash(i + vec3(0, 1, 1)), eHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  // (at height y (m) over the ground; near: \`crevice\` the bark's depth there 0..1, \`rag\` 0..1
  // fine noise that frays the patches' edges)
  float epiphyteShare(vec4 layer, vec4 at, vec4 form, vec3 n, vec4 bark, float ao, float y, bool patchy, float seed, float crevice, float rag) {
    if (layer.a <= 0.0 || bark.w <= 0.0) return 0.0;
    float upward = mix(1.0, clamp(0.5 + n.y, 0.0, 1.5), at.x);
    float shaded = mix(1.0, 2.0 * (1.0 - clamp(ao, 0.0, 1.0)), at.y);
    float rising = form.y > 0.0 ? exp2(-max(y, 0.0) / form.y) : 1.0;
    float r = length(bark.xy);
    float density = clamp(layer.a * upward * shaded * rising * smoothstep(0.25 * at.z, at.z, r), 0.0, 1.0);
    if (!patchy) return bark.w * density;
    float here = density * (1.0 + (form.x - 1.0) * crevice);
    vec3 q = bark.xyz / at.w + seed;
    float patches = 0.65 * eNoise(q) + 0.35 * eNoise(q * 2.7 + 17.0);
    return bark.w * mix(clamp(here, 0.0, 1.0), smoothstep(-0.04, 0.04, here - patches + 0.2 * (rag - 0.5)), form.z);
  }
`;

export const FsMainOf = (bark: boolean | 'far', inst = false, ripens = false) => `#version 300 es
  precision highp float;
  in vec3 vN, vC, vW, vP;
  in float vOrd, vAO;
  ${FrameGlsl}
  uniform vec4 uMat;                   // the part's glTF material (PlantOutput.materials): roughness, diffuse transmission, double-sided
  uniform vec3 uSSS;                   // diffuseTransmissionColorFactor (linear)
  uniform vec4 uSheen;                 // KHR_materials_sheen: colour (linear), roughness
  uniform vec2 uCoat;                  // KHR_materials_clearcoat: factor, roughness
  ${inst ? 'flat in float vNormalUp;\n  #define uNormalUp vNormalUp' : 'uniform float uNormalUp;'}   // instances: their normals' tilt to the sky for diffuse light (InstanceSet.normalUp)
  uniform vec4 uAbaxial;               // leaves: the underside's albedo over the upper's (rgb), on (a)
  ${inst ? CardTestGlsl : ''}
  ${bark ? '' : `in vec2 vUV;
  uniform sampler2D uVein;             // the leaves' vein texture (Material.normalTexture): normal (rgb), light passed (a)
  uniform vec2 uVeinOn;                // its normal map on (x), its transmission's (y)
  uniform sampler2D uUnder;            // the leaves' underside (Material.underside): normal (rg), sori's cover (b), light passed (a)
  uniform vec4 uUnderOn;               // the sori's colour (rgb), on (a)
  // a fruit's skin and petals (PartMaterial fruitSkin, petals): their patterns (PlantMaterials.fruitSkin, petals)
  uniform sampler2D uSkin, uSkinN, uPetal;
  uniform vec4 uSkinOn;                // pattern on, relief on, blush01, stripeContrast01
  uniform vec4 uBlush;                 // blushColor, blushStreaks01
  uniform vec3 uBlushToward, uRusset, uLenticel, uNetting;
  uniform vec4 uPetalOn;               // on, edgeTranslucency01, lobeCount
  uniform vec3 uPetalVein, uPetalEye, uPetalSpot;
  ${inst || ripens ? 'flat in float vRipe;' : 'const float vRipe = 1.0;'}
  // the vein texture's normal (rgb: along +u, -v, out) in the frame of the surface's uv, from
  // how the point and its uv change between pixels (the surface's own directions round u and v)
  vec3 veined(vec3 N, vec3 m) {
    vec3 dpx = dFdx(vP), dpy = dFdy(vP); vec2 dux = dFdx(vUV), duy = dFdy(vUV);
    vec3 py = cross(dpy, N), px = cross(N, dpx);
    vec3 T = py * dux.x + px * duy.x, B = py * dux.y + px * duy.y;
    if (dot(T, T) < 1e-24 || dot(B, B) < 1e-24) return N;
    return normalize(normalize(T) * m.x - normalize(B) * m.y + N * m.z);
  }`}
  out vec4 oCol;
  ${LightGlsl}
  ${bark ? EpiphyteGlsl : ''}
  ${bark ? 'in float vGroove;' : ''}
  ${bark === 'far' ? 'in vec4 vBark; in vec4 vJoint; uniform vec3 uBark, uBark2; uniform vec4 uBarkOld, uBarkYoung, uBarkOuter; uniform float uBarkOldKind; uniform vec2 uJointBark;' : bark ? BarkGlsl : ''}
  ${bark ? '' : `in vec3 vHair; in float vShellFade;
  uniform vec4 uShell;                 // a shell of hairs (ShellGlsl's)
  uniform vec4 uHair;                  // their colour (linear albedo), cover
  vec4 hHash(vec3 p) { vec4 q = fract(vec4(p.xyzx) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }`}
  vec3 V0() { return normalize(uEye - vP); }
  void main() {
    ${inst ? 'cardTest(vUV);' : ''}
    float coverage = 1.0;   // (a shell's: the share of the pixel its hairs cover, blended over the shells under it)
    ${bark ? '' : `if (uShell.x > 0.0) {
      if (vShellFade <= 0.0) discard;
      // Unresolved, the hairs' layer covers cover01⁴ of the surface seen square on (cover01 is
      // how dense they are: a hispid leaf at 0.6 about an eighth, a felt or a kiwi's fur at 0.9
      // about two thirds), more seen aslant (through more of them), each shell its share. Resolved
      // (over six pixels long; blended in from three), strands: one from each of cover01 of the
      // cells of a grid a third of their length across, thinning to its tip and leaning a little,
      // opaque where over a pixel across, else drawn half a pixel wide at its width's share
      float spacing = uShell.y / 3.0, radius = spacing * 0.16 * (1.0 - 0.75 * uShell.x), pixel = length(fwidth(vHair));
      float dense = uHair.a * uHair.a, layer = 1.0 - pow(1.0 - min(dense * dense, 0.999), 1.0 / max(0.25, abs(dot(normalize(vN), V0()))));
      float resolved = smoothstep(3.0, 6.0, uShell.y / max(pixel, 1e-9)), strand = 0.0;
      if (resolved > 0.0) {
        float drawn = max(radius, 0.5 * pixel);
        vec3 cell = floor(vHair / spacing);
        vec4 h = hHash(cell);
        vec3 root = (cell + 0.2 + 0.6 * h.xyz) * spacing + (hHash(cell + 7.0).xyz - 0.5) * (uShell.x * spacing * 0.8);
        float off = length(vHair - root);
        if (h.w <= uHair.a && off <= drawn) strand = radius > pixel ? 1.0 : radius / drawn * (1.0 - smoothstep(0.5 * drawn, drawn, off));
      }
      coverage = mix(1.0 - pow(1.0 - layer, 1.0 / max(1.0, uShell.w)), strand, resolved) * vShellFade;
      if (coverage <= 0.0) discard;
    }`}
    // a sheet is lit on the side facing the viewer; a closed solid by its own normals
    // diffuse light by the canopy's softened normal; gloss by the surface's own, or a glossy
    // leaf seen side on would mirror the sky all over
    bool backFace = uMat.z > 0.5 && !gl_FrontFacing;
    vec3 n0 = normalize(vN);
    float passed = 1.0;   // the share of the transmission passed (a vein holds some back)
    vec3 tinted = vC; float matte = 0.0;   // (a fruit's russet and netting: matte cork)
    ${inst && !bark ? 'if (vCard >= 0.0) n0 = veined(n0, cardNormal(vUV));' : ''}
    float soriCover = 0.0;
    ${bark ? '' : `if (uVeinOn.x > 0.5) {
      vec4 t = texture(uVein, vUV);
      // (seen from beneath: the underside's own relief, and its sori)
      if (backFace && uUnderOn.a > 0.5) {
        vec4 b = texture(uUnder, vUV);
        vec2 m = b.xy * 2.0 - 1.0;
        t.xyz = vec3(b.xy, 0.5 + 0.5 * sqrt(max(0.0, 1.0 - dot(m, m))));
        soriCover = b.z;
      }
      n0 = veined(n0, t.xyz * 2.0 - 1.0);
      if (uVeinOn.y > 0.5) passed = t.a;
    }
    if (uSkinOn.x + uSkinOn.z > 0.0) {
      vec4 m = uSkinOn.x > 0.5 ? texture(uSkin, vUV) : vec4(0.0);
      tinted *= 1.0 - uSkinOn.w * m.r;
      if (uSkinOn.z > 0.0) {
        // the sunny side, and the crown's outer side as far as the fruit stands off the plant's axis
        vec3 outward = vec3(vP.x, 0.0, vP.z); float off = length(outward);
        vec3 toward = normalize(uBlushToward + (off > 1e-4 ? outward / off : vec3(0.0)) * (0.8 * smoothstep(0.1, 0.6, off)));
        float lit = vRipe * smoothstep(0.25, 0.9, vAO), edge = 1.0 - 2.0 * uSkinOn.z * lit;
        float b = smoothstep(edge - 0.3, edge + 0.3, dot(n0, toward)) * smoothstep(0.0, 0.3, lit) * mix(1.0, m.r, uBlush.a);
        tinted = mix(tinted, uBlush.rgb, b);
      }
      tinted = mix(mix(mix(tinted, uRusset, m.g), uLenticel, m.b), uNetting, m.a);
      matte = max(m.g, m.a);
      if (uSkinOn.y > 0.5) n0 = veined(n0, texture(uSkinN, vUV).xyz * 2.0 - 1.0);
    } else if (uPetalOn.x > 0.5) {
      // (a corolla tube's u runs round it, a lobe a unit: the texture repeats)
      vec4 m = texture(uPetal, vUV);
      tinted = mix(mix(mix(tinted, uPetalEye, m.b), uPetalVein, m.r), uPetalSpot, m.g);
      passed *= 1.0 + 1.5 * uPetalOn.y * m.a;
    }`}
    vec3 nb = normalize(mix(n0, vec3(0.0, 1.0, 0.0), uNormalUp));
    vec3 n = backFace ? -nb : nb, ns = backFace ? -n0 : n0;
    vec3 albedo = tinted; float cavity = 1.0;
    ${bark ? '' : `if (uShell.x > 0.0) {
      albedo = uHair.rgb;
      cavity = mix(0.4, 1.0, uShell.x);   // (a hair's foot in its fellows' shade)
    }
`}    ${bark === 'far' ? `
    // (bark too small on screen for its pattern: its colours' mean, as fsMain(true) far off)
    float old = uBarkOld.a > 0.0 ? vBark.w * smoothstep(0.85, 1.15, length(vBark.xy) / uBarkOld.a) : 0.0;
    float young = uBarkYoung.a > 0.0 ? vBark.w * (1.0 - smoothstep(0.8, 1.25, length(vBark.xy) / uBarkYoung.a)) : 0.0;
    float share = (old > 0.5 ? uBarkOldKind : uBark.x) > 0.5 ? vBark.w * smoothstep(0.2, 0.8, length(vBark.xy) / uBark.y) : 0.0;
    albedo = mix(mix(mix(mix(vC, uBarkYoung.rgb, young), uBarkOuter.rgb, uBarkOuter.a * (1.0 - old) * share), uBarkOld.rgb, old), uBark2, 0.1 * share);
    albedo = mix(mix(albedo, uLichen.rgb, epiphyteShare(uLichen, uLichenAt, uLichenForm, n0, vBark, vAO, vP.y, false, 0.0, 0.0, 0.5)), uMoss.rgb, epiphyteShare(uMoss, uMossAt, uMossForm, n0, vBark, vAO, vP.y, false, 0.0, 0.0, 0.5));
    // (a joint's crotch ridge and its collar's folds: their shade only, the folds' mean, as fsMain(true)'s)
    float jx = clamp(vJoint.x, 0.0, 1.0);
    albedo *= (1.0 - 0.45 * uJointBark.x * sin(3.14159265 * min(1.0, jx / 0.3)) * vJoint.y) * (1.0 - 0.15 * uJointBark.y * (1.0 - jx));` : bark ? `
    vec3 bent, ns0 = ns; float height;
    barkAt(vBark, vC, ns, albedo, cavity, bent, height);
    // at a joint its parent's bark, blended into its own over its collar (TubeSet.junctionSwell):
    // by height, the higher of the two showing, so the patterns interlock as they hand over
    float x = clamp(vJoint.x, 0.0, 1.0), parentShare = 1.0 - smoothstep(0.0, 1.0, x);
    if (parentShare > 0.002) {
      vec3 albedoP, bentP; float cavityP, heightP;
      barkAt(vBarkP, vC, ns, albedoP, cavityP, bentP, heightP);
      float t = smoothstep(0.0, 1.0, clamp(1.7 * parentShare - 0.35 + 0.35 * (heightP - height), 0.0, 1.0)) * vJoint.w;
      albedo = mix(albedo, albedoP, t); cavity = mix(cavity, cavityP, t);
      bent = normalize(mix(bent, bentP, t));
    }
    ns = bent;
    // the branch bark ridge in the crotch and the folds ringing the collar (TubeSet.barkRidge, collarWrinkles)
    if (uJointBark.x + uJointBark.y > 0.0) {
      float crest = sin(3.14159265 * min(1.0, x / 0.3)) * vJoint.y, folds = cos(37.6991118 * x), fade = 1.0 - x;
      float h = vJoint.z * (uJointBark.x / 8.0 * crest + uJointBark.y / 40.0 * fade * min(1.0, x / 0.1) * folds);
      ns = bumped(ns, h);
      albedo *= 1.0 - 0.45 * uJointBark.x * crest;
      cavity *= 1.0 - 0.3 * uJointBark.y * fade * (0.5 - 0.5 * folds);
    }
    if (ns != ns0) n = ns;` : ''}
    if (uDebug == 1) { oCol = vec4(n * 0.5 + 0.5, 1.0); return; }
    if (uDebug == 2) { oCol = vec4(vW.x, vW.y, 0.2, 1.0); return; }
    if (uDebug == 3) {
      vec3 lo = vec3(0.08, 0.16, 0.45), hi = vec3(0.98, 0.88, 0.28);
      oCol = vec4(mix(lo, hi, clamp(vAO, 0.0, 1.0)), 1.0); return;
    }
    if (uDebug == 4) {
      vec3 c0 = vec3(0.95, 0.35, 0.25), c1 = vec3(0.95, 0.78, 0.2), c2 = vec3(0.25, 0.85, 0.45), c3 = vec3(0.3, 0.65, 0.98);
      vec3 c = vOrd < 0.5 ? c0 : (vOrd < 1.5 ? c1 : (vOrd < 2.5 ? c2 : c3));
      oCol = vec4(c * (0.55 + 0.45 * max(dot(n, uLightDir), 0.0)), 1.0); return;
    }
    // Physical units (LightGlsl): reflected radiance is albedo / π × the irradiance. The
    // measured albedo is all the light a surface returns, its cuticle's or skin's specular
    // part among it (about F0 at the incidence it is measured at): the diffuse part is the
    // rest, and the specular part is drawn as its own lobe (GGX, Smith, Schlick)
    const float F0 = 0.04;
    vec3 V = normalize(uEye - vP), L = uSunDir;
    float rough = mix(uMat.x, 0.85, matte);
    // a leaf's underside (a sheet seen from behind): its own albedo, matte without the upper cuticle
    if (backFace && uAbaxial.a > 0.5) { albedo *= uAbaxial.rgb; rough = mix(rough, 1.0, 0.5); }
    ${bark ? '' : 'albedo = mix(albedo, uUnderOn.rgb, soriCover);'}
    vec3 rhoD = max(albedo * cavity - F0, vec3(0.0)) / (1.0 - F0);
    // the sun's visibility, looked up from the side of the surface it lights
    float ng = dot(ns, L);
    float vis = sunVisibility(vP, ng >= 0.0 ? ns : -ns);
    vec3 sunFront = uSunE * (max(dot(n, L), 0.0) * vis), sunBack = uSunE * (max(-dot(n, L), 0.0) * vis);
    // the canopy's light: the sky it sees and the ground's. Wood: the sky the plant leaves its
    // place (SkyVolume) and the ground's under it as the plant shades it, past its grooves
    // (vGroove); the rest: the baked light it grew in (vAO), the open ground's
    ${bark ? `float skyShare = skyVisibility(vP, n) * vGroove;
    vec3 groundL = groundBelow(vP);
    vec3 skyFront = (skyIrradiance(n) * skyShare + groundIrradiance(n, groundL) * vGroove), skyBack = (skyIrradiance(-n) * skyShare + groundIrradiance(-n, groundL) * vGroove);` : `float skyShare = vAO;
    vec3 skyFront = irradiance(n) * vAO, skyBack = irradiance(-n) * vAO;`}
    vec3 lit = rhoD / PI * (sunFront + skyFront);
    // a sheet's transmittance (diffuse transmission: factor × colour, the light through it from behind)
    lit += uMat.y * passed * uSSS / PI * (sunBack + skyBack);
    // specular: the sun's lobe, and the sky's in the mirror direction (blurred by the roughness)
    float a = max(rough * rough, 0.002), a2 = a * a;
    vec3 H = normalize(L + V);
    float NoV = max(dot(ns, V), 1e-3), NoL = max(dot(ns, L), 0.0), NoH = max(dot(ns, H), 0.0), VoH = max(dot(V, H), 0.0);
    float dd = NoH * NoH * (a2 - 1.0) + 1.0, D = a2 / (PI * dd * dd);
    float Vis = 0.5 / (NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2) + 1e-5);
    float F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);
    lit += uSunE * (D * Vis * F * NoL * vis);
    vec4 r4 = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);   // (Karis's fit of the split-sum's terms)
    vec2 ab = vec2(-1.04, 1.04) * (min(r4.x * r4.x, exp2(-9.28 * NoV)) * r4.x + r4.y) + r4.zw;
    vec3 R = reflect(-V, ns);
    vec3 env = mix(skyRadiance(R), irradiance(R) / PI, clamp(rough * 1.4, 0.0, 1.0));
    lit += env * (F0 * ab.x + ab.y) * skyShare;
    // sheen (hairs, a wax bloom): the Charlie lobe and Neubelt's visibility, as glTF's
    // sheen; the layer under it loses what the sheen takes
    float sMax = max(uSheen.r, max(uSheen.g, uSheen.b));
    if (sMax > 0.0) {
      float sa = max(uSheen.a * uSheen.a, 0.07), sinH = sqrt(max(1.0 - NoH * NoH, 0.0));
      float sD = (2.0 + 1.0 / sa) * pow(sinH, 1.0 / sa) / (2.0 * PI);
      float sV = 1.0 / (4.0 * (NoL + NoV - NoL * NoV) + 1e-3);
      lit = lit * (1.0 - 0.25 * sMax) + uSheen.rgb * (uSunE * (sD * sV * NoL * vis) + irradiance(ns) * vAO / PI * pow(1.0 - NoV, 3.0) * 0.6);
    }
    // clear coat (a smooth cuticle): a second, glossier lobe on top; what is under it loses the
    // coat's Fresnel. A leaf's upper cuticle: not on the sheet's underside, seen from behind
    float coat = backFace ? 0.0 : uCoat.x * (1.0 - matte);
    if (coat > 0.0) {
      float ca = max(uCoat.y * uCoat.y, 0.002), ca2 = ca * ca, cd = NoH * NoH * (ca2 - 1.0) + 1.0;
      float cD = ca2 / (PI * cd * cd);
      float cV = 0.5 / (NoL * sqrt(NoV * NoV * (1.0 - ca2) + ca2) + NoV * sqrt(NoL * NoL * (1.0 - ca2) + ca2) + 1e-5);
      float Fv = F0 + (1.0 - F0) * pow(1.0 - NoV, 5.0);
      lit = lit * (1.0 - coat * Fv) + coat * (uSunE * (cD * cV * F * NoL * vis) + mix(skyRadiance(R), irradiance(R) / PI, uCoat.y) * Fv * vAO);
    }
    oCol = vec4(encode(lit), coverage);
  }`;
export const FsMain = FsMainOf(false);

export const VsLine = `#version 300 es
  layout(location=0) in vec3 aPos;
  layout(location=1) in vec3 aCol;
  ${FrameGlsl}
  out vec3 vC;
  // (a little toward the eye: the grid lies on the ground's surface)
  void main() { gl_Position = uVP * vec4(aPos, 1.0); gl_Position.z -= 2e-4 * gl_Position.w; vC = aCol; }`;

export const FsLine = `#version 300 es
  precision mediump float;
  in vec3 vC; out vec4 oCol;
  void main() { oCol = vec4(vC, 1.0); }`;
