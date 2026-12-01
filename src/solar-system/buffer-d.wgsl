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
    idx: i32,
    rel: vec3f,       // camera-relative position
    dist: f32,
    pxSize: f32,
    irr: f32,         // incident sunlight relative to 1 AU
    tint: vec3f,      // apparent colour as a dot, resolved in Buffer A
    surf: vec3f,      // diffuse surface response less the cosine, likewise
    glareVis: f32,    // 1 = unobscured, 0 = hidden behind a nearer body
    angR: f32,        // angular radius
    phase: f32,       // disc-integrated Lambert phase, 1 at opposition
    castShadow: f32,  // packed transiting-moon indices; see moonShadow
    illScale: f32,    // moon-illusion drawn-size factor, resolved in Buffer A
    radius: f32,      // the authored body radius; record data, filled by the
                      // loaders -- render code never consults bodyRad itself
}

fn loadBody(i: i32, camLocal: vec3f) -> BodyInst {
    var b: BodyInst;
    b.idx = i;
    b.radius = bodyRad(i);
    b.rel = fo_decode(fetchHP(iChannel0, BODY_TEX0 + i * 3    ),
                      fetchHP(iChannel0, BODY_TEX0 + i * 3 + 1),
                      fetchHP(iChannel0, BODY_TEX0 + i * 3 + 2)) - camLocal;
    b.dist = max(length(b.rel), 1.0);

    let tn: vec4f = fetchHP(iChannel0, TX_TINT0 + i);
    b.tint = tn.rgb;
    b.illScale = tn.w;
    let sf: vec4f = fetchHP(iChannel0, TX_SURF0 + i);
    b.surf = sf.rgb;
    b.castShadow = sf.w;

    let c: vec4f = fetchHP(iChannel0, TX_BODY0 + i);
    b.pxSize = c.x;
    b.irr    = c.y;
    b.angR   = c.z;
    b.phase  = c.w;

    let t: i32 = i / 4;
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
fn bodyReject(i: i32) -> vec4f  { return fetchHP(iChannel0, TX_BDIR0 + i); }
fn bodyConsts(i: i32) -> vec4f  { return fetchHP(iChannel0, TX_BODY0 + i); }
fn bodyPoleK(i: i32) -> vec4f   { return fetchHP(iChannel0, TX_POLE0 + i); }
fn clusterCone(c: i32) -> vec4f { return fetchHP(iChannel0, TX_CLUST0 + (c - 1)); }
fn nearSilhouette() -> vec4f   { return fetchHP(iChannel0, TX_NEAR); }
fn cometIonAct() -> vec4f      { return fetchHP(iChannel0, TX_COMET0); }
fn cometDustReach() -> vec4f   { return fetchHP(iChannel0, TX_COMET1); }
fn bodyAtmoHR(i: i32) -> f32 { return fetchHP(iChannel0, TX_ATMO0 + i).w; }
fn backgroundAt(fragCoord: vec2f) -> vec3f {   // Buffer C's sky pass, same resolution
    return textureLoad(iChannel1, vec2i(fragCoord), 0).rgb;
}
fn visibilityAt(fragCoord: vec2f) -> vec4f {   // Buffer B's record; see visPackDepth
    return textureLoad(iChannel2, vec2i(fragCoord), 0);
}

struct SceneState {
    camLocal: vec3f,
    fwd: vec3f, right: vec3f, upv: vec3f, // camera basis
    sunDir: vec3f,
    sunAngR: f32, sunDist: f32,
    sunVis: f32,                // sun's glare visibility
    sunTrans: vec3f,            // extinction sun -> camera
    adaptStops: f32,            // night-adaptation gain, log2 stops
    illBody: i32,               // moon-illusion frame: the nearest body...
    illK: f32,                  // ...its strength...
    illUp: vec3f,               // ...and the local up it keys to
    nearRatio: f32,             // the near silhouette's distance ratio
    atmoList: vec4f,            // resolved atmosphere bodies, -1 pads
    grsSpin: f32,
}

fn loadScene() -> SceneState {
    var s: SceneState;
    s.camLocal = fetchHP(iChannel0, TX_CAM_INT).xyz
               + fetchHP(iChannel0, TX_CAM_FRAC).xyz;
    let p7: vec4f = fetchHP(iChannel0, TX_ORIENT);
    let upTex: vec4f = fetchHP(iChannel0, TX_UP);
    var up: vec3f; var baseFwd: vec3f; var baseSide: vec3f;
    baseFrame(upTex, fetchHP(iChannel0, TX_BASEFWD), &up, &baseFwd, &baseSide);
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
    let st: vec4f = fetchHP(iChannel0, TX_SUNTRANS);
    s.sunTrans = st.rgb; s.adaptStops = st.w;

    // Moon illusion frame; see MOON_ILLUSION. The nearest body supplies the
    // local horizon; its own disc is the ground and is never scaled. hud.w is
    // the M-key toggle, inverted so a stale buffer defaults on.
    let hud: vec4f = fetchHP(iChannel0, TX_HUD);
    s.illBody = i32(hud.y + 0.5);
    s.illK    = hud.z * (1.0 - hud.w) * MOON_ILLUSION;
    s.illUp   = -bodyReject(s.illBody).xyz;

    s.atmoList = fetchHP(iChannel0, TX_ATMOA);
    s.grsSpin  = fetchHP(iChannel0, TX_ADAPT).z;
    return s;
}

// From Buffer A. Unused fetches are stripped, so a caller wanting only the
// Rayleigh half does not pay for the Mie texel.
fn bodyAtmo(i: i32, betaR: ptr<function, vec3f>, betaM: ptr<function, vec3f>, hR: ptr<function, f32>, hM: ptr<function, f32>) {
    let a: vec4f = fetchHP(iChannel0, TX_ATMO0 + i);
    let m: vec4f = fetchHP(iChannel0, TX_ATMO1 + i);
    *betaR = a.rgb * (1.0 / BETA_SCALE); *hR = a.w;
    *betaM = m.rgb * (1.0 / BETA_SCALE); *hM = m.w;
}

// Derived, not stored: the radius runs to 5.9e7, past fp16, while the scale
// height it is built from does not.
fn bodyRAtm(radius: f32, hR: f32) -> f32 { return radius + ATMO_SCALE_HEIGHTS * hR; }

// ---- Phase functions ----
fn getRayleighPhase(mu: f32) -> f32 { return 3.0 / (16.0 * pi) * (1.0 + mu * mu); }
fn getMiePhase(mu: f32) -> f32 {
    let g: f32 = 0.76; let g2: f32 = g * g;
    let x: f32 = 1.0 + g2 - 2.0 * g * mu;
    return 3.0 / (8.0 * pi) * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * (x * sqrt(x)));
}

