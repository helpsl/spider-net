// BUFFER D — renderer. iChannel0 = Buffer A, iChannel1 = Buffer C
// (background, same frame), iChannel2 = Buffer B (visibility, same frame).
// Float32 camera-relative math; the write is display-encoded [0,1], so an
// RGBA8 target holds it. Shades exactly what visibility names: the depth
// resolve lives in Buffer B, and this pass never intersects a surface.
//
// Shaped for an engine port. Everything a body needs is gathered into BodyInst
// by loadBody, and each shading term below is a standalone function of one body
// and one ray -- no depth, no sibling bodies, no loop state. The loops in
// mainImage are what rasterisation replaces: a draw call per body, with pixel
// coverage decided by geometry instead of a per-pixel test. The shading math
// itself ports unchanged; only what decides a pixel runs it changes --
// sections below marked "Scheduling:" are exactly that machinery and are
// deleted by the port in favour of draw calls, the depth buffer and frustum
// culling.

// DOT_PX is a PIXEL measure on purpose -- whether a body is resolved does depend
// on pixel coverage -- while the dot's drawn size and brightness are angular, so
// its appearance does not move with resolution.

// Only what varies per FRAME: holding the material here would put kilobytes
// of constant data into per-fragment storage to avoid a lookup on the one or
// two bodies that survive the reject.
struct BodyInst {
    int   idx;
    vec3  rel;        // camera-relative position
    float dist;
    float pxSize;
    float irr;        // incident sunlight relative to 1 AU
    vec3  tint;       // apparent colour as a dot, resolved in Buffer A
    vec3  surf;       // diffuse surface response less the cosine, likewise
    float glareVis;   // 1 = unobscured, 0 = hidden behind a nearer body
    float angR;       // angular radius
    float phase;      // disc-integrated Lambert phase, 1 at opposition
    float castShadow; // packed transiting-moon indices; see moonShadow
    float illScale;   // moon-illusion drawn-size factor, resolved in Buffer A
    float radius;     // the authored body radius; record data, filled by the
                      // loaders -- render code never consults bodyRad itself
};

BodyInst loadBody(int i, vec3 camLocal) {
    BodyInst b;
    b.idx = i;
    b.radius = bodyRad(i);
    b.rel = fo_decode(fetchHP(iChannel0, BODY_TEX0 + i * 3    ),
                      fetchHP(iChannel0, BODY_TEX0 + i * 3 + 1),
                      fetchHP(iChannel0, BODY_TEX0 + i * 3 + 2)) - camLocal;
    b.dist = max(length(b.rel), 1.0);

    vec4 tn = fetchHP(iChannel0, TX_TINT0 + i);
    b.tint = tn.rgb;
    b.illScale = tn.w;
    vec4 sf = fetchHP(iChannel0, TX_SURF0 + i);
    b.surf = sf.rgb;
    b.castShadow = sf.w;

    vec4 c = fetchHP(iChannel0, TX_BODY0 + i);
    b.pxSize = c.x;
    b.irr    = c.y;
    b.angR   = c.z;
    b.phase  = c.w;

    int t = i / 4;
    b.glareVis = fetchHP(iChannel0, TX_GLARE0 + t)[i - t * 4];
    return b;
}



// ---- The frame interface ----
// Everything screen-constant the renderer consumes, read ONLY through the
// accessors and struct below: at the engine port SceneState IS the frame's
// uniform block and the per-body texels ARE the per-draw records -- only
// these accessor bodies change (texel decodes become buffer reads), and
// nothing downstream moves. The loaders above alone may consult the
// authoring tables to fill record fields.
vec4 bodyReject(int i)  { return fetchHP(iChannel0, TX_BDIR0 + i); }
vec4 bodyConsts(int i)  { return fetchHP(iChannel0, TX_BODY0 + i); }
vec4 bodyPoleK(int i)   { return fetchHP(iChannel0, TX_POLE0 + i); }
vec4 clusterCone(int c) { return fetchHP(iChannel0, TX_CLUST0 + (c - 1)); }
vec4 nearSilhouette()   { return fetchHP(iChannel0, TX_NEAR); }
vec4 cometIonAct()      { return fetchHP(iChannel0, TX_COMET0); }
vec4 cometDustReach()   { return fetchHP(iChannel0, TX_COMET1); }
float bodyAtmoHR(int i) { return fetchHP(iChannel0, TX_ATMO0 + i).w; }
vec3 backgroundAt(vec2 fragCoord) {   // Buffer C's sky pass, same resolution
    return fetchHP(iChannel1, ivec2(fragCoord)).rgb;
}
vec4 visibilityAt(vec2 fragCoord) {   // Buffer B's record; see visPackDepth
    return fetchHP(iChannel2, ivec2(fragCoord));
}

struct SceneState {
    vec3  camLocal;
    vec3  fwd, right, upv;      // camera basis
    vec3  sunDir;
    float sunAngR, sunDist;
    float sunVis;               // sun's glare visibility
    vec3  sunTrans;             // extinction sun -> camera
    float adaptStops;           // night-adaptation gain, log2 stops
    int   illBody;              // moon-illusion frame: the nearest body...
    float illK;                 // ...its strength...
    vec3  illUp;                // ...and the local up it keys to
    float nearRatio;            // the near silhouette's distance ratio
    vec4  atmoList;             // resolved atmosphere bodies, -1 pads
    float grsSpin;
};