// ---- Rings ----
// A flat annulus in the equatorial plane, which is what the pole vector is for.
// No rotation PHASE is needed: an annulus is the same whatever longitude faces
// you, so the ring is static while the planet under it is not.

fn hg(mu: f32, g: f32) -> f32 {
    let g2: f32 = g * g;
    let x: f32 = 1.0 + g2 - 2.0 * g * mu;
    return (1.0 - g2) / (4.0 * pi * x * sqrt(x));
}

// Normalised so isotropic reads 1: backscatter 2.1, side 0.6, forward 7.9. The
// forward lobe is why a backlit ring glows rather than going black -- without it
// the B ring transmits 7e-6 at the current opening and reads as a silhouette.
fn ringPhase(mu: f32) -> f32 {
    return (RING_P_BACK * hg(mu, -RING_G_BACK)
         + (1.0 - RING_P_BACK) * hg(mu, RING_G_FWD)) * 4.0 * pi;
}

// Normal optical depth at r, in body radii. A running sum of steps, so each
// boundary is one smoothstep and the regions cannot disagree.
fn ringTauSat(r: f32) -> f32 {
    let w: f32 = RING_EDGE;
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
fn ringAnnulus(r: f32, c: f32, hw: f32, tau: f32, aaW: f32) -> f32 {
    let hwE: f32 = max(hw, aaW);
    let tE: f32 = tau * hw / hwE;
    return tE * (smoothstep(c - hwE - RING_EDGE, c - hwE + RING_EDGE, r)
               - smoothstep(c + hwE - RING_EDGE, c + hwE + RING_EDGE, r));
}

// Per-body profile; aaW is the caller's radial footprint at the sample, in
// body radii. Saturn's regions dwarf any real footprint while the planet is
// resolved, so its profile ignores it. `i` is a cheap runtime branch.
fn ringTau(i: i32, r: f32, aaW: f32) -> f32 {
    if (i == RING_BODY)   { return ringTauSat(r); }
    if (i == RING_BODY_U) { return ringAnnulus(r, URING_R_654, URING_HW_654, URING_TAU_654, aaW)
                               + ringAnnulus(r, URING_R_AB,  URING_HW_AB,  URING_TAU_AB,  aaW)
                               + ringAnnulus(r, URING_R_EGD, URING_HW_EGD, URING_TAU_EGD, aaW)
                               + ringAnnulus(r, URING_R_EPS, URING_HW_EPS, URING_TAU_EPS, aaW); }
    if (i == RING_BODY_N) { return ringAnnulus(r, NRING_R_LEV, NRING_HW_LEV, NRING_TAU_LEV, aaW)
                               + ringAnnulus(r, NRING_R_ADA, NRING_HW_ADA, NRING_TAU_ADA, aaW); }
    return 0.0;
}

fn ringCol(i: i32) -> vec3f {
    if (i == RING_BODY_U) { return URING_COL; }
    if (i == RING_BODY_N) { return NRING_COL; }
    return RING_COL;
}

// Sunlight reaching `p` after crossing the ring plane: the band the rings cast
// across the planet. Used the other way too, for the planet's shadow on them.
// Callers gate on the material's ringOuter; `i` only selects the profile.
fn ringShadow(i: i32, rGnd: f32, p: vec3f, bodyCentre: vec3f, sunDir: vec3f) -> f32 {
    let axis: vec3f = bodyPoleK(i).xyz;
    let dn: f32 = dot(sunDir, axis);
    if (abs(dn) < 1e-4) { return 1.0; }              // sun in the ring plane
    let t: f32 = dot(bodyCentre - p, axis) / dn;
    if (t <= 0.0) { return 1.0; }                    // plane is behind the light
    let r: f32 = length(p + sunDir * t - bodyCentre) / rGnd;
    // The surface pixel's footprint carried up to the ring plane; sub-pixel
    // ring shadows strobe across the disc without it.
    let aaW: f32 = length(p) * (1.0 / iResolution.y) / (rGnd * max(abs(dn), 0.1));
    return exp(-ringTau(i, r, aaW) / abs(dn));
}

// Returns false if the ray misses the annulus or the planet hides it.
fn bodyRings(b: BodyInst, rd: vec3f, sunPos: vec3f, maxDist: f32, col: ptr<function, vec3f>, alpha: ptr<function, f32>) -> bool {
    let axis: vec3f = bodyPoleK(b.idx).xyz;
    let rGnd: f32 = b.radius;
    *col = vec3f(0.0); *alpha = 0.0;
    let dn: f32 = dot(rd, axis);
    if (abs(dn) < 1e-6) { return false; }            // edge on
    let t: f32 = dot(b.rel, axis) / dn;
    if (t <= 0.0 || t >= maxDist) { return false; }  // behind us, or behind the planet
    let p: vec3f = rd * t;
    let r: f32 = length(p - b.rel) / rGnd;
    let muV: f32 = max(abs(dn), 0.02);               // view obliquity to the plane
    // This pixel's radial footprint on the plane: one pixel of ray spread at
    // the hit, stretched by the obliquity. What the narrow annuli widen to.
    let aaW: f32 = t * (1.0 / iResolution.y) / (rGnd * muV);
    let tau: f32 = ringTau(b.idx, r, aaW);
    if (tau <= 0.0) { return false; }

    let sunDir: vec3f = normalize(sunPos - p);
    let muS: f32 = max(abs(dot(sunDir, axis)), 0.02);
    *alpha = 1.0 - exp(-tau / muV);

    // Single scattering through a slab, exactly: reflection when sun and eye are
    // the same side, transmission when not. Decaying exponentials only -- the
    // equal form exp(-tau/muV)(1 - exp(-tau*k))/k builds an exp(+60) intermediate
    // at grazing sun. dk -> 0 is sun and eye both grazing together.
    let iS: f32 = 1.0 / muS; let iV: f32 = 1.0 / muV;
    let lit: bool = (dot(-b.rel, axis) * dot(sunPos - b.rel, axis)) > 0.0;
    var f: f32;
    if (lit) {
        f = (1.0 - exp(-tau * (iS + iV))) / (iS + iV);
    } else {
        let dk: f32 = iV - iS;
        f = select((exp(-tau * iS) - exp(-tau * iV)) / dk, tau * exp(-tau * iV), (abs(dk) < 1e-4));
    }
    // What makes the two faces look nothing alike: the lit side is backscatter
    // near opposition, the unlit side is straight down the diffraction lobe.
    f *= iV * ringPhase(dot(rd, sunDir));

    // The planet's shadow on the rings, plus Buffer A's occlusion state.
    let shadow: f32 = select(1.0, 0.0, (raySphereIntersect(p, sunDir, b.rel, rGnd).x > 0.0));
    *col = ringCol(b.idx) * f * RING_SUN * b.irr * shadow * b.glareVis;
    return true;
}

// ---- Per-body shading ----


// A moon's shadow on its primary. Buffer A packs the (at most two) transiting
// moons' indices into castShadow (hi*45+lo, 0 none), so this evaluates them
// directly rather than scanning the moon roster per pixel. Each position
// comes from the direction texel and the angular radius rather than a
// position decode -- two fetches and no fo_decode, and the 0.05% distance
// error is a fraction of the shadow's width.
fn moonShadow(b: BodyInst, p: vec3f, sunDir: vec3f) -> f32 {
    if (b.castShadow < 0.5) { return 1.0; }
    let lo: i32 = i32(modF(b.castShadow, 45.0) + 0.5);
    let hi: i32 = i32(b.castShadow * (1.0 / 45.0));
    var v: f32 = 1.0;
    for (var k: i32 = 0; k < 2; k++) {
        let m: i32 = select(hi, lo, (k == 0));
        if (m < FIRST_MOON) { continue; }           // hi is 0 with one transit
        let md: vec3f = bodyReject(m).xyz;
        let ma: f32 = bodyConsts(m).z;
        let rad: f32 = bodyRad(m); // the transit record's radius; loader-class
        let d: vec3f = p - md * (rad / max(sin(ma), 1e-9));
        let t: f32 = dot(d, sunDir);
        if (t > 0.0) { continue; }                  // p is sunward of the moon
        // Penumbra is the sun's angular radius at this orbit across the throw,
        // so it widens with the gap exactly as the real one does.
        let pen: f32 = max(-t * SUN_ANG_R_1AU * sqrt(b.irr), rad * 0.02);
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
fn bodyShade(b: BodyInst, t: f32, rd: vec3f, sunPos: vec3f) -> vec3f {
    let mat: Material = bodyMaterial(b.idx);
    // The normal is the ellipsoid gradient: polar component scaled k^2.
    let pk: vec4f = bodyPoleK(b.idx);
    let axis: vec3f = pk.xyz;
    let k: f32 = pk.w;
    var col: vec3f;
    let p: vec3f = rd * t;
    let n: vec3f = normalize(oblScale(oblScale(p - b.rel, axis, k), axis, k));
    let lightDir: vec3f = normalize(sunPos - p);
    let sNdl: f32 = dot(n, lightDir);      // signed: the skylight ramp reads it
    let ndl: f32 = max(sNdl, 0.0);
    var shade: f32 = ndl;
    // Regolith backscatters -- Lommel-Seeliger, which is why the real full
    // Moon is a flat disc where Lambert would limb-darken. 4/3 keeps the
    // disc-integrated flux on the Lambert calibration; the surge rides on top,
    // exactly as lsPhase carries both on the sprite side.
    if (!mat.hasAtmosphere) {
        let ndv: f32 = max(dot(n, -rd), 0.0);
        shade = (4.0 / 3.0) * ndl / max(ndl + ndv, 1e-4)
              * oppositionSurge(dot(lightDir, -rd));
    }
#if PERF_MUTE != 3
    if (shade > 0.0 && mat.ringOuter > 0.0)
        { shade *= ringShadow(b.idx, b.radius, p, b.rel, lightDir); }
    if (shade > 0.0) { shade *= moonShadow(b, p, lightDir); }
#endif
    var surf: vec3f = b.surf;
#if PERF_MUTE != 3
    if (mat.bands.y > 0.0) { surf *= giantBands(mat.bands, dot(n, axis)); }
    if (mat.hasGRS)        { surf *= grsSpot(n, axis, dot(n, axis)); }
#endif
    col = surf * shade;
    // Skylight; see SKY_AMB. After the shadow terms: an eclipse or ring
    // shadow blocks the direct sun, not the sky hemisphere.
    if (mat.hasAtmosphere) {
        var aR: vec3f; var aM: vec3f; var ahr: f32; var ahm: f32;
        bodyAtmo(b.idx, &aR, &aM, &ahr, &ahm);
        col += surf * normalize(aR + 1e-9)
             * (SKY_AMB * smoothstep(SKY_AMB_LO, SKY_AMB_HI, sNdl));
    }
    // Ocean glint; see GLINT_*. `shade` carries the cosine and both shadows,
    // so an eclipse dims the sparkle, and the atmosphere pass reddens it
    // through the same transmittance as the surface under it.
    if (PERF_MUTE != 3 && mat.hasGlint && shade > 0.0) {
        let hv: vec3f = normalize(lightDir - rd);
        let ndv: f32 = max(dot(n, -rd), 0.0);
        let F: f32 = GLINT_F0 + (1.0 - GLINT_F0) * pow(1.0 - ndv, 5.0);
        col += vec3f(F * GLINT_SEA * (GLINT_POW + 8.0) / 8.0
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
fn bodyAtmoTint(b: BodyInst, rd: vec3f, sunPos: vec3f, maxDist: f32) -> vec3f {
    var betaR: vec3f; var betaM: vec3f; var hR: f32; var hM: f32;
    bodyAtmo(b.idx, &betaR, &betaM, &hR, &hM);
    let hit: vec2f = raySphereIntersect(vec3f(0.0), rd, b.rel, bodyRAtm(b.radius, hR));
    if (hit.y <= 0.0 || hit.x <= 0.0 || hit.x >= maxDist) { return vec3f(0.0); }
    let p: vec3f = rd * hit.x;
    let n: vec3f = normalize(p - b.rel);
    let lightDir: vec3f = normalize(sunPos - p);
    let mu: f32 = dot(rd, normalize(sunPos - b.rel));
    return (betaR * (hR * getRayleighPhase(mu)) + betaM * (hM * getMiePhase(mu)))
         * (1.2 * SUN_INTENSITY * b.irr * max(dot(n, lightDir), 0.0));
}

// Scattering march through the atmosphere shell: single scattering, with the
// MS_GAIN indirect lobe folded into the attenuation.
fn bodyScattering(b: BodyInst, ro: vec3f, rd: vec3f, sunPos: vec3f, maxDist: f32, transmittance: ptr<function, vec3f>) -> vec3f {
    // Sun direction AT THE BODY, not at the camera: they differ by camera-to-body
    // over body-to-sun, which at this path's LOD threshold is 0.91 deg for Jupiter
    // against a 0.32 deg disc -- the terminator would land off the planet while
    // the surface under it stayed right. At the centre the residual is ~1e-7 rad.
    var betaR: vec3f; var betaM: vec3f; var hR: f32; var hM: f32;
    bodyAtmo(b.idx, &betaR, &betaM, &hR, &hM);
    // Ozone extinguishes but never scatters, so it joins betaR only inside the
    // attenuation exponents, not the source term. See BETA_O.
    let betaE: vec3f = betaR + (select(vec3f(0.0), BETA_O, bodyMaterial(b.idx).hasOzone));
    // The whole march runs in the oblate frame: Saturn's squash is 8x the
    // atmosphere's thickness, so a spherical shell would float 5,700 km above
    // the poles. Altitude contours follow the squash, as the real ones do; the
    // anisotropic scale distorts slant paths by at most f, under the march's
    // own error.
    let pk: vec4f = bodyPoleK(b.idx);
    let axis: vec3f = pk.xyz;
    let k: f32 = pk.w;
    let rGnd: f32 = b.radius;
    let sunDir: vec3f = normalize(sunPos - b.rel);
    let sunDirS: vec3f = normalize(oblScale(sunDir, axis, k));
    let atmHit: vec2f = rayOblateIntersect(ro, rd, b.rel, bodyRAtm(b.radius, hR), axis, k);
    let gndHit: vec2f = rayOblateIntersect(ro, rd, b.rel, rGnd, axis, k);

    let tMin: f32 = max(atmHit.x, 0.0);
    var tMax: f32 = min(atmHit.y, maxDist);
    if (gndHit.x > 0.0 && gndHit.x < tMax) { tMax = gndHit.x; }
    if (tMax <= tMin) { *transmittance = vec3f(1.0); return vec3f(0.0); }

    // Sun rays use analytic getOptDepth, not a nested march, which would badly
    // undersample the long paths on the giants. Fixed midpoint sampling is
    // deliberate: twelve steps quantise the optical depth but not visibly, and a
    // per-pixel offset to break that up reads as a weave across the whole sky.
    // Do not jitter without an artifact to point at.
    let stepSize: f32 = (tMax - tMin) / f32(STEPS_PRIMARY);
    var tCurrent: f32 = tMin;
    let mu: f32 = dot(rd, sunDir);
    let phaseR: f32 = getRayleighPhase(mu); let phaseM: f32 = getMiePhase(mu);
    var optDepthR: f32 = 0.0; var optDepthM: f32 = 0.0;
    var totalScattering: vec3f = vec3f(0.0);

    for (var i: i32 = 0; i < STEPS_PRIMARY; i++) {
        let pos: vec3f = ro + rd * (tCurrent + stepSize * 0.5);
        let qs: vec3f = oblScale(pos - b.rel, axis, k);
        let rs: f32 = length(qs);
        let height: f32 = max(rs - rGnd, 0.0);
        // Density x step, not the scale heights they are built from.
        let eR: f32 = exp(-height / hR); let eM: f32 = exp(-height / hM);
        let dR: f32 = eR * stepSize; let dM: f32 = eM * stepSize;
        optDepthR += dR; optDepthM += dM;

        // Sun visibility by local horizon angle rather than a hard intersect:
        // cheaper, and the soft edge is MS_HORIZON's job. The window sits
        // ABOVE the horizon: faded in from below, every admitted sample
        // carried a grazing or through-ground optical depth -- spectrally deep
        // red -- and painted twilight pink. Chapman runs in the scaled frame,
        // where the shell is spherical.
        let muSun: f32 = dot(qs / rs, sunDirS);
        let muH: f32 = -sqrt(max(1.0 - (rGnd * rGnd) / (rs * rs), 0.0));
        let vis: f32 = smoothstep(muH, muH + MS_HORIZON, muSun);
        if (vis > 0.0) {
            // The sample's own densities feed Chapman, and exp(-tau) is the
            // wide lobe squared twice (MS_SPREAD is exactly 1/4): together
            // they halve the march's transcendentals, bit-exactly.
            let sunOdR: f32 = getOptDepthD(eR, rs, muSun, rGnd, hR);
            let sunOdM: f32 = getOptDepthD(eM, rs, muSun, rGnd, hM);
            let tau: vec3f = betaE * (optDepthR + sunOdR) + betaM * (optDepthM + sunOdM);
            // Direct lobe plus the wide indirect lobe; see MS_GAIN. Deep in
            // twilight the direct term is gone and this IS the sky.
            let a4: vec3f = exp(-tau * MS_SPREAD);
            let a2: vec3f = a4 * a4;
            let atten: vec3f = (a2 * a2 + MS_GAIN * a4) * (vis / (1.0 + MS_GAIN));
            totalScattering += (betaR * dR * phaseR + betaM * dM * phaseM) * atten;
        }
        tCurrent += stepSize;
    }
    *transmittance = exp(-(betaE * optDepthR + betaM * optDepthM));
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
fn cometTails(rd: vec3f, nucleus: vec3f, ionDir: vec3f, dustDir: vec3f, act: f32, depth: f32) -> vec3f {
    var col: vec3f = vec3f(0.0);
    let scale: f32 = sqrt(act);
    for (var tail: i32 = 0; tail < 2; tail++) {
        let T: vec3f = select(dustDir, ionDir, (tail == 0));
        let L: f32 = (select(COMET_L_DUST, COMET_L_ION, (tail == 0))) * scale;
        let w1: f32 = (select(COMET_W_DUST, COMET_W_ION, (tail == 0))) * scale;
        let C: vec3f = select(COMET_COL_DUST, COMET_COL_ION, (tail == 0));
        for (var k: i32 = 0; k < 8; k++) {
            let s: f32 = (f32(k) + 0.5) * (1.0 / 8.0);
            let q: vec3f = nucleus + T * (s * L);
            let tq: f32 = dot(q, rd);
            if (tq <= 0.0 || tq >= depth) { continue; }
            let dp: f32 = length(q - rd * tq);
            let sig: f32 = mix(COMET_W0, w1, s);
            col += C * (exp(-0.5 * dp * dp / (sig * sig))
                        * (1.0 - s) * (L / (8.0 * sig)));
        }
    }
    let tq: f32 = dot(nucleus, rd);
    if (tq > 0.0 && tq < depth) {
        let dp: f32 = length(nucleus - rd * tq);
        let sig: f32 = COMET_W_COMA * scale;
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

fn sunBrightness(sinSunR: f32) -> f32 {
    let cover: f32 = clamp(sinSunR / SUN_MIN_R, 0.0, 1.0);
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
fn sunDiscMask(rd: vec3f, sunDir: vec3f, sinSunR: f32) -> vec3f {
    if (dot(rd, sunDir) <= 0.0) { return vec3f(0.0); }
    let r: f32 = max(sinSunR, SUN_MIN_R);
    let sinAng: f32 = length(cross(rd, sunDir));
    let mask: f32 = 1.0 - smoothstep(r - STAR_PSF, r + STAR_PSF, sinAng);
    let mu: f32 = sqrt(max(1.0 - (sinAng * sinAng) / (r * r), 0.0));
    const u: vec3f = vec3f(0.55, 0.65, 0.78);
    let limb: vec3f = (1.0 - u * (1.0 - mu)) / (1.0 - u / 3.0);
    return mask * mix(vec3f(1.0), limb, clamp(sinSunR / SUN_MIN_R, 0.0, 1.0));
}

// Split by mechanism: gNear is light from just around the disc, so a body in
// front of the sun blocks it; gVeil is lens scatter and reaches the sensor
// whatever the ray hit. Merging them unoccluded washes a backlit planet's night
// side. acos not a dot, to avoid a hard cutoff at the 90 deg plane.
//
// `bright` is a RADIANCE and the sun subtends only 6.8e-5 sr at 1 AU, so treating
// it as flux overstates a 1% lens scatter by four orders. gVeil is set so the
// far-field wash stays under the faintest star: 0.025 at 90 deg against 0.069.
fn sunGlare(rd: vec3f, sunDir: vec3f, sinSunR: f32, bright: f32, vis: f32, occl: f32, jitter: f32) -> vec3f {
    let d: f32 = max(acos(clamp(dot(rd, sunDir), -1.0, 1.0)) - sinSunR, 0.0);
    let gNear: f32 = 0.5 * exp(-d * 25.0) + 0.15 * exp(-d * 5.0);
    let gVeil: f32 = 0.004 * exp(-d * 4.0);
    // Skip the breakup where the glare is under ~2 output levels: no band left to
    // break. That is 58 deg from the disc rather than the 119 deg a near-zero
    // cutoff allows -- 23% of the sky instead of 74%.
    let g: f32 = gNear * occl + gVeil;
    if (g < 7e-5) { return vec3f(bright) * g * 0.15 * vis; }

    return vec3f(bright) * g * 0.15 * vis * (1.0 + GLARE_BREAKUP * jitter);
}

// Parameters are the TM_* constants in Common. Scalar, run on the max
// component with the colour scaled along: chromaticity survives toe and
// shoulder untouched -- an albedo in the identity window displays exactly as
// authored -- and no channel can clip past P. All whitening is TM_XTALK's.
fn uchimura(x: f32) -> f32 {
    let P: f32 = TM_P; let a: f32 = TM_A; let m: f32 = TM_M; let l: f32 = TM_L; let c: f32 = TM_C; let b: f32 = TM_B;
    let l0: f32 = ((P - m) * l) / a;
    let S0: f32 = m + l0; let S1: f32 = m + a * l0;
    let C2: f32 = (a * P) / (P - S1); let CP: f32 = -C2 / P;
    let w0: f32 = 1.0 - smoothstep(0.0, m, x);
    let w2: f32 = step(m + l0, x); let w1: f32 = 1.0 - w0 - w2;
    let T: f32 = m * pow(max(x / m, 0.0), c) + b;
    let S: f32 = P - (P - S1) * exp(CP * (x - S0));
    let L: f32 = m + a * (x - m);
    return T * w0 + L * w1 + S * w2;
}

fn mainImage(fragColor: ptr<function, vec4f>, fragCoord: vec2f) {
    // The frame's uniform state, then this pixel's ray from its basis.
    let S: SceneState = loadScene();
    gGrsSpin = S.grsSpin;   // the pass's only clock need

    let camLocal: vec3f = S.camLocal;
    let uv: vec2f = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
    let rd: vec3f = normalize(uv.x * S.right + uv.y * S.upv + S.fwd);
    let pixelAng: f32 = 1.0 / iResolution.y; // angular size of one pixel

    // ---- BODIES ----
    // No array: holding every body costs fetches and position decodes per
    // pixel before a single reject has run, and a dynamically indexed local
    // array of that size does not stay in registers.
    // The sun is the one body every pixel genuinely needs.
    let sunDir: vec3f = S.sunDir;
    let sunDist: f32 = S.sunDist;
    let sunPos: vec3f = sunDir * sunDist;
    var sinSunR: f32 = sin(S.sunAngR);
    let sunVis: f32 = S.sunVis;
    let sunTrans: vec3f = S.sunTrans;

    let illB: i32 = S.illBody;
    let illK: f32 = S.illK;
    let illUp: vec3f = S.illUp;
    sinSunR *= 1.0 + illK
             * exp(-max(dot(sunDir, illUp), 0.0) * (1.0 / MOON_ILLUSION_ALT));

    // ---- VISIBILITY ----
    // Resolved in Buffer B, the depth prepass; this pass only reads it back.
    // The record survives half-float storage by construction; see
    // visPackDepth in Common.
    let vis: vec4f = visibilityAt(fragCoord);
    let depth: f32 = visUnpackDepth(vis.xyz);
    let visId: i32 = i32(visTagId(vis.w) + 0.5);
    let kind: i32 = i32(visTagKind(vis.w) + 0.5);
    let visNet: bool = kind == i32(VIS_NET);

    let sunBright: f32 = sunBrightness(sinSunR);
    // .r gates: with u < 1 every channel is positive wherever the mask is.
    let sunDisc: vec3f = sunDiscMask(rd, sunDir, sinSunR);

    // Sprites (dots and glare halos) render in Buffer C against this same
    // depth record and arrive pre-summed in the background texture; only the
    // comet still needs its cluster flag here.
    let cometNear: bool = coneHas(clusterCone(IDX_HALLEY), rd);

    // ---- SHADE ----
    // One surface, the one visibility named. Sprites composite on top: they
    // carry no depth of their own, so the resolve gated them against whatever
    // it had reached, and they belong over the surface rather than under it.
    // Unlit on a grazing limb (visNet); nothing where visibility found nothing.
    var baseColor = vec3f(0.0);
    if (!visNet && kind == i32(VIS_SUN)) {
        baseColor = sunBright * sunDisc;
    } else if (!visNet && kind == i32(VIS_BODY)) {
        baseColor = bodyShade(loadBody(visId, camLocal), depth, rd, sunPos);
    }

    // ---- CORONA ---- (constants and radiometry at CORONA_LEVEL in Common)
    // After the depth resolve, so a transiting moon's disc carves it -- this
    // is what surrounds a total eclipse. Additive over the disc too (the
    // corona is in front of it, and vanishes against it), extinguished with
    // baseColor by the atmosphere pass, and faded with the disc's
    // resolution: under SUN_MIN_R the sun is a PSF, not a sphere.
    if (dot(rd, sunDir) > 0.0 && depth >= sunDist * 0.999) {
        let sa: f32 = length(cross(rd, sunDir));
        let rr: f32 = max(sinSunR, SUN_MIN_R);
        if (sa < rr * CORONA_REACH) {
            let x: f32 = max(sa / rr, 1.0);
            // Baumbach-Allen, normalised to 1 at the limb, landed at zero over
            // the outer quarter of the reach: the raw profile still holds
            // ~1e-4 at the gate, a visible edge ring to an adapted eye.
            let f: f32 = (0.0532 * pow(x, -2.5) + 1.425 * pow(x, -7.0)
                        + 2.565 * pow(x, -17.0)) * (1.0 / 4.0432)
                       * smoothstep(CORONA_REACH, CORONA_REACH * 0.75, x);
            baseColor += vec3f(1.0, 0.98, 0.95) * (CORONA_LEVEL * f)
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
        let c1: vec4f = cometDustReach();
        if (c1.w < 1.5
            && dot(rd, bodyReject(IDX_HALLEY).xyz) >= c1.w) {
            let c0: vec4f = cometIonAct();
            let nucleus: vec3f = fo_decode(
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
    var gh: u32 = u32(fragCoord.x) * 1973u + u32(fragCoord.y) * 9277u
                + u32(iFrame) * 26699u;
    gh ^= gh >> 15; gh *= 2246822519u; gh ^= gh >> 13;
    let glareJitter: f32 = f32(gh) * (2.0 / 4294967296.0) - 1.0;

    let sunGlow: vec3f = sunGlare(rd, sunDir, sinSunR, sunBright,
                                  sunVis, step(sunDist, depth),
                                  glareJitter);

    // ---- ATMOSPHERE ----
    // baseColor already carries Buffer C's sprites and halos, joined BEFORE
    // this pass so a moon's halo is extinguished with its moon -- added
    // after, the halo outshone the disc whenever the view path dimmed it.
    var color: vec3f = baseColor;
    // Scheduling: which atmosphere bodies are resolved is screen-constant,
    // so Buffer A hands over the short list (TX_ATMOA) instead of a per-body
    // probe -- the port submits one volume draw per resolved shell.
#if PERF_MUTE != 2
    for (var k: i32 = 0; k < 3; k++) {
        let i: i32 = i32(S.atmoList[k] + 0.5);
        if (i < 1) { break; }

        let b: BodyInst = loadBody(i, camLocal);
        if (b.pxSize < SCATTER_PX) {
            color += bodyAtmoTint(b, rd, sunPos, depth);
            continue;
        }
        // Only for visually large planets, typically <= 1 at a time
        let atmHit: vec2f = raySphereIntersect(vec3f(0.0), rd, b.rel,
                                bodyRAtm(b.radius, bodyAtmoHR(i)));
        if (atmHit.y > 0.0 && atmHit.x < depth) {
            var trans: vec3f;
            let scatter: vec3f = bodyScattering(b, vec3f(0.0), rd, sunPos, depth, &trans);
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
    for (var r: i32 = 0; r < 3; r++) {
        let ri: i32 = select(select(RING_BODY_N, RING_BODY_U, (r == 1)), RING_BODY, (r == 0));
        if (bodyConsts(ri).x < DOT_PX) { continue; }
        var rCol: vec3f; var rAlpha: f32;
        if (bodyRings(loadBody(ri, camLocal), rd, sunPos, depth, &rCol, &rAlpha))
            { color = mix(color, rCol, rAlpha); }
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
    var wbIll: vec3f = S.sunTrans;
    let wbTL: f32 = dot(S.sunTrans, LUMA_W);
    if (S.illBody > 0) {
        var wbR: vec3f; var wbM: vec3f; var wbHr: f32; var wbHm: f32;
        bodyAtmo(S.illBody, &wbR, &wbM, &wbHr, &wbHm);
        let wbW: f32 = WB_SKY * min(4.0 * wbTL, 1.0)
                     * step(1e-9, dot(wbR, vec3f(1.0)));
        wbIll += wbW * normalize(wbR * (S.sunTrans + vec3f(0.02)) + vec3f(1e-9));
    }
    let wbLum: f32 = dot(wbIll, LUMA_W);
    let wbK: f32 = WB_ADAPT * smoothstep(WB_FLOOR, 10.0 * WB_FLOOR, wbLum);
    let wbGain: vec3f = clamp(mix(vec3f(1.0), wbLum / max(wbIll, vec3f(1e-4)), wbK),
                              vec3f(0.5), vec3f(2.0));
    color = max(color, vec3f(0.0)) * exp2(S.adaptStops) * wbGain;
    let lum: f32 = dot(color, LUMA_W);
    color = mix(color, vec3f(lum), smoothstep(TM_XTALK_LO, TM_XTALK_HI, lum) * TM_XTALK);
    let n: f32 = max(color.r, max(color.g, color.b));
    if (n > 0.0) { color *= uchimura(n) / n; }
    color = pow(color, vec3f(1.0 / 2.2));

    *fragColor = vec4f(color, 1.0);
}