SceneState loadScene() {
    SceneState s;
    s.camLocal = fetchHP(iChannel0, TX_CAM_INT).xyz
               + fetchHP(iChannel0, TX_CAM_FRAC).xyz;
    vec4 p7    = fetchHP(iChannel0, TX_ORIENT);
    vec4 upTex = fetchHP(iChannel0, TX_UP);
    vec3 up, baseFwd, baseSide;
    baseFrame(upTex, fetchHP(iChannel0, TX_BASEFWD), up, baseFwd, baseSide);
    s.fwd   = dirFromAngles(orientYaw(p7), orientPitch(p7), baseFwd, up, baseSide);
    s.right = normalize(cross(s.fwd, up));
    s.upv   = cross(s.right, s.fwd);
    s.nearRatio = upTex.w;

    // The sun's pose from its direction texel and angular radius -- the same
    // reconstruction moonShadow uses -- because the wide position decode is
    // screen-constant work per pixel. Exact on fp32 buffers; 0.05% of
    // distance on an fp16 target.
    s.sunDir  = bodyReject(0).xyz;
    s.sunAngR = bodyConsts(0).z;
    s.sunDist = bodyRad(0) / max(sin(s.sunAngR), 1e-9);
    s.sunVis  = fetchHP(iChannel0, TX_GLARE0).x;
    vec4 st   = fetchHP(iChannel0, TX_SUNTRANS);
    s.sunTrans = st.rgb; s.adaptStops = st.w;

    // Moon illusion frame; see MOON_ILLUSION. The nearest body supplies the
    // local horizon; its own disc is the ground and is never scaled. hud.w is
    // the M-key toggle, inverted so a stale buffer defaults on.
    vec4 hud  = fetchHP(iChannel0, TX_HUD);
    s.illBody = int(hud.y + 0.5);
    s.illK    = hud.z * (1.0 - hud.w) * MOON_ILLUSION;
    s.illUp   = -bodyReject(s.illBody).xyz;

    s.atmoList = fetchHP(iChannel0, TX_ATMOA);
    s.grsSpin  = fetchHP(iChannel0, TX_ADAPT).z;
    return s;
}

// From Buffer A. Unused fetches are stripped, so a caller wanting only the
// Rayleigh half does not pay for the Mie texel.
void bodyAtmo(int i, out vec3 betaR, out vec3 betaM, out float hR, out float hM) {
    vec4 a = fetchHP(iChannel0, TX_ATMO0 + i);
    vec4 m = fetchHP(iChannel0, TX_ATMO1 + i);
    betaR = a.rgb * (1.0 / BETA_SCALE); hR = a.w;
    betaM = m.rgb * (1.0 / BETA_SCALE); hM = m.w;
}

// Derived, not stored: the radius runs to 5.9e7, past fp16, while the scale
// height it is built from does not.
float bodyRAtm(float radius, float hR) { return radius + ATMO_SCALE_HEIGHTS * hR; }

// ---- Phase functions ----
float getRayleighPhase(float mu) { return 3.0 / (16.0 * pi) * (1.0 + mu * mu); }
float getMiePhase(float mu) {
    float g = 0.76; float g2 = g * g;
    float x = 1.0 + g2 - 2.0 * g * mu;
    return 3.0 / (8.0 * pi) * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * (x * sqrt(x)));
}

// ---- Rings ----
// A flat annulus in the equatorial plane, which is what the pole vector is for.
// No rotation PHASE is needed: an annulus is the same whatever longitude faces
// you, so the ring is static while the planet under it is not.

float hg(float mu, float g) {
    float g2 = g * g;
    float x  = 1.0 + g2 - 2.0 * g * mu;
    return (1.0 - g2) / (4.0 * pi * x * sqrt(x));
}

// Normalised so isotropic reads 1: backscatter 2.1, side 0.6, forward 7.9. The
// forward lobe is why a backlit ring glows rather than going black -- without it
// the B ring transmits 7e-6 at the current opening and reads as a silhouette.
float ringPhase(float mu) {
    return (RING_P_BACK * hg(mu, -RING_G_BACK)
         + (1.0 - RING_P_BACK) * hg(mu, RING_G_FWD)) * 4.0 * pi;
}

// Normal optical depth at r, in body radii. A running sum of steps, so each
// boundary is one smoothstep and the regions cannot disagree.
float ringTauSat(float r) {
    float w = RING_EDGE;
    return RING_TAU_C                * smoothstep(RING_C0   - w, RING_C0   + w, r)
         + (RING_TAU_B - RING_TAU_C) * smoothstep(RING_B0   - w, RING_B0   + w, r)
         + (RING_TAU_D - RING_TAU_B) * smoothstep(RING_CAS0 - w, RING_CAS0 + w, r)
         + (RING_TAU_A - RING_TAU_D) * smoothstep(RING_CAS1 - w, RING_CAS1 + w, r)
         - RING_TAU_A                * smoothstep(RING_A1   - w, RING_A1   + w, r);
}

// A narrow annulus, widened to the caller's sampling footprint with the
// EQUIVALENT WIDTH (tau x width) conserved: a sub-pixel thread dims its
// pixel by its true blocked fraction instead of point-sampled full-tau
// speckle, and full contrast returns once the footprint shrinks inside the
// real width. Exact for thin tau, a mild overestimate where an opaque ring
// meets a grazing view -- monotone and alias-free everywhere.
float ringAnnulus(float r, float c, float hw, float tau, float aaW) {
    float hwE = max(hw, aaW);
    float tE  = tau * hw / hwE;
    return tE * (smoothstep(c - hwE - RING_EDGE, c - hwE + RING_EDGE, r)
               - smoothstep(c + hwE - RING_EDGE, c + hwE + RING_EDGE, r));
}

// Per-body profile; aaW is the caller's radial footprint at the sample, in
// body radii. Saturn's regions dwarf any real footprint while the planet is
// resolved, so its profile ignores it. `i` is a cheap runtime branch.
float ringTau(int i, float r, float aaW) {
    if (i == RING_BODY)   return ringTauSat(r);
    if (i == RING_BODY_U) return ringAnnulus(r, URING_R_654, URING_HW_654, URING_TAU_654, aaW)
                               + ringAnnulus(r, URING_R_AB,  URING_HW_AB,  URING_TAU_AB,  aaW)
                               + ringAnnulus(r, URING_R_EGD, URING_HW_EGD, URING_TAU_EGD, aaW)
                               + ringAnnulus(r, URING_R_EPS, URING_HW_EPS, URING_TAU_EPS, aaW);
    if (i == RING_BODY_N) return ringAnnulus(r, NRING_R_LEV, NRING_HW_LEV, NRING_TAU_LEV, aaW)
                               + ringAnnulus(r, NRING_R_ADA, NRING_HW_ADA, NRING_TAU_ADA, aaW);
    return 0.0;
}

vec3 ringCol(int i) {
    return (i == RING_BODY_U) ? URING_COL
         : (i == RING_BODY_N) ? NRING_COL : RING_COL;
}

// Sunlight reaching `p` after crossing the ring plane: the band the rings cast
// across the planet. Used the other way too, for the planet's shadow on them.
// Callers gate on the material's ringOuter; `i` only selects the profile.
float ringShadow(int i, float rGnd, vec3 p, vec3 bodyCentre, vec3 sunDir) {
    vec3 axis = bodyPoleK(i).xyz;
    float dn = dot(sunDir, axis);
    if (abs(dn) < 1e-4) return 1.0;                  // sun in the ring plane
    float t = dot(bodyCentre - p, axis) / dn;
    if (t <= 0.0) return 1.0;                        // plane is behind the light
    float r = length(p + sunDir * t - bodyCentre) / rGnd;
    // The surface pixel's footprint carried up to the ring plane; sub-pixel
    // ring shadows strobe across the disc without it.
    float aaW = length(p) * (1.0 / iResolution.y) / (rGnd * max(abs(dn), 0.1));
    return exp(-ringTau(i, r, aaW) / abs(dn));
}

// Returns false if the ray misses the annulus or the planet hides it.
bool bodyRings(BodyInst b, vec3 rd, vec3 sunPos, float maxDist,
               out vec3 col, out float alpha) {
    vec3  axis = bodyPoleK(b.idx).xyz;
    float rGnd = b.radius;
    col = vec3(0.0); alpha = 0.0;
    float dn = dot(rd, axis);
    if (abs(dn) < 1e-6) return false;                // edge on
    float t = dot(b.rel, axis) / dn;
    if (t <= 0.0 || t >= maxDist) return false;      // behind us, or behind the planet
    vec3  p = rd * t;
    float r = length(p - b.rel) / rGnd;
    float muV = max(abs(dn), 0.02);                  // view obliquity to the plane
    // This pixel's radial footprint on the plane: one pixel of ray spread at
    // the hit, stretched by the obliquity. What the narrow annuli widen to.
    float aaW = t * (1.0 / iResolution.y) / (rGnd * muV);
    float tau = ringTau(b.idx, r, aaW);
    if (tau <= 0.0) return false;

    vec3  sunDir = normalize(sunPos - p);
    float muS = max(abs(dot(sunDir, axis)), 0.02);
    alpha = 1.0 - exp(-tau / muV);

    // Single scattering through a slab, exactly: reflection when sun and eye are
    // the same side, transmission when not. Decaying exponentials only -- the
    // equal form exp(-tau/muV)(1 - exp(-tau*k))/k builds an exp(+60) intermediate
    // at grazing sun. dk -> 0 is sun and eye both grazing together.
    float iS = 1.0 / muS, iV = 1.0 / muV;
    bool  lit = (dot(-b.rel, axis) * dot(sunPos - b.rel, axis)) > 0.0;
    float f;
    if (lit) {
        f = (1.0 - exp(-tau * (iS + iV))) / (iS + iV);
    } else {
        float dk = iV - iS;
        f = (abs(dk) < 1e-4) ? tau * exp(-tau * iV)
                             : (exp(-tau * iS) - exp(-tau * iV)) / dk;
    }
    // What makes the two faces look nothing alike: the lit side is backscatter
    // near opposition, the unlit side is straight down the diffraction lobe.
    f *= iV * ringPhase(dot(rd, sunDir));

    // The planet's shadow on the rings, plus Buffer A's occlusion state.
    float shadow = (raySphereIntersect(p, sunDir, b.rel, rGnd).x > 0.0) ? 0.0 : 1.0;
    col = ringCol(b.idx) * f * RING_SUN * b.irr * shadow * b.glareVis;
    return true;
}

// ---- Per-body shading ----


// A moon's shadow on its primary. Buffer A packs the (at most two) transiting
// moons' indices into castShadow (hi*45+lo, 0 none), so this evaluates them
// directly rather than scanning the moon roster per pixel. Each position
// comes from the direction texel and the angular radius rather than a
// position decode -- two fetches and no fo_decode, and the 0.05% distance
// error is a fraction of the shadow's width.
float moonShadow(BodyInst b, vec3 p, vec3 sunDir) {
    if (b.castShadow < 0.5) return 1.0;
    int lo = int(mod(b.castShadow, 45.0) + 0.5);
    int hi = int(b.castShadow * (1.0 / 45.0));
    float v = 1.0;
    for (int k = 0; k < 2; k++) {
        int m = (k == 0) ? lo : hi;
        if (m < FIRST_MOON) continue;               // hi is 0 with one transit
        vec3  md  = bodyReject(m).xyz;
        float ma  = bodyConsts(m).z;
        float rad = bodyRad(m);   // the transit record's radius; loader-class
        vec3  d   = p - md * (rad / max(sin(ma), 1e-9));
        float t   = dot(d, sunDir);
        if (t > 0.0) continue;                      // p is sunward of the moon
        // Penumbra is the sun's angular radius at this orbit across the throw,
        // so it widens with the gap exactly as the real one does.
        float pen = max(-t * SUN_ANG_R_1AU * sqrt(b.irr), rad * 0.02);
        v *= smoothstep(rad - pen, rad + pen, length(d - sunDir * t));
    }
    return v;
}

// Returns false on a miss; `t` is resolved against everything else by the caller.
// Lambert reaching true black at the terminator: real night-side sources are
// ~1e-6 of sunlight, so any ambient floor is orders too bright and costs every
// body its crescent. lightDir is surface -> sun, not camera -> sun -- they
// differ by the phase angle, ~47 deg for Venus from Earth.
// rScale is the moon illusion's drawn-size factor, 1 when off; a uniform
// radius scale, so shading and the oblate machinery are unaffected.
// What the surface looks like at a hit visibility already resolved: no
// intersection, no depth comparison. After a port this is the fragment
// shader, run once on the surface the depth buffer named.
vec3 bodyShade(BodyInst b, float t, vec3 rd, vec3 sunPos) {
    Material mat = bodyMaterial(b.idx);
    // The normal is the ellipsoid gradient: polar component scaled k^2.
    vec4  pk   = bodyPoleK(b.idx);
    vec3  axis = pk.xyz;
    float k    = pk.w;
    vec3  col;
    vec3 p = rd * t;
    vec3 n = normalize(oblScale(oblScale(p - b.rel, axis, k), axis, k));
    vec3 lightDir = normalize(sunPos - p);
    float sNdl  = dot(n, lightDir);        // signed: the skylight ramp reads it
    float ndl   = max(sNdl, 0.0);
    float shade = ndl;
    // Regolith backscatters -- Lommel-Seeliger, which is why the real full
    // Moon is a flat disc where Lambert would limb-darken. 4/3 keeps the
    // disc-integrated flux on the Lambert calibration; the surge rides on top,
    // exactly as lsPhase carries both on the sprite side.
    if (!mat.hasAtmosphere) {
        float ndv = max(dot(n, -rd), 0.0);
        shade = (4.0 / 3.0) * ndl / max(ndl + ndv, 1e-4)
              * oppositionSurge(dot(lightDir, -rd));
    }
#if PERF_MUTE != 3
    if (shade > 0.0 && mat.ringOuter > 0.0)
        shade *= ringShadow(b.idx, b.radius, p, b.rel, lightDir);
    if (shade > 0.0) shade *= moonShadow(b, p, lightDir);
#endif
    vec3 surf = b.surf;
#if PERF_MUTE != 3
    if (mat.bands.y > 0.0) surf *= giantBands(mat.bands, dot(n, axis));
    if (mat.hasGRS)        surf *= grsSpot(n, axis, dot(n, axis));
#endif
    col = surf * shade;
    // Skylight; see SKY_AMB. After the shadow terms: an eclipse or ring
    // shadow blocks the direct sun, not the sky hemisphere.
    if (mat.hasAtmosphere) {
        vec3 aR, aM; float ahr, ahm;
        bodyAtmo(b.idx, aR, aM, ahr, ahm);
        col += surf * normalize(aR + 1e-9)
             * (SKY_AMB * smoothstep(SKY_AMB_LO, SKY_AMB_HI, sNdl));
    }
    // Ocean glint; see GLINT_*. `shade` carries the cosine and both shadows,
    // so an eclipse dims the sparkle, and the atmosphere pass reddens it
    // through the same transmittance as the surface under it.
#if PERF_MUTE == 3
    if (false) {
#else
    if (mat.hasGlint && shade > 0.0) {
#endif
        vec3  hv  = normalize(lightDir - rd);
        float ndv = max(dot(n, -rd), 0.0);
        float F   = GLINT_F0 + (1.0 - GLINT_F0) * pow(1.0 - ndv, 5.0);
        col += vec3(F * GLINT_SEA * (GLINT_POW + 8.0) / 8.0
                    * pow(max(dot(n, hv), 0.0), GLINT_POW)
                    * shade * b.irr * EXPOSURE);
    }
    return col;
}

// Small disc: an additive tint over the lit part, no marching. The sun term uses
// the shell entry normal, so it stops at the terminator.
// Analytic stand-in for the march under SCATTER_PX, calibrated against its
// disc average at the handoff: vertical optical depth times phase, and 1.2
// carries the slant-path excess and the MS lift. Within ~30% of the march
// across phases and channels, against the 12x the old magic constants were
// under by. The per-pixel entry ndl stands in for the lit fraction.
vec3 bodyAtmoTint(BodyInst b, vec3 rd, vec3 sunPos, float maxDist) {
    vec3 betaR, betaM; float hR, hM;
    bodyAtmo(b.idx, betaR, betaM, hR, hM);
    vec2 hit = raySphereIntersect(vec3(0.0), rd, b.rel, bodyRAtm(b.radius, hR));
    if (hit.y <= 0.0 || hit.x <= 0.0 || hit.x >= maxDist) return vec3(0.0);
    vec3 p = rd * hit.x;
    vec3 n = normalize(p - b.rel);
    vec3 lightDir = normalize(sunPos - p);
    float mu = dot(rd, normalize(sunPos - b.rel));
    return (betaR * (hR * getRayleighPhase(mu)) + betaM * (hM * getMiePhase(mu)))
         * (1.2 * SUN_INTENSITY * b.irr * max(dot(n, lightDir), 0.0));
}

// Scattering march through the atmosphere shell: single scattering, with the
// MS_GAIN indirect lobe folded into the attenuation.
vec3 bodyScattering(BodyInst b, vec3 ro, vec3 rd, vec3 sunPos, float maxDist,
                    out vec3 transmittance) {
    // Sun direction AT THE BODY, not at the camera: they differ by camera-to-body
    // over body-to-sun, which at this path's LOD threshold is 0.91 deg for Jupiter
    // against a 0.32 deg disc -- the terminator would land off the planet while
    // the surface under it stayed right. At the centre the residual is ~1e-7 rad.
    vec3 betaR, betaM; float hR, hM;
    bodyAtmo(b.idx, betaR, betaM, hR, hM);
    // Ozone extinguishes but never scatters, so it joins betaR only inside the
    // attenuation exponents, not the source term. See BETA_O.
    vec3 betaE = betaR + (bodyMaterial(b.idx).hasOzone ? BETA_O : vec3(0.0));
    // The whole march runs in the oblate frame: Saturn's squash is 8x the
    // atmosphere's thickness, so a spherical shell would float 5,700 km above
    // the poles. Altitude contours follow the squash, as the real ones do; the
    // anisotropic scale distorts slant paths by at most f, under the march's
    // own error.
    vec4  pk   = bodyPoleK(b.idx);
    vec3  axis = pk.xyz;
    float k    = pk.w;
    float rGnd = b.radius;
    vec3 sunDir = normalize(sunPos - b.rel);
    vec3 sunDirS = normalize(oblScale(sunDir, axis, k));
    vec2 atmHit = rayOblateIntersect(ro, rd, b.rel, bodyRAtm(b.radius, hR), axis, k);
    vec2 gndHit = rayOblateIntersect(ro, rd, b.rel, rGnd, axis, k);

    float tMin = max(atmHit.x, 0.0);
    float tMax = min(atmHit.y, maxDist);
    if (gndHit.x > 0.0 && gndHit.x < tMax) tMax = gndHit.x;
    if (tMax <= tMin) { transmittance = vec3(1.0); return vec3(0.0); }

    // Sun rays use analytic getOptDepth, not a nested march, which would badly
    // undersample the long paths on the giants. Fixed midpoint sampling is
    // deliberate: twelve steps quantise the optical depth but not visibly, and a
    // per-pixel offset to break that up reads as a weave across the whole sky.
    // Do not jitter without an artifact to point at.
    float stepSize = (tMax - tMin) / float(STEPS_PRIMARY);
    float tCurrent = tMin;
    float mu = dot(rd, sunDir);
    float phaseR = getRayleighPhase(mu), phaseM = getMiePhase(mu);
    float optDepthR = 0.0, optDepthM = 0.0;
    vec3 totalScattering = vec3(0.0);

    for (int i = 0; i < STEPS_PRIMARY; ++i) {
        vec3 pos = ro + rd * (tCurrent + stepSize * 0.5);
        vec3 qs  = oblScale(pos - b.rel, axis, k);
        float rs = length(qs);
        float height = max(rs - rGnd, 0.0);
        // Density x step, not the scale heights they are built from.
        float eR = exp(-height / hR), eM = exp(-height / hM);
        float dR = eR * stepSize, dM = eM * stepSize;
        optDepthR += dR; optDepthM += dM;

        // Sun visibility by local horizon angle rather than a hard intersect:
        // cheaper, and the soft edge is MS_HORIZON's job. The window sits
        // ABOVE the horizon: faded in from below, every admitted sample
        // carried a grazing or through-ground optical depth -- spectrally deep
        // red -- and painted twilight pink. Chapman runs in the scaled frame,
        // where the shell is spherical.
        float muSun = dot(qs / rs, sunDirS);
        float muH   = -sqrt(max(1.0 - (rGnd * rGnd) / (rs * rs), 0.0));
        float vis   = smoothstep(muH, muH + MS_HORIZON, muSun);
        if (vis > 0.0) {
            // The sample's own densities feed Chapman, and exp(-tau) is the
            // wide lobe squared twice (MS_SPREAD is exactly 1/4): together
            // they halve the march's transcendentals, bit-exactly.
            float sunOdR = getOptDepthD(eR, rs, muSun, rGnd, hR);
            float sunOdM = getOptDepthD(eM, rs, muSun, rGnd, hM);
            vec3 tau = betaE * (optDepthR + sunOdR) + betaM * (optDepthM + sunOdM);
            // Direct lobe plus the wide indirect lobe; see MS_GAIN. Deep in
            // twilight the direct term is gone and this IS the sky.
            vec3 a4 = exp(-tau * MS_SPREAD);
            vec3 a2 = a4 * a4;
            vec3 atten = (a2 * a2 + MS_GAIN * a4) * (vis / (1.0 + MS_GAIN));
            totalScattering += (betaR * dR * phaseR + betaM * dM * phaseM) * atten;
        }
        tCurrent += stepSize;
    }
    transmittance = exp(-(betaE * optDepthR + betaM * optDepthM));
    // irr scales to the planet's own orbit, not Earth's solar constant.
    return totalScattering * SUN_INTENSITY * b.irr;
}

// ---- Comet coma and tails (constants at the comet CONFIG block) ----
// Analytic glows fed by Buffer A's TX_COMET state: midpoint samples down each
// straight tail axis, gaussian in radius, flaring toward the tip and fading
// along the length, plus one gaussian for the coma. Each sample depth-tests
// against the resolved scene, so a crossing planet carves the tail
// per-sample; the term joins baseColor ahead of the atmosphere pass and
// extinguishes like any sky light.
vec3 cometTails(vec3 rd, vec3 nucleus, vec3 ionDir, vec3 dustDir, float act,
                float depth) {
    vec3  col   = vec3(0.0);
    float scale = sqrt(act);
    for (int tail = 0; tail < 2; tail++) {
        vec3  T  = (tail == 0) ? ionDir : dustDir;
        float L  = ((tail == 0) ? COMET_L_ION : COMET_L_DUST) * scale;
        float w1 = ((tail == 0) ? COMET_W_ION : COMET_W_DUST) * scale;
        vec3  C  = (tail == 0) ? COMET_COL_ION : COMET_COL_DUST;
        for (int k = 0; k < 8; k++) {
            float s  = (float(k) + 0.5) * (1.0 / 8.0);
            vec3  q  = nucleus + T * (s * L);
            float tq = dot(q, rd);
            if (tq <= 0.0 || tq >= depth) continue;
            float dp  = length(q - rd * tq);
            float sig = mix(COMET_W0, w1, s);
            col += C * (exp(-0.5 * dp * dp / (sig * sig))
                        * (1.0 - s) * (L / (8.0 * sig)));
        }
    }
    float tq = dot(nucleus, rd);
    if (tq > 0.0 && tq < depth) {
        float dp  = length(nucleus - rd * tq);
        float sig = COMET_W_COMA * scale;
        col += COMET_COL_DUST * (2.0 * exp(-0.5 * dp * dp / (sig * sig)));
    }
    return col * (COMET_LEVEL * act);
}

// ---- Sun ----
// Emissive, and tested by angular size rather than intersection because
// raySphereIntersect dies to fp32 cancellation past roughly Jupiter. Never drawn
// narrower than SUN_MIN_R, an ANGLE matched to the star PSF, so once unresolved
// it is a point source with a star's frame-fixed footprint. cover^2 conserves
// energy across that floor -- their RESOLUTION behaviour is aligned, not their
// absolute levels, which sit ~7 orders apart under the fixed EXPOSURE.

float sunBrightness(float sinSunR) {
    float cover = clamp(sinSunR / SUN_MIN_R, 0.0, 1.0);
    return SUN_INTENSITY * 1.5 * max(cover * cover, 0.02);
}

// Edge softness is STAR_PSF: a sampling width would put the drawn size back on
// the pixel grid. Limb darkening is per channel -- the limb shows shallower,
// cooler gas, so it darkens more in blue and the rim reads warm. u is the
// linear law at ~650/550/450 nm; 1/(1 - u/3) renormalises each channel so the
// disc flux the scene is calibrated against is conserved. Faded out under
// SUN_MIN_R, below which this is a PSF and not a sphere. Only visible on a
// disc dim enough to escape TM_XTALK -- far out, or reddened through an
// atmosphere -- exactly when the real structure shows.
vec3 sunDiscMask(vec3 rd, vec3 sunDir, float sinSunR) {
    if (dot(rd, sunDir) <= 0.0) return vec3(0.0);
    float r = max(sinSunR, SUN_MIN_R);
    float sinAng = length(cross(rd, sunDir));
    float mask = 1.0 - smoothstep(r - STAR_PSF, r + STAR_PSF, sinAng);
    float mu   = sqrt(max(1.0 - (sinAng * sinAng) / (r * r), 0.0));
    const vec3 u = vec3(0.55, 0.65, 0.78);
    vec3 limb = (1.0 - u * (1.0 - mu)) / (1.0 - u / 3.0);
    return mask * mix(vec3(1.0), limb, clamp(sinSunR / SUN_MIN_R, 0.0, 1.0));
}

// Split by mechanism: gNear is light from just around the disc, so a body in
// front of the sun blocks it; gVeil is lens scatter and reaches the sensor
// whatever the ray hit. Merging them unoccluded washes a backlit planet's night
// side. acos not a dot, to avoid a hard cutoff at the 90 deg plane.
//
// `bright` is a RADIANCE and the sun subtends only 6.8e-5 sr at 1 AU, so treating
// it as flux overstates a 1% lens scatter by four orders. gVeil is set so the
// far-field wash stays under the faintest star: 0.025 at 90 deg against 0.069.
vec3 sunGlare(vec3 rd, vec3 sunDir, float sinSunR, float bright,
              float vis, float occl, float jitter) {
    float d = max(acos(clamp(dot(rd, sunDir), -1.0, 1.0)) - sinSunR, 0.0);
    float gNear = 0.5 * exp(-d * 25.0) + 0.15 * exp(-d * 5.0);
    float gVeil = 0.004 * exp(-d * 4.0);
    // Skip the breakup where the glare is under ~2 output levels: no band left to
    // break. That is 58 deg from the disc rather than the 119 deg a near-zero
    // cutoff allows -- 23% of the sky instead of 74%.
    float g = gNear * occl + gVeil;
    if (g < 7e-5) return vec3(bright) * g * 0.15 * vis;

    return vec3(bright) * g * 0.15 * vis * (1.0 + GLARE_BREAKUP * jitter);
}

// Parameters are the TM_* constants in Common. Scalar, run on the max
// component with the colour scaled along: chromaticity survives toe and
// shoulder untouched -- an albedo in the identity window displays exactly as
// authored -- and no channel can clip past P. All whitening is TM_XTALK's.
float uchimura(float x) {
    float P = TM_P, a = TM_A, m = TM_M, l = TM_L, c = TM_C, b = TM_B;
    float l0 = ((P - m) * l) / a;
    float S0 = m + l0, S1 = m + a * l0;
    float C2 = (a * P) / (P - S1), CP = -C2 / P;
    float w0 = 1.0 - smoothstep(0.0, m, x);
    float w2 = step(m + l0, x), w1 = 1.0 - w0 - w2;
    float T = m * pow(max(x / m, 0.0), c) + b;
    float S = P - (P - S1) * exp(CP * (x - S0));
    float L = m + a * (x - m);
    return T * w0 + L * w1 + S * w2;
}

void mainImage( out vec4 fragColor, in vec2 fragCoord ) {
    // The frame's uniform state, then this pixel's ray from its basis.
    SceneState S = loadScene();
    gGrsSpin = S.grsSpin;   // the pass's only clock need

    vec3 camLocal = S.camLocal;
    vec2 uv = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
    vec3 rd = normalize(uv.x * S.right + uv.y * S.upv + S.fwd);
    float pixelAng = 1.0 / iResolution.y;   // angular size of one pixel

    // ---- BODIES ----
    // No array: holding every body costs fetches and position decodes per
    // pixel before a single reject has run, and a dynamically indexed local
    // array of that size does not stay in registers.
    // The sun is the one body every pixel genuinely needs.
    vec3  sunDir   = S.sunDir;
    float sunDist  = S.sunDist;
    vec3  sunPos   = sunDir * sunDist;
    float sinSunR  = sin(S.sunAngR);
    float sunVis   = S.sunVis;
    vec3  sunTrans = S.sunTrans;

    int   illB  = S.illBody;
    float illK  = S.illK;
    vec3  illUp = S.illUp;
    sinSunR *= 1.0 + illK
             * exp(-max(dot(sunDir, illUp), 0.0) * (1.0 / MOON_ILLUSION_ALT));

    // ---- VISIBILITY ----
    // Resolved in Buffer B, the depth prepass; this pass only reads it back.
    // The record survives half-float storage by construction; see
    // visPackDepth in Common.
    vec4  vis    = visibilityAt(fragCoord);
    float depth  = visUnpackDepth(vis.xyz);
    int   visId  = int(visTagId(vis.w) + 0.5);
    int   kind   = int(visTagKind(vis.w) + 0.5);
    bool  visNet = kind == int(VIS_NET);

    float sunBright = sunBrightness(sinSunR);
    // .r gates: with u < 1 every channel is positive wherever the mask is.
    vec3 sunDisc = sunDiscMask(rd, sunDir, sinSunR);

    // Sprites (dots and glare halos) render in Buffer C against this same
    // depth record and arrive pre-summed in the background texture; only the
    // comet still needs its cluster flag here.
    bool cometNear = coneHas(clusterCone(IDX_HALLEY), rd);

    // ---- SHADE ----
    // One surface, the one visibility named. Sprites composite on top: they
    // carry no depth of their own, so the resolve gated them against whatever
    // it had reached, and they belong over the surface rather than under it.
    vec3 baseColor = visNet                   ? vec3(0.0)   // grazing limb, unlit
                   : (kind == int(VIS_SUN))   ? sunBright * sunDisc
                   : (kind == int(VIS_BODY)) ? bodyShade(loadBody(visId, camLocal),
                                                          depth, rd, sunPos)
                                             : vec3(0.0);

    // ---- CORONA ---- (constants and radiometry at CORONA_LEVEL in Common)
    // After the depth resolve, so a transiting moon's disc carves it -- this
    // is what surrounds a total eclipse. Additive over the disc too (the
    // corona is in front of it, and vanishes against it), extinguished with
    // baseColor by the atmosphere pass, and faded with the disc's
    // resolution: under SUN_MIN_R the sun is a PSF, not a sphere.
    if (dot(rd, sunDir) > 0.0 && depth >= sunDist * 0.999) {
        float sa = length(cross(rd, sunDir));
        float rr = max(sinSunR, SUN_MIN_R);
        if (sa < rr * CORONA_REACH) {
            float x = max(sa / rr, 1.0);
            // Baumbach-Allen, normalised to 1 at the limb, landed at zero over
            // the outer quarter of the reach: the raw profile still holds
            // ~1e-4 at the gate, a visible edge ring to an adapted eye.
            float f = (0.0532 * pow(x, -2.5) + 1.425 * pow(x, -7.0)
                     + 2.565 * pow(x, -17.0)) * (1.0 / 4.0432)
                    * smoothstep(CORONA_REACH, CORONA_REACH * 0.75, x);
            baseColor += vec3(1.0, 0.98, 0.95) * (CORONA_LEVEL * f)
                       * clamp(sinSunR / SUN_MIN_R, 0.0, 1.0);
        }
    }

    // Buffer C delivers the sky (stars, Milky Way, zodiacal, belt) plus the
    // sprites and halos, all pre-summed against this same depth record: sky
    // content only where depth says sky, halo content wherever a halo
    // reaches -- including across its own body's limb. One unconditional
    // add, before the atmosphere, so a moon's halo is still extinguished
    // with its moon. The split is occupancy, not organisation: none of that
    // content needs this pass's register budget, and a fragment shader's
    // worst case prices every pixel it draws.
    baseColor += backgroundAt(fragCoord);

    // ---- COMET ---- (state at TX_COMET0/1; cometTails above)
    // Scheduling: behind the cluster cone, so a pixel nowhere near the comet
    // pays nothing; the per-sample depth test inside cometTails is the
    // engine's soft-particle depth test.
    if (cometNear) {
        vec4 c1 = cometDustReach();
        if (c1.w < 1.5
            && dot(rd, bodyReject(IDX_HALLEY).xyz) >= c1.w) {
            vec4 c0 = cometIonAct();
            vec3 nucleus = fo_decode(
                fetchHP(iChannel0, BODY_TEX0 + IDX_HALLEY * 3    ),
                fetchHP(iChannel0, BODY_TEX0 + IDX_HALLEY * 3 + 1),
                fetchHP(iChannel0, BODY_TEX0 + IDX_HALLEY * 3 + 2)) - camLocal;
            baseColor += cometTails(rd, nucleus, c0.xyz, c1.xyz, c0.w, depth);
        }
    }

    // Split by source: the two have different light paths to the camera, and at
    // night the sun's is opaque while a planet's is clear, so one extinction term
    // cannot serve both. Deferred until `depth` is final, which gates the
    // occludable near-source component.
    //
    // Re-seeded every frame: the eye averages it, so no spatial structure is
    // needed and none can therefore show. See GLARE_BREAKUP.
    uint gh = uint(fragCoord.x) * 1973u + uint(fragCoord.y) * 9277u
            + uint(iFrame) * 26699u;
    gh ^= gh >> 15; gh *= 2246822519u; gh ^= gh >> 13;
    float glareJitter = float(gh) * (2.0 / 4294967296.0) - 1.0;

    vec3 sunGlow = sunGlare(rd, sunDir, sinSunR, sunBright,
                            sunVis, step(sunDist, depth),
                            glareJitter);

    // ---- ATMOSPHERE ----
    // baseColor already carries Buffer C's sprites and halos, joined BEFORE
    // this pass so a moon's halo is extinguished with its moon -- added
    // after, the halo outshone the disc whenever the view path dimmed it.
    vec3 color = baseColor;
    // Scheduling: which atmosphere bodies are resolved is screen-constant,
    // so Buffer A hands over the short list (TX_ATMOA) instead of a per-body
    // probe -- the port submits one volume draw per resolved shell.
#if PERF_MUTE != 2
    for (int k = 0; k < 3; k++) {
        int i = int(((k == 0) ? S.atmoList.x : (k == 1) ? S.atmoList.y
                                           : S.atmoList.z) + 0.5);
        if (i < 1) break;

        BodyInst b = loadBody(i, camLocal);
        if (b.pxSize < SCATTER_PX) {
            color += bodyAtmoTint(b, rd, sunPos, depth);
            continue;
        }
        // Only for visually large planets, typically <= 1 at a time
        vec2 atmHit = raySphereIntersect(vec3(0.0), rd, b.rel,
                          bodyRAtm(b.radius, bodyAtmoHR(i)));
        if (atmHit.y > 0.0 && atmHit.x < depth) {
            vec3 trans;
            vec3 scatter = bodyScattering(b, vec3(0.0), rd, sunPos, depth, trans);
            color = color * trans + scatter;
        }
    }
#endif

    // ---- RINGS ----
    // Scheduling: the gates pick which ring systems draw; the port renders
    // each as annulus geometry. After the atmosphere, not before: every ring system begins
    // well above its atmosphere top, so ring light never crosses the shell.
    // Occlusion the other way is settled: a ring behind the planet was
    // rejected against `depth`.
    // One inlined bodyRings, not one per ringed body: ringTau's material
    // lookups are a cheap runtime branch (ringShadow already takes that
    // path), and the unrolled blocks tripled the ring code in a shader whose
    // register worst case every pixel pays.
    for (int r = 0; r < 3; r++) {
        int ri = (r == 0) ? RING_BODY : (r == 1) ? RING_BODY_U : RING_BODY_N;
        if (bodyConsts(ri).x < DOT_PX) continue;
        vec3 rCol; float rAlpha;
        if (bodyRings(loadBody(ri, camLocal), rd, sunPos, depth, rCol, rAlpha))
            color = mix(color, rCol, rAlpha);
    }


    // Camera-side lens scatter, after the scene is formed; sunTrans is the
    // sun's own extinction.
    color += sunGlow * sunTrans;

    // ---- DISPLAY TRANSFORM ----
    // The engine's post-process pass; tm_check.py is its contract.
    // At this write, not in Image: everything above is HDR, everything below
    // fits [0,1], so an RGBA8 target holds it. Image only composites the HUD,
    // which is authored in display space. Adaptation first -- the retina sits
    // ahead of the response curve -- then crosstalk in scene-linear and the
    // curve on the max component; rationale at ADAPT_STOPS, TM_XTALK, uchimura.
    // The clamp guards the norm divide and the gamma pow.
    //
    // White balance sits with adaptation, ahead of the response curve, where
    // the retina does it; see WB_ADAPT. Screen-constant scalar ops, cheaper
    // than a texel. The adapting illuminant is direct sunlight after
    // extinction plus the sky's scatter, where the sky tint is the scatter
    // coefficient TIMES the transmitted spectrum -- the coefficient alone is
    // the midday zenith colour and points the correction the wrong way at
    // twilight. One product, right in every regime: Earth midday blue, Earth
    // twilight warm, Mars midday butterscotch, Mars twilight blue.
    vec3  wbIll = S.sunTrans;
    float wbTL  = dot(S.sunTrans, LUMA_W);
    if (S.illBody > 0) {
        vec3 wbR, wbM; float wbHr, wbHm;
        bodyAtmo(S.illBody, wbR, wbM, wbHr, wbHm);
        float wbW = WB_SKY * min(4.0 * wbTL, 1.0)
                  * step(1e-9, dot(wbR, vec3(1.0)));
        wbIll += wbW * normalize(wbR * (S.sunTrans + vec3(0.02)) + vec3(1e-9));
    }
    float wbLum = dot(wbIll, LUMA_W);
    float wbK   = WB_ADAPT * smoothstep(WB_FLOOR, 10.0 * WB_FLOOR, wbLum);
    vec3  wbGain = clamp(mix(vec3(1.0), wbLum / max(wbIll, vec3(1e-4)), wbK),
                         vec3(0.5), vec3(2.0));
    color = max(color, vec3(0.0)) * exp2(S.adaptStops) * wbGain;
    float lum = dot(color, LUMA_W);
    color = mix(color, vec3(lum), smoothstep(TM_XTALK_LO, TM_XTALK_HI, lum) * TM_XTALK);
    float n = max(color.r, max(color.g, color.b));
    if (n > 0.0) color *= uchimura(n) / n;
    color = pow(color, vec3(1.0 / 2.2));

    fragColor = vec4(color, 1.0);
}
