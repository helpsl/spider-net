// BUFFER A — state machine. iChannel0 = Buffer A (self), iChannel1 = Keyboard
// Every tunable is in Common's CONFIG; what stays here is the phase enum.
//
// Two personalities share this pass, split by banner below: SIMULATION (the
// engine's CPU update(): clock, input, camera, autopilot, collision) and
// RENDER PREP (the uniform-buffer builder: per-body constants, cones, comet
// state). The per-body fast path at the top of mainImage is render prep's
// bulk lane. At the port, simulation becomes game code, render prep becomes
// the code that fills the frame's uniform buffers, and the texel OUTPUT
// branch becomes those buffers' upload.
 const AP_CRUISE: f32 = 0.0; const AP_LIMB: f32 = 1.0; const AP_DESCEND: f32 = 2.0; const AP_SURFACE: f32 = 3.0; const AP_CLIMB: f32 = 4.0; const AP_OPEN: f32 = 5.0;   // spawn only; the tour never cycles back to it

// ---- Host input adapter (Shadertoy-only) ----
// Keyboard state rides a texture, one texel per JS keycode; the engine's
// input system replaces this. Note iMouse.xy only moves while a button is
// held, so every "hover" below is really the last click -- the click
// handling in INPUT carries that quirk.
fn keyDown(code: i32) -> bool { return textureLoad(iChannel1, vec2i(code, 0), 0).x > 0.5; }

// Signed sun->moon elongation seen from Earth; +pi is full moon. About the
// ecliptic north pole, which is world (0,1,0) under keplerToWorld's map.
fn moonElong() -> f32 {
    var pe: vec3f = bodyPos(3);
    var s: vec3f = normalize(-pe);
    var m: vec3f = normalize(bodyPos(IDX_LUNA) - pe);
    return atan2(dot(cross(s, m), vec3f(0.0, 1.0, 0.0)), dot(s, m));
}

// Per-body frame constants, derived on demand inside the output branch that
// needs them rather than staged across per-body arrays: this pass runs at
// full resolution, and every array here is private (stack) memory priced
// into the whole pass's occupancy, not just the state texels.

// Incident sunlight relative to 1 AU. A moon inside its primary's shadow is
// folded in as less incident light, so the dot, the halo, the surface and
// the cull all take it with no second path; the ramp is the sun's angular
// width from there, a real penumbra. A scalar assumes in or out. relP is the
// primary's position for moons, ignored otherwise.
fn bodyIrrAt(i: i32, relSun: vec3f, relI: vec3f, relP: vec3f) -> f32 {
    var toSun: vec3f = relSun - relI;
    var dSun: f32 = max(length(toSun), 1.0);
    var irr: f32 = sunIrradianceRel(dSun);
    if (i >= FIRST_MOON) {
        var toP: vec3f = relP - relI;
        var dP: f32 = max(length(toP), 1.0);
        var aP: f32 = asin(clamp(bodyRad(moonPrimary(i)) / dP, 0.0, 1.0));
        var aS: f32 = asin(clamp(bodyRad(0) / dSun, 0.0, 1.0));
        var sep: f32 = acos(clamp(dot(toP / dP, toSun / dSun), -1.0, 1.0));
        irr *= smoothstep(aP - aS, aP + aS, sep);
    }
    return irr;
}

// The body's total reject half-angle: its disc (with the moon illusion's
// drawn-size headroom on airless bodies) plus however far its halo stays
// above the cull level. The halo's wide lobe falls as exp(-15d), so a dim
// dot's visible reach is a fraction of BODY_GLARE_REACH -- the fixed cap
// handed most of the sky a reject cone for halos no display level can show,
// and the per-pixel loops paid the survivors. The 0.2 folds the halo's own
// 0.025 amplitude against the cull level with the night-adaptation gain's
// worth of margin.
fn bodyConeAng(i: i32, angR: f32, tint: vec3f, isNearest: bool) -> f32 {
    // The renderer fades the halo out as a body becomes a landscape (see
    // bodyGlare's smoothstep(0.35, 0.55, angR)); the reach reserved here must
    // fade with it, or a resolved body keeps a cone every pixel pays for a
    // halo that multiplies to zero.
    var fade: f32 = 1.0 - smoothstep(0.35, 0.55, angR);
    var tMax: f32 = max(max(tint.r, tint.g), tint.b) * max(fade, 1.0e-6);
    var halo: f32 = clamp(log(tMax * (0.2 / BODY_CULL_LEVEL)) * (1.0 / 15.0),
                       0.01, BODY_GLARE_REACH);
    // Moon-illusion headroom only for bodies the illusion can actually scale:
    // the tint writer excludes the nearest body, whose drawn disc is exactly
    // angR -- and which is the body most likely to be filling the screen.
    var disc: f32 = angR * (select(1.0 + MOON_ILLUSION, 1.0, (bodyHasAtmosphere(i) || isNearest)));
    return disc + halo;
}

// What leaves the body towards the camera: phase angle measured at the body,
// between the sun and us. Each phase law matches its body's surface law in
// the renderer's bodyShade.
fn bodyPhsAt(i: i32, relSun: vec3f, relI: vec3f) -> f32 {
    if (i == 0) { return 1.0; }
    var toSun: vec3f = relSun - relI;
    var dSun: f32 = max(length(toSun), 1.0);
    var cosA: f32 = dot(toSun / dSun, -relI / max(length(relI), 1.0));
    return select(lsPhase(cosA) * oppositionSurge(cosA), lambertPhase(cosA), bodyHasAtmosphere(i));
}

// Camera -> body i. After a spawn or rebase the table still holds positions
// against the previous origin, which decode to distance 0 and let collision
// shove the camera past the Sun, so while `rebased` is set this recomputes
// them directly.
fn bodyRel(i: i32, rebased: bool, origin: FixedPos, camLocal: vec3f) -> vec3f {
    if (rebased) { return fp_relTo(origin, fp_fromWorld(bodyPos(i))); }
    return fo_decode(fetchHP(iChannel0, BODY_TEX0 + i * 3    ),
                     fetchHP(iChannel0, BODY_TEX0 + i * 3 + 1),
                     fetchHP(iChannel0, BODY_TEX0 + i * 3 + 2)) - camLocal;
}

// Irradiance at body b, from this frame's camera-relative positions.
fn bodyIrr(b: i32, gRel: ptr<function, array<vec3f, NUM_BODIES>>) -> f32 {
    return bodyIrrAt(b, gRel[0], gRel[b], gRel[select(0, moonPrimary(b), b >= FIRST_MOON)]);
}

fn mainImage(fragColor: ptr<function, vec4f>, fragCoord: vec2f) {
    var px: vec2i = vec2i(fragCoord);
    if (px.x > TX_LAST || px.y > 0) { *fragColor = vec4f(0.0); return; }

    // ---- PER-BODY FAST PATH ----
    // The per-body blocks need the clock, the camera frame and two or three
    // ephemeris evaluations -- not the state machine, whose nearest/collision
    // scans and full ephemeris staging otherwise run in every one of these
    // texels and dominate the pass. They read the PREVIOUS frame's origin,
    // camera and clock: one frame of latency on direction-class data, within
    // the cones' own slack at flight speeds (rotation moves no body
    // direction; only translation does, at v*dt/distance). Everything
    // consumed at metre precision -- the BODY_TEX positions, the camera
    // texels, TX_NEAR -- stays on the same-frame heavy path below, because
    // mixing origin epochs across a rebase displaces geometry by the rebase
    // quantum. Stale or spawn frames fall through to the heavy path, which
    // owns the respawn.
    if ((px.x >= TX_BODY0 && px.x < BODY_TEX0) || px.x >= TX_POLE0) {
        if (px.x >= TX_POLE0) {          // constants; no state at all
            var b: i32 = px.x - TX_POLE0;
            *fragColor = vec4f(bodyPole(b), 1.0 / (1.0 - bodyOblate(b)));
            return;
        }
        if (px.x >= TX_ATMO0 && px.x < TX_ATMO0 + NUM_BODIES) {
            var a: BodyDesc = bodyDesc(px.x - TX_ATMO0);
            *fragColor = vec4f(a.betaR * BETA_SCALE, a.hR);
            return;
        }
        if (px.x >= TX_ATMO1 && px.x < TX_ATMO1 + NUM_BODIES) {
            var a: BodyDesc = bodyDesc(px.x - TX_ATMO1);
            *fragColor = vec4f(a.betaM * BETA_SCALE, a.hM);
            return;
        }
        var f0: vec4f = fetchHP(iChannel0, 0);
        if (f0.w == STATE_MAGIC) {
            var org: FixedPos = FixedPos(f0.xyz,
                                    fetchHP(iChannel0, 1).xyz,
                                    fetchHP(iChannel0, 2).xyz,
                                    d3_unpack(fetchHP(iChannel0, 3),
                                              fetchHP(iChannel0, 4).w),
                                    fetchHP(iChannel0, 4).xyz);
            var cam: vec3f = fetchHP(iChannel0, TX_CAM_INT).xyz
                     + fetchHP(iChannel0, TX_CAM_FRAC).xyz;
            simClockSet(fetchHP(iChannel0, TX_TIME));
            var pxAng: f32 = 1.0 / iResolution.y;

            var b: i32 = select(select(select(px.x - TX_BODY0, px.x - TX_BDIR0, (px.x >= TX_BDIR0)), px.x - TX_TINT0, (px.x >= TX_TINT0)), px.x - TX_SURF0, (px.x >= TX_SURF0));
            var relB: vec3f = fp_relTo(org, fp_fromWorld(bodyPos(b))) - cam;
            var relS: vec3f = fp_relTo(org, fp_fromWorld(bodyPos(0))) - cam;
            var relP: vec3f = select(relS, fp_relTo(org, fp_fromWorld(bodyPos(moonPrimary(b)))) - cam, (b >= FIRST_MOON));
            var dB: f32 = max(length(relB), 1.0);
            var angR: f32 = asin(clamp(bodyRad(b) / dB, 0.0, 1.0));
            var irr: f32 = bodyIrrAt(b, relS, relB, relP);

            if (px.x < TX_BDIR0) {           // TX_BODY: px, irr, angR, phase
                *fragColor = vec4f(min((bodyRad(b) / dB) / pxAng, 4096.0), irr,
                                 angR, bodyPhsAt(b, relS, relB));
            } else if (px.x < TX_TINT0) {    // TX_BDIR: direction + reject
                var tint: vec3f = bodyDotTint(b, angR, irr);
                var nearB: bool = b == i32(fetchHP(iChannel0, TX_HUD).y + 0.5);
                var reach: f32 = select(conePack(bodyConeAng(b, angR, tint,
                                                                 nearB)), CONE_CULLED, (max(max(tint.r, tint.g), tint.b) < BODY_CULL_LEVEL));
                *fragColor = vec4f(relB / dB, reach);
            } else if (px.x < TX_SURF0) {    // TX_TINT: tint + illusion factor
                var hud: vec4f = fetchHP(iChannel0, TX_HUD);
                var nI: i32 = i32(hud.y + 0.5);
                var ill: f32 = 1.0;
                if (b != 0 && b != nI && !bodyHasAtmosphere(b)) {
                    var relN: vec3f = fp_relTo(org, fp_fromWorld(bodyPos(nI))) - cam;
                    ill += hud.z * (1.0 - hud.w) * MOON_ILLUSION
                         * exp(-max(dot(relB / dB, -normalize(relN)), 0.0)
                               * (1.0 / MOON_ILLUSION_ALT));
                }
                *fragColor = vec4f(bodyDotTint(b, angR, irr), ill);
            } else {                         // TX_SURF: surf tint + transits
                var castPk: f32 = 0.0;
                for (var m: i32 = moonFirst(b); m <= moonLast(b); m++) {
                    var relM: vec3f = fp_relTo(org, fp_fromWorld(bodyPos(m))) - cam;
                    var s: vec3f = normalize(relS - relM);
                    var d: vec3f = relB - relM;
                    var t: f32 = dot(d, s);
                    if (t <= 0.0) { continue; }
                    if (length(d - s * t) < bodyRad(b) + bodyRad(m)) {
                        if      (castPk == 0.0) { castPk = f32(m); }
                        else if (castPk < 45.0) { castPk = castPk * 45.0 + f32(m); }
                    }
                }
                *fragColor = vec4f(bodySurfTint(b, irr), castPk);
            }
            return;
        }
    }

    var aspect: f32 = iResolution.x / iResolution.y;

    var p0: vec4f = fetchHP(iChannel0, 0);
    var p1: vec4f = fetchHP(iChannel0, 1);
    var p2: vec4f = fetchHP(iChannel0, 2);
    var p3: vec4f = fetchHP(iChannel0, 3);
    var p4: vec4f = fetchHP(iChannel0, 4);
    var p5: vec4f = fetchHP(iChannel0, TX_CAM_INT);
    var p6: vec4f = fetchHP(iChannel0, TX_CAM_FRAC);
    var p7: vec4f = fetchHP(iChannel0, TX_ORIENT);
    var p8: vec4f = fetchHP(iChannel0, TX_NAV);
    var p9: vec4f = fetchHP(iChannel0, TX_UP);
    var pL: vec4f = fetchHP(iChannel0, TX_LOCK);
    var pA: vec4f = fetchHP(iChannel0, TX_ATTRACT);
    var pM: vec4f = fetchHP(iChannel0, TX_MOUSE);
    var pB: vec4f = fetchHP(iChannel0, TX_BASEFWD);
    var pI2: vec4f = fetchHP(iChannel0, TX_INFO2);

    var origin: FixedPos = FixedPos(p0.xyz, p1.xyz, p2.xyz, d3_unpack(p3, p4.w), p4.xyz);
    var camLocal: vec3f = p5.xyz + p6.xyz;
    var rebaseCount: f32 = p5.w;

    // STATE_MAGIC keys the check to the texel layout; see its definition.
    var valid: bool = (p0.w == STATE_MAGIC)
        && all((origin.d0 < vec3f(B))) && all((origin.d0 >= vec3f(0.0)))
        && all((origin.d1 < vec3f(B))) && all((origin.d1 >= vec3f(0.0)))
        && all((origin.d2 < vec3f(B))) && all((origin.d2 >= vec3f(0.0)))
        && (abs(p7.z) < 2.0 * YAW_SCALE) && (abs(p7.x) < 4.0 * YAW_SCALE)
        && (length(p5.xyz) < 8192.0);

    // ======== SIMULATION ========
    // The engine's CPU update(): clock, input, camera, autopilot, collision.
    // Nothing below the RENDER PREP banner reads this section except through
    // the state it writes.

    // ---- TIME WARP: , slower, . faster; , at 1x returns to now ----
    // The offset advances in base-1024 lanes so storage stays fp16-exact while
    // the arithmetic runs fp32; layout at TX_TIME. Only rate - 1 accumulates,
    // so 1x is bit-stable. Before the spawn block: bodyPos reads the clock.
    var pT: vec4f = fetchHP(iChannel0, TX_TIME);
    var pT2: vec4f = fetchHP(iChannel0, TX_TIME2);
    if (iFrame == 0 || !valid) { pT = vec4f(0.0); pT2 = vec4f(0.0); }
    var cKey: bool = keyDown(188); var pKey: bool = keyDown(190);
    var wIdx: f32 = pT2.x;
    if (cKey && pT2.y < 0.5) {
        if (wIdx > 0.5) { wIdx -= 1.0; }
        else            { pT = vec4f(0.0); }   // already at 1x: back to now
    }
    if (pKey && pT2.z < 0.5) { wIdx = min(wIdx + 1.0, 6.0); }
    var warp: f32 = TIME_WARPS[i32(wIdx + 0.5)];
    // ~172-year ceiling on the offset (w carries base-2048 high days), frozen
    // at the cap, not wrapped -- enough for Halley's 2061 and 2134 returns.
    if (warp > 1.0 && (pT.w * 2048.0 + pT.x) < 62800.0) {
        pT.z += (warp - 1.0) * iTimeDelta * (1048576.0 / 86400.0);
        var cy: f32;
        cy = floor(pT.z * (1.0 / 1024.0)); pT.z -= cy * 1024.0; pT.y += cy;
        cy = floor(pT.y * (1.0 / 1024.0)); pT.y -= cy * 1024.0; pT.x += cy;
        cy = floor(pT.x * (1.0 / 2048.0)); pT.x -= cy * 2048.0; pT.w += cy;
    }
    simClockSet(pT);

    var yaw: f32; var pitch: f32; var speedFactor: f32; var prevMouse: vec2f; var targetPlanet: i32;
    var lockState: f32; var prevR: f32; var hudOn: f32; var prevH: f32; var targetsOn: f32; var prevT: f32; var fpvOn: f32; var prevF: f32;
    var attractOn: f32; var attractT: f32; var attractTour: f32; var attractPhase: f32;
    var alignT: f32 = select(pB.w, ALIGN_PITCH_TIME, (iFrame == 0 || !valid));
    var rebased: bool = false;
    var spawnUp: vec3f = vec3f(0.0);

    if (iFrame == 0 || !valid) {
        // Spawn at the NEXT full moon, where the opposition surge lives. Newton
        // on the true elongation via the synodic rate: the first step aims
        // forward around the circle, the rest are wrapped refinements; three
        // land within 0.05 deg of phase. The offset writes to TX_TIME like any
        // warp, so `,` at 1x still returns to now, and the date row shows it.
        var dFull: f32 = 0.0;
        for (var k: i32 = 0; k < 3; k++) {
            var e: f32 = pi - moonElong();
            dFull += (select(modF(e + pi, 2.0 * pi) - pi, modF(e, 2.0 * pi), (k == 0))) * (1.0 / 0.212769);
            var w: f32 = floor(dFull); var f: f32 = (dFull - w) * 1024.0;
            pT = vec4f(w, floor(f), (f - floor(f)) * 1024.0, 0.0);
            simClockSet(pT);
        }

        // Earth backlit, the sun a bead on the rim. Placed ON the limb curve so
        // the hold below inherits it with nothing to correct -- anywhere off it
        // and the 0.4 s approach constant yanks the shot away.
        var bp: vec3f = bodyPos(3);
        var R: f32 = bodyRad(3);
        var s: vec3f = normalize(-bp);                        // body -> sun
        var sunAngR: f32 = asin(bodyRad(0) / length(bp));

        var u: f32 = limbShotParam(sunAngR, SPAWN_SUN_BEAD);
        var rho: f32 = mix(AP_R_CRUISE, AP_R_LIMB, u);
        var th: f32 = radians(mix(AP_TH_CRUISE, AP_TH_LIMB, u));
        var t: vec3f = normalize(vec3f(0.0, 1.0, 0.0) - s * s.y);   // polar plane through north
        spawnUp   = s * cos(th) + t * sin(th);                  // body -> camera
        origin    = fp_fromWorld(bp + spawnUp * (rho * R));
        camLocal  = vec3f(0.0);

        // The tour's own framing, so this is the pose it would have arrived at.
        var horizonAz: vec3f = normalize(s * sin(th) - t * cos(th));
        var phi: f32 = -pi * 0.5 + max(asin(1.0 / rho) * AP_COMPOSE, AP_MIN_TILT);
        var lookDir: vec3f = horizonAz * cos(phi) + spawnUp * sin(phi);
        var sbx: vec3f; var sbz: vec3f; buildFrame(spawnUp, &sbx, &sbz);
        yaw   = atan2(dot(lookDir, sbz), dot(lookDir, sbx));
        pitch = asin(clamp(dot(lookDir, spawnUp), -1.0, 1.0));

        prevMouse = iMouse.xy;
        targetPlanet = 0; speedFactor = 0.3; rebaseCount = 0.0;
        lockState = 0.0; prevR = 0.0;
        hudOn = 0.0; prevH = 0.0;
        targetsOn = 0.0; prevT = 0.0;   // opt-in helpers, both off to start
        fpvOn     = 0.0; prevF = 0.0;
        attractOn = 1.0; attractTour = 3.0;
        attractPhase = AP_OPEN; attractT = 0.0;
        rebased = true;
    } else {
        yaw = orientYaw(p7); pitch = orientPitch(p7); prevMouse = mouseUnpack(pM);
        targetPlanet = i32(p8.x); speedFactor = p8.y;
        lockState = pL.x; prevR = pL.y; hudOn = pL.z; prevH = pL.w;
        targetsOn = p8.z; prevT = p8.w;
        fpvOn = pI2.z; prevF = pI2.w;
        attractOn = pA.x; attractT = pA.y; attractTour = pA.z; attractPhase = pA.w;
    }

    // After a spawn or rebase the table still holds positions against the previous
    // origin, which decode to distance 0 and let collision shove the camera past
    // the Sun. Recompute directly while `rebased` is set.
    // (bodyRel, above mainImage, does this.)

    // ---- INPUT: buttons, slider, look ----
    // manualOverride cancels the autopilot; userInput is broader and only retires
    // attract. A planet button retargets rather than overrides, but is still input.
    // Hit-tested where the press STARTED, so a look-drag across a widget cannot
    // hijack it. abs() because Shadertoy negates iMouse.w after the first frame.
    var clickUV: vec2f = abs(iMouse.zw) / iResolution.xy;
    var hudClicked: bool = (iMouse.z > 0.0) && railHit(clickUV, HUD_TOGGLE_C, aspect);
    var tgtClicked: bool = (iMouse.z > 0.0) && leftBtnHit(clickUV, 1, aspect);
    var fpvClicked: bool = (iMouse.z > 0.0) && leftBtnHit(clickUV, 2, aspect);
    var illClicked: bool = (iMouse.z > 0.0) && leftBtnHit(clickUV, 3, aspect);
    var adpClicked: bool = (iMouse.z > 0.0) && leftBtnHit(clickUV, 4, aspect);

    var manualOverride: bool = false;
    // Any press retires attract -- except the overlay toggles, which are what you
    // press in order to WATCH the tour.
    var userInput: bool = (iMouse.z > 0.0) && !hudClicked && !tgtClicked && !fpvClicked
                  && !illClicked && !adpClicked;
    var lookInput: bool = false;              // look-drag only; cancels the align settle
    var alignClicked: bool = false;
    if (iMouse.z > 0.0) {
        var btn: i32 = planetButtonAt(clickUV, aspect);
        if (hudClicked || tgtClicked || fpvClicked || illClicked || adpClicked) {
            // Ahead of the slider, which claims all of x > 0.92 regardless of y
        } else if (btn > 0) {
            targetPlanet = btn;                       // engage autopilot, not an override
        } else if (speedRailHit(clickUV)) {
            manualOverride = true;
            speedFactor = speedFromY(iMouse.y / iResolution.y);
        } else if (leftBtnHit(clickUV, 0, aspect)) {
            alignClicked = true;                      // toggles align-lock, see below
        } else {
            var delta: vec2f = iMouse.xy - prevMouse;
            if (abs(iMouse.z - iMouse.x) < 1.0 && abs(iMouse.w - iMouse.y) < 1.0) { delta = vec2f(0.0); }
            if (length(delta) > 0.0) { manualOverride = true; lookInput = true; }
            yaw   += delta.x * MOUSE_SENS;
            pitch  = clamp(pitch + delta.y * MOUSE_SENS, -pi/2.0 + 0.01, pi/2.0 - 0.01);
        }
    }
    prevMouse = iMouse.xy;

    // ---- NEAREST BODY ----
    // Scored in the body's OWN radii -- the influence envelope's yardstick.
    // Raw metres would let a km-scale moonlet outbid the planet beneath it
    // and take the camera frame, align context and info card with it;
    // radius-relative still lets a genuine close approach capture.
    var minScore: f32 = 1e30;
    var minAlt: f32 = 0.0; var nearRel: vec3f = vec3f(0.0); var nearRad: f32 = 1.0; var nearIdx: i32 = 0;
    for (var i: i32 = 0; i < NUM_BODIES; i++) {
        var rel: vec3f = bodyRel(i, rebased, origin, camLocal);
        var alt: f32 = oblLen(rel, bodyPole(i), 1.0 / (1.0 - bodyOblate(i))) - bodyRad(i);
        var score: f32 = alt / bodyRad(i);
        if (score < minScore) {
            minScore = score;
            minAlt = alt; nearRel = rel; nearRad = bodyRad(i); nearIdx = i;
        }
    }
    minAlt = max(minAlt, 0.0);
    var influence: f32 = 1.0 - smoothstep(4.0 * nearRad, 8.0 * nearRad, minAlt);

    // ---- HUD VISIBILITY: H key or the top-right button ----
    // Rising edge: iMouse.z stays set for the whole press, so a level test would
    // toggle every frame. Not userInput -- see above.
    var hudInputActive: bool = keyDown(72) || hudClicked;
    if (hudInputActive && prevH < 0.5) { hudOn = 1.0 - hudOn; }
    prevH = select(0.0, 1.0, hudInputActive);

    // ---- TARGET MARKERS: T key or the second left button ----
    // Same latch, same reason it is not userInput.
    var tgtInputActive: bool = keyDown(84) || tgtClicked;
    if (tgtInputActive && prevT < 0.5) { targetsOn = 1.0 - targetsOn; }
    prevT = select(0.0, 1.0, tgtInputActive);

    // ---- FLIGHT PATH VECTOR: F key or the third left button ----
    var fpvInputActive: bool = keyDown(70) || fpvClicked;
    if (fpvInputActive && prevF < 0.5) { fpvOn = 1.0 - fpvOn; }
    prevF = select(0.0, 1.0, fpvInputActive);

    // ---- MOON ILLUSION: M key or the fourth left button ----
    // State rides TX_HUD.w, the texel Buffer B already reads for the effect;
    // the latch rides TX_TIME2.w. Stored INVERTED (1 = off): a stale or zeroed
    // state buffer reads 0, so the effect is on by default even across a live
    // recompile, which keeps the old buffer and skips the spawn defaults.
    var illOff: f32 = select(fetchHP(iChannel0, TX_HUD).w, 0.0, (iFrame == 0 || !valid));
    var illInputActive: bool = keyDown(77) || illClicked;
    if (illInputActive && pT2.w < 0.5) { illOff = 1.0 - illOff; }
    var prevM: f32 = select(0.0, 1.0, illInputActive);

    // ---- NIGHT ADAPTATION TOGGLE: N key or the fifth left button ----
    // Same inverted-storage trick as the illusion: zero state means on.
    var pAd: vec4f = fetchHP(iChannel0, TX_ADAPT);
    var adpOff: f32 = select(pAd.x, 0.0, (iFrame == 0 || !valid));
    var adpInputActive: bool = keyDown(78) || adpClicked;
    if (adpInputActive && pAd.y < 0.5) { adpOff = 1.0 - adpOff; }

    // ---- ALIGN LOCK: R key or the first left button, context-sensitive, auto-release ----
    // ---- DEBUG STATE READOUT: V key ----
    // Prints the camera state and the near-silhouette angles on the HUD, so a
    // view can be quoted verbatim in a bug report and replayed offline.
    var pDbg: vec4f = fetchHP(iChannel0, TX_DBG);
    var dbgOn: f32 = select(pDbg.x, 0.0, (iFrame == 0 || !valid));
    var dbgInputActive: bool = keyDown(86);
    if (dbgInputActive && pDbg.y < 0.5) { dbgOn = 1.0 - dbgOn; }

    var alignInputActive: bool = keyDown(82) || alignClicked;
    if (alignInputActive) { userInput = true; }
    var rPressed: bool = alignInputActive && (prevR < 0.5);
    prevR = select(0.0, 1.0, alignInputActive);

    if (rPressed) {
        if (lockState > 0.0)      { lockState = 0.0; }
        else if (influence > 0.0) { lockState = 1.0; }
        else                      { lockState = 2.0; }
        if (lockState > 0.0) { alignT = 0.0; }         // arm the pitch settle
    }
    if (lockState == 1.0 && influence <= 0.0) { lockState = 0.0; }
    if (lookInput) { alignT = ALIGN_PITCH_TIME; }      // manual look cancels the settle

    // ---- BASE FRAME ----
    // Two stacked transforms: this base carries the alignment, yaw/pitch ride on
    // top. Rotating the basis rigidly keeps the heading reference travelling with
    // it, so held yaw stays put while up moves.
    var up: vec3f; var baseFwd: vec3f; var baseSide: vec3f;
    baseFrame(p9, pB, &up, &baseFwd, &baseSide);
    if (iFrame == 0 || !valid) {
        up = spawnUp;                        // local up at the opening waypoint
        var t: vec3f; var u: vec3f; buildFrame(up, &t, &u);
        baseFwd = t; baseSide = u;
    }

    var desiredUp: vec3f = up; var rate: f32 = 0.0;
    if (lockState == 1.0) { desiredUp = -normalize(nearRel); rate = 1.5 * max(influence, 0.25); }
    if (lockState == 2.0) { desiredUp = vec3f(0.0, 1.0, 0.0); rate = 1.0; }

    var axis: vec3f = cross(up, desiredUp);
    var sn: f32 = length(axis);
    if (rate > 0.0 && sn > 1e-6) {
        axis /= sn;
        // Rate floor: the stored axes quantise at ~4.9e-4 rad, and a purely
        // proportional step falls under that near convergence, stranding the
        // horizon ~0.5 deg off level.
        var remain: f32 = atan2(sn, dot(up, desiredUp));
        var ang: f32 = min(max(remain * min(iTimeDelta * rate, 1.0),
                            ALIGN_MIN_RATE * iTimeDelta), remain);
        up      = normalize(rotAxis(up, axis, ang));
        baseFwd = rotAxis(baseFwd, axis, ang);
        baseFwd = normalize(baseFwd - up * dot(baseFwd, up));
        baseSide = cross(baseFwd, up);
    }
    var alignMode: f32 = lockState;

    // ---- PITCH SETTLE ----
    // Nadir from orbit, level on the ground, blended across the last radius of
    // descent. Interpolating against the REMAINING time lands on target exactly as
    // the timer expires. Yaw is never driven here.
    if (alignT < ALIGN_PITCH_TIME) {
        var bodyPitch: f32 = asin(clamp(dot(normalize(nearRel), up), -1.0, 1.0));
        var nadir: f32 = smoothstep(0.02 * nearRad, 1.0 * nearRad, minAlt);
        var pitchTarget: f32 = bodyPitch * nadir;
        pitch = mix(pitch, pitchTarget,
                    clamp(iTimeDelta / max(ALIGN_PITCH_TIME - alignT, 1e-4), 0.0, 1.0));
        alignT = min(alignT + iTimeDelta, ALIGN_PITCH_TIME);
    }
    pitch = clamp(pitch, -pi/2.0 + 0.01, pi/2.0 - 0.01);   // sole bound on pitch

    var forward: vec3f = dirFromAngles(yaw, pitch, baseFwd, up, baseSide);
    var right: vec3f = normalize(cross(forward, up));
    var upC: vec3f = cross(right, forward);   // camera-space up, for the FPV projection

    // ---- MOVEMENT ----
    var speed: f32 = exp2(mix(log2(BASE_SPEED), log2(BOOST_SPEED), speedFactor));

    var moveDir: vec3f = vec3f(0.0);
    var kbMove: bool = false;
    if (keyDown(87)) { moveDir += forward; manualOverride = true; kbMove = true; }
    if (keyDown(83)) { moveDir -= forward; manualOverride = true; kbMove = true; }
    if (keyDown(68)) { moveDir += right;   manualOverride = true; kbMove = true; }
    if (keyDown(65)) { moveDir -= right;   manualOverride = true; kbMove = true; }
    if (keyDown(69)) { moveDir += up;      manualOverride = true; kbMove = true; }
    if (keyDown(81)) { moveDir -= up;      manualOverride = true; kbMove = true; }
    // 1-8 the planets, 9 Pluto (the ninth-planet reflex), 0 Ceres.
    for (var i: i32 = 48; i <= 57; i++)
        { if (keyDown(i)) {
            targetPlanet = select(select(i - 48, IDX_PLUTO, (i == 57)), IDX_CERES, (i == 48));
            userInput = true;
        } }
    if (manualOverride) { targetPlanet = 0; }
    if (length(moveDir) > 0.0) { moveDir = normalize(moveDir); }

    // ---- ATTRACT MODE ----
    if (manualOverride || userInput) { attractOn = 0.0; }
    if (attractOn > 0.5) {
        var tb: i32 = i32(attractTour);
        if (!onTour(tb)) { tb = 3; }              // stale texel -> resume at Earth
        attractTour = f32(tb);
        targetPlanet = tb;                    // HUD readout and button highlight only
        attractT += iTimeDelta;

        var P: vec3f = bodyRel(tb, rebased, origin, camLocal);               // camera -> body
        var R: f32 = bodyRad(tb);
        var rLand: f32 = R + EYE_HEIGHT + 1.0;
        // Spherical on purpose: the path rides bodyRad, which circumscribes the
        // oblate ground, so it can never penetrate; the collision pass is oblate.
        var d: f32 = max(length(P), R + EYE_HEIGHT);
        var up0: vec3f = -P / d;                          // body -> camera: local up here
        var s: vec3f = normalize(bodyRel(0, rebased, origin, camLocal) - P);      // body -> sun

        // Orbital plane through the camera; fallback for the sun-body line.
        var north: vec3f = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), (abs(s.y) < 0.98));
        var tang: vec3f = up0 - s * dot(up0, s);
        var t: vec3f = select(normalize(north - s * dot(north, s)), normalize(tang), (length(tang) > 1e-3));

        var thT: f32; var rT: f32;                        // shot target, polar about the body
        if (attractPhase == AP_OPEN) {
            // The sun sets behind the limb, SPAWN_SUN_BEAD deep to occulted --
            // ground the limb sweep below covers in about one frame, hence its
            // own phase.
            var sunAngR: f32 = asin(clamp(bodyRad(0) / length(bodyRel(0, rebased, origin, camLocal) - P), 0.0, 1.0));
            var u1: f32 = limbShotParam(sunAngR, 1.0);           // sun fully behind
            var u: f32 = mix(limbShotParam(sunAngR, SPAWN_SUN_BEAD), u1,
                           clamp(attractT / AP_T_OPEN, 0.0, 1.0));
            thT = mix(AP_TH_CRUISE, AP_TH_LIMB, u);
            rT  = mix(AP_R_CRUISE, AP_R_LIMB, u) * R;
            if (attractT > AP_T_OPEN) {       // resume the sweep from this pose
                attractPhase = AP_LIMB;
                attractT = AP_T_LIMB * invSmoothstep(u1);
            }
        } else if (attractPhase == AP_CRUISE) {
            thT = AP_TH_CRUISE; rT = AP_R_CRUISE * R;
        } else if (attractPhase == AP_LIMB) {
            var u: f32 = smoothstep(0.0, 1.0, attractT / AP_T_LIMB);
            thT = mix(AP_TH_CRUISE, AP_TH_LIMB, u);
            rT  = mix(AP_R_CRUISE, AP_R_LIMB, u) * R;
        } else if (attractPhase == AP_DESCEND) {
            // Midnight round to dawn as it drops, so the descent is toward light.
            var u: f32 = smoothstep(0.0, 1.0, attractT / AP_T_DESCEND);
            thT = mix(AP_TH_LIMB, AP_TH_LAND, u);
            rT  = mix(AP_R_LIMB * R, rLand, u);
        } else if (attractPhase == AP_SURFACE) {
            var u: f32 = smoothstep(0.0, 1.0, attractT / AP_T_SURFACE);
            thT = mix(AP_TH_LAND, AP_TH_SURFACE, u);
            rT  = rLand;
        } else {
            var u: f32 = smoothstep(0.0, 1.0, attractT / AP_T_CLIMB);
            thT = AP_TH_SURFACE;
            rT  = mix(rLand, AP_R_CLIMB * R, u);
        }

        var th: f32 = radians(thT);
        var wp: vec3f = P + (s * cos(th) + t * sin(th)) * rT;
        var dw: f32 = length(wp);

        var rate: f32 = select(ATTRACT_MOVE_RATE, ATTRACT_CRUISE_RATE, (attractPhase == AP_CRUISE));
        moveDir  = select(vec3f(0.0), wp / dw, (dw > 1.0));
        speed = select(0.0, min(dw * rate, ATTRACT_CRUISE_MAX), (dw > 1.0));

        // The cruise advances on arrival, its length varying by orders of
        // magnitude; the rest are timed. Each starts where the last curve ended.
        if (attractPhase == AP_CRUISE) {
            if (dw < 0.5 * R || attractT > AP_T_CRUISE_MAX) { attractPhase = AP_LIMB; attractT = 0.0; }
        } else if (attractPhase == AP_LIMB && attractT > AP_T_LIMB) {
            attractPhase = AP_DESCEND; attractT = 0.0;
        } else if (attractPhase == AP_DESCEND && attractT > AP_T_DESCEND) {
            attractPhase = AP_SURFACE; attractT = 0.0;
        } else if (attractPhase == AP_SURFACE && attractT > AP_T_SURFACE) {
            attractPhase = AP_CLIMB; attractT = 0.0;
        } else if (attractPhase == AP_CLIMB && attractT > AP_T_CLIMB) {
            attractPhase = AP_CRUISE; attractT = 0.0;
            attractTour  = f32(tourNext(tb));   // cycles the PBTN_BODY route
        }

        // Framed from the camera's own polar position, so it stays continuous
        // whatever the waypoint does. horizonAz points sun-ward along the local
        // horizon, which is also the descent's direction of travel.
        var cth: f32 = clamp(dot(up0, s), -1.0, 1.0);
        var sth: f32 = sqrt(max(1.0 - cth * cth, 0.0));
        var horizonAz: vec3f = normalize(s * sth - t * cth);
        var angR: f32 = asin(clamp(R / d, 0.0, 1.0));
        var phi: f32 = -pi * 0.5 + max(angR * AP_COMPOSE, AP_MIN_TILT);
        var lookDir: vec3f = normalize(horizonAz * cos(phi) + up0 * sin(phi));

        // In the base frame, so the aim survives whatever the align lock does.
        var fL: vec3f = vec3f(dot(lookDir, baseFwd), dot(lookDir, up), dot(lookDir, baseSide));
        var k: f32 = min(iTimeDelta * ATTRACT_TURN, 1.0);
        yaw  += (modF(atan2(fL.z, fL.x) - yaw + pi, 2.0 * pi) - pi) * k;
        pitch = mix(pitch, asin(clamp(fL.y, -1.0, 1.0)), k);

        // Ground shots only. Attract owns pitch, so the settle stays closed.
        lockState = select(0.0, 1.0, (attractPhase == AP_DESCEND || attractPhase == AP_SURFACE));
        alignT = ALIGN_PITCH_TIME;
    }

    // ---- AUTOPILOT ----
    // Attract drives its own waypoints, and only borrows targetPlanet for the HUD.
    if (targetPlanet > 0 && attractOn < 0.5) {
        // Suspend an engaged align lock for the flight (state 3): holding
        // `up` on the nadir the climb-out steers along puts the ascent on
        // the yaw gimbal pole and alignFactor collapses. State 3 draws no
        // base-frame rotation, shows grey, clears on R like any lock, and
        // re-arms below.
        if (lockState == 1.0 || lockState == 2.0) { lockState = 3.0; }
        if (lockState == 3.0) { alignT = ALIGN_PITCH_TIME; }   // settle stays closed

        var b: i32 = targetPlanet;
        var viewOffset: vec3f = normalize(vec3f(0.1, 0.05, -0.99));
        var relTarget: vec3f = bodyRel(b, rebased, origin, camLocal) + viewOffset * (bodyRad(b) * 3.5);
        var dist: f32 = length(relTarget);

        if (dist > 500.0) {
            var localUp: vec3f = -normalize(nearRel);
            var ascend: f32 = 1.0 - smoothstep(0.02 * nearRad, 1.0 * nearRad, minAlt);
            var travelDir: vec3f = normalize(mix(relTarget / dist, localUp, ascend));

            var lookDir: vec3f = normalize(mix(normalize(bodyRel(b, rebased, origin, camLocal)), travelDir, ascend));
            var fL: vec3f = vec3f(dot(lookDir, baseFwd), dot(lookDir, up), dot(lookDir, baseSide));
            var targetPitch: f32 = asin(clamp(fL.y, -1.0, 1.0));
            var targetYaw: f32 = atan2(fL.z, fL.x);
            var yawDiff: f32 = modF(targetYaw - yaw + pi, pi * 2.0) - pi;
            var turnRate: f32 = min(iTimeDelta * 2.5, 1.0);
            yaw  += yawDiff * turnRate;
            pitch = mix(pitch, targetPitch, turnRate);

            var err: f32 = abs(modF(targetYaw - yaw + pi, pi * 2.0) - pi)
                      + abs(targetPitch - pitch);
            var alignFactor: f32 = smoothstep(0.5, 0.1, err);

            var departSpeed: f32 = max(minAlt, 50.0) * 1.5 + BASE_SPEED * 0.02;
            var arriveSpeed: f32 = dist * 0.9;
            speed = clamp(min(arriveSpeed, departSpeed) * alignFactor, 0.0, 5000000000000.0);
            moveDir  = travelDir;
        } else {
            targetPlanet = 0;
        }
    }

    // Re-arm a suspended lock when the flight ends, context-sensitively as an
    // R press decides; the settle arms with it, so arrival levels the horizon.
    if (lockState == 3.0 && (targetPlanet == 0 || attractOn > 0.5)) {
        lockState = select(2.0, 1.0, (influence > 0.0));
        alignT = 0.0;
    }

    camLocal += moveDir * speed * min(iTimeDelta, 0.05);
    var velocity: vec3f = moveDir * speed;

    // ---- COLLISION ----
    // In the oblate frame, or the floor sits 5,700 km above Saturn's poles.
    // Radial pushout: scaling rel by minD/d in the scaled frame maps back to
    // the same scalar on rel, since oblScale is linear.
    for (var i: i32 = 0; i < NUM_BODIES; i++) {
        var rel: vec3f = bodyRel(i, rebased, origin, camLocal);
        var d: f32 = oblLen(rel, bodyPole(i), 1.0 / (1.0 - bodyOblate(i)));
        var minD: f32 = bodyRad(i) + EYE_HEIGHT;
        if (d < minD) {
            if (d > 0.001) { camLocal -= rel * (minD / d - 1.0); }
            else           { camLocal -= vec3f(0.0, -1.0, 0.0) * minD; }
        }
    }

    // ---- BODY FOLLOW ----
    // The camera rides its nearest body, so parked means parked in body space:
    // without this Earth slides from under you at 30 km/s at 1x, at warp by
    // whole orbits. Riding the delta also cancels the fp32 quantisation jumps
    // of outer-planet world positions. New pose minus the stored table, both
    // origin-relative, so precision follows the distance to the body, not
    // heliocentric magnitudes; skipped when `rebased`, whose table is against
    // the previous origin.
    if (!rebased) {
        var newRel: vec3f = fp_relTo(origin, fp_fromWorld(bodyPos(nearIdx)));
        var oldRel: vec3f = fo_decode(fetchHP(iChannel0, BODY_TEX0 + nearIdx * 3),
                                fetchHP(iChannel0, BODY_TEX0 + nearIdx * 3 + 1),
                                fetchHP(iChannel0, BODY_TEX0 + nearIdx * 3 + 2));
        camLocal += newRel - oldRel;
    }

    // ---- REBASE ----
    if (any((abs(camLocal) > vec3f(REBASE_DIST)))) {
        var shift: vec3f = floor(camLocal);
        origin   = fp_add(origin, shift);
        camLocal -= shift;
        rebased = true; rebaseCount = modF(rebaseCount + 1.0, 1024.0);  // stays fp16-exact
    }

    // ======== RENDER PREP ========
    // The uniform-buffer builder: everything from here to OUTPUT resolves
    // screen-constant render state from the simulation above. (Two HUD
    // readouts -- target distance and the yaw wrap -- trail below by data
    // dependence; they are UI data, not render state.)

    // ---- BODY GEOMETRY (screen-constant; the pass's only per-body arrays) ----
    // From `origin`/`camLocal` after the rebase, matching the table this pass is
    // about to write; the stored one is still against the pre-rebase origin.
    // Everything else per-body derives on demand in its output branch -- see
    // bodyIrrAt above for why staging arrays here is a cost the whole pass pays.
    var pixAng: f32 = 1.0 / iResolution.y;
    var gRel: array<vec3f, NUM_BODIES>;
    var gDist: array<f32, NUM_BODIES>;
    var gAngR: array<f32, NUM_BODIES>;
    for (var i: i32 = 0; i < NUM_BODIES; i++) {
        gRel[i]  = fp_relTo(origin, fp_fromWorld(bodyPos(i))) - camLocal;
        gDist[i] = max(length(gRel[i]), 1.0);
        gAngR[i] = asin(clamp(bodyRad(i) / gDist[i], 0.0, 1.0));
    }

    // Extinction along the sun's path to the camera, for the glare halo. Only an
    // atmosphere the camera is inside contributes; from space this is 1.
    var sunTrans: vec3f = vec3f(1.0);
    var sunDirA: vec3f = gRel[0] / gDist[0];
    for (var i: i32 = 1; i < NUM_BODIES; i++) {
        var bd: BodyDesc = bodyDesc(i);
        if (!bd.hasAtmosphere || gDist[i] >= bd.rAtm) { continue; }
        var mu: f32 = dot(-gRel[i] / gDist[i], sunDirA);   // sun's zenith cosine
        sunTrans *= exp(-(bd.betaR * getOptDepth(gDist[i], mu, bd.rGround, bd.hR)
                        + bd.betaM * getOptDepth(gDist[i], mu, bd.rGround, bd.hM)));
    }

    var adaptStops: f32 = 0.0;
    // ---- NIGHT ADAPTATION (see ADAPT_STOPS) ----
    // Daylight estimate: on the ground, the sun's elevation over the local
    // horizon; aloft, its occlusion by the nearest body -- the blend is surface
    // proximity, not influence, which reaches 8 radii where horizons mean
    // nothing. Geometry only: an earlier transmittance-luma factor collapsed
    // at grazing sun while the sky was still lit, and pushed gain past 1 in
    // late afternoon -- the ocean glint blazed. The ramp sits wholly below the
    // horizon, so a risen sun is always gain 1. Integrated asymmetrically --
    // darkness comes slowly, light returns fast -- in log2 stops on
    // TX_SUNTRANS.w. The N toggle zeroes the TARGET, so switching off fades
    // over the light constant, not a snap.
    {
        var upA: vec3f = -nearRel / max(length(nearRel), 1.0);
        var dElev: f32 = smoothstep(-0.25, 0.0, dot(sunDirA, upA));
        var tSun: f32 = dot(nearRel, sunDirA);
        var perp: f32 = length(nearRel - sunDirA * tSun);
        // The sun itself can be nearest (heliocentric cruise); "inside the
        // sun's own shadow" is degenerate here and must read fully lit.
        var dShad: f32 = select(1.0, smoothstep(nearRad * 0.9, nearRad * 1.05, perp), (tSun > 0.0 && nearIdx != 0));
        var sFac: f32 = 1.0 - smoothstep(0.0, 0.25 * nearRad, minAlt);
        var D: f32 = mix(dShad, dElev, sFac);
        var aTgt: f32 = ADAPT_STOPS * (1.0 - D) * (1.0 - adpOff);
        var aPrev: f32 = select(fetchHP(iChannel0, TX_SUNTRANS).w, aTgt, (iFrame == 0 || !valid));
        var tau: f32 = select(ADAPT_LIGHT_T, ADAPT_DARK_T, (aTgt > aPrev));
        adaptStops   = mix(aTgt, aPrev, exp(-iTimeDelta / tau));
    }

    // ---- BELT WINDOW (see BELT_FIELD) ----
    // Where the camera sits against the main belt's torus, resolved here so the
    // renderer's per-pixel work stays a single texel read and one branch when
    // the field is compiled in. World Y is the ecliptic pole.
    var beltFac: f32;
    {
        var pHel: vec3f = -gRel[0];                       // camera, sun-centred
        var rP: f32 = length(pHel.xz) * (1.0 / AU_M);
        var hP: f32 = abs(pHel.y) * (1.0 / AU_M);
        beltFac = (smoothstep(BELT_R0 - 0.3, BELT_R0, rP)
                 - smoothstep(BELT_R1, BELT_R1 + 0.3, rP))
                * (1.0 - smoothstep(0.5 * BELT_H, 2.0 * BELT_H, hP));
    }

    // ---- ILLUSION FRAME + NEAR SILHOUETTE (scalars; see TX_NEAR) ----
    var illKA: f32 = influence * (1.0 - illOff) * MOON_ILLUSION;
    var illUpA: vec3f = -gRel[nearIdx] / gDist[nearIdx];
    var nBs: vec3f = oblScale(gRel[nearIdx], bodyPole(nearIdx),
                            1.0 / (1.0 - bodyOblate(nearIdx)));
    var nDs: f32 = max(length(nBs), 1.0);
    // Stored as a scaled versine; see CONE_VERS_SCALE for why neither a sine
    // nor a cosine survives this texel. The cosine comes off the geometry as
    // sqrt((d-R)(d+R))/d rather than sqrt(1 - sin^2), which cancels to nothing
    // from the surface, where d - R is meters against a 3400 km radius.
    var nRad: f32 = bodyRad(nearIdx);
    var nCos: f32 = select(0.0, sqrt((nDs - nRad) * (nDs + nRad)) / nDs, (nDs > nRad));
    // Shrunk by CONE_DIR_ERR in the same step: cos(t - e) ~ cos t + e sin t.
    var nSin: f32 = clamp(nRad / nDs, 0.0, 1.0);
    var nVers: f32 = (1.0 - min(nCos + CONE_DIR_ERR * nSin, 1.0)) * CONE_VERS_SCALE;
    var nRatio: f32 = gDist[nearIdx] / nDs;

    // ---- COMET STATE (constants at the comet CONFIG block) ----
    // Tail frame and activity are per-frame scene state, so they resolve here
    // and ride TX_COMET0/1; the renderer only integrates the glows. The dust
    // lag needs the orbital motion, taken as a two-day finite difference of
    // the ephemeris -- Halley moves fastest at perihelion, ~2 deg of true
    // anomaly over that step, well under the tail's own width.
    var cIon: vec3f; var cDust: vec3f; var cAct: f32; var cReach: f32;
    {
        var hHel: vec3f = gRel[IDX_HALLEY] - gRel[0];         // sun -> nucleus
        var rSun: f32 = max(length(hHel), 1.0);
        cIon = hHel / rSun;                              // anti-sunward
        cAct = pow(clamp(COMET_ACT_R * AU_M / rSun, 0.0, 1.0), 4.0);
        var ca: f32; var ce: f32; var ci: f32; var cN: f32; var cw: f32; var cM: f32;
        planetElements(IDX_HALLEY, simDays(), &ca, &ce, &ci, &cN, &cw, &cM);
        var h0: vec3f = keplerToWorld(ca, ce, radians(ci), radians(cN), radians(cw),
                                radians(modF(cM, 360.0)));
        planetElements(IDX_HALLEY, simDays() + 2.0, &ca, &ce, &ci, &cN, &cw, &cM);
        var h1: vec3f = keplerToWorld(ca, ce, radians(ci), radians(cN), radians(cw),
                                radians(modF(cM, 360.0)));
        var dv: vec3f = h1 - h0;
        var vHat: vec3f = dv / max(length(dv), 1.0);
        cDust = normalize(cIon - vHat * 0.35);
        // Ray-reject cone about the nucleus direction, covering both tails
        // plus margin; 2.0 parks the comet culled while dormant, exactly as
        // TX_BDIR's unsatisfiable bound does for a culled body.
        var L: f32 = COMET_L_ION * 1.3 * sqrt(max(cAct, 1.0e-4));
        cReach = select(cos(min(atan2(L, max(gDist[IDX_HALLEY] - L, 1.0)) + 0.1, pi)), 2.0, (cAct < 1.0e-4));
    }

    var tgtDist: f32 = select(0.0, max(oblLen(gRel[targetPlanet], bodyPole(targetPlanet),
                               1.0 / (1.0 - bodyOblate(targetPlanet)))
                        - bodyRad(targetPlanet), 0.0), (targetPlanet > 0));

    // Keeps yaw * YAW_SCALE inside fp16's exact integer range however the turn
    // accumulated. Every consumer takes yaw through cos/sin, so the wrap is free.
    yaw = modF(yaw + pi, 2.0 * pi) - pi;

    var ci: vec3f = floor(camLocal);
    var cf: vec3f = camLocal - ci;

    // ---- OUTPUT ----
    var d3hiZ: f32;   // d3's third hi digit rides the fraction texel's spare lane
    var d3tex: vec4f = d3_pack(origin.d3, &d3hiZ);
    if      (px.x == 0) { *fragColor = vec4f(origin.d0, STATE_MAGIC); }
    else if (px.x == 1) { *fragColor = vec4f(origin.d1, 0.0); }
    else if (px.x == 2) { *fragColor = vec4f(origin.d2, 0.0); }
    else if (px.x == 3) { *fragColor = d3tex; }
    else if (px.x == 4) { *fragColor = vec4f(origin.f,  d3hiZ); }
    else if (px.x == TX_CAM_INT)  { *fragColor = vec4f(ci, rebaseCount); }
    else if (px.x == TX_CAM_FRAC) { *fragColor = vec4f(cf, 0.0); }
    else if (px.x == TX_ORIENT)   { *fragColor = orientPack(yaw, pitch); }
    else if (px.x == TX_MOUSE)    { *fragColor = mousePack(prevMouse); }
    else if (px.x == TX_NAV)      { *fragColor = vec4f(f32(targetPlanet), speedFactor, targetsOn, prevT); }
    else if (px.x == TX_UP)       { *fragColor = vec4f(up, nRatio); }
    else if (px.x == TX_BASEFWD)  { *fragColor = vec4f(baseFwd, alignT); }
    else if (px.x == TX_SUNTRANS) { *fragColor = vec4f(sunTrans, adaptStops); }
    else if (px.x == TX_COMET0)   { *fragColor = vec4f(cIon, cAct); }
    else if (px.x == TX_COMET1)   { *fragColor = vec4f(cDust, cReach); }
    else if (px.x == TX_NEAR)     { *fragColor = vec4f(nBs / nDs, nVers); }
    else if (px.x == TX_ATMOA) {
        var atmL: vec3f = vec3f(-1.0);
        for (var i: i32 = 1; i < NUM_BODIES; i++) {
            if (bodyHasAtmosphere(i) && (bodyRad(i) / gDist[i]) / pixAng >= DOT_PX) {
                if      (atmL.x < 0.0) { atmL.x = f32(i); }
                else if (atmL.y < 0.0) { atmL.y = f32(i); }
                else if (atmL.z < 0.0) { atmL.z = f32(i); }
            }
        }
        *fragColor = vec4f(atmL, 0.0);
    }
    else if (px.x >= TX_CLUST0 && px.x < TX_CLUST0 + NUM_CLUST) {
        // System cluster cone (see TX_CLUST0 in Common): the primary's
        // direction with a bound covering every active member's own reject
        // cone -- conservative by construction, members re-test behind it.
        // Cull criterion identical to TX_BDIR's below.
        var c: i32 = px.x - TX_CLUST0 + 1;
        var dirP: vec3f = gRel[c] / gDist[c];
        var th: f32 = -1.0;
        var mf: i32 = moonFirst(c); var ml: i32 = moonLast(c);
        for (var k: i32 = 0; k <= ml - mf + 1; k++) {
            var i: i32 = select(mf + k - 1, c, (k == 0));
            var tint: vec3f = bodyDotTint(i, gAngR[i], bodyIrr(i, &gRel));
            if (max(max(tint.r, tint.g), tint.b) < BODY_CULL_LEVEL) { continue; }
            var sep: f32 = select(acos(clamp(dot(dirP, gRel[i] / gDist[i]), -1.0, 1.0)), 0.0, (k == 0));
            th = max(th, sep + bodyConeAng(i, gAngR[i], tint, i == nearIdx));
        }
        // The comet's cluster also carries its tail cone while active, so the
        // renderer's comet pass can hide behind this texel too -- a dormant
        // or culled nucleus must not cull a live tail.
        if (c == IDX_HALLEY && cReach < 1.5)
            { th = max(th, acos(clamp(cReach, -1.0, 1.0))); }
        *fragColor = vec4f(dirP, select(conePack(th), CONE_CULLED, (th < 0.0)));
    }
    else if (px.x >= TX_BDIR0 && px.x < TX_BDIR0 + NUM_BODIES) {
        var b: i32 = px.x - TX_BDIR0;
        // Peak level anywhere on the body, which bounds its glare too. Under the
        // cull level the reject bound goes to 2.0 and Buffer B never looks again.
        var tint: vec3f = bodyDotTint(b, gAngR[b], bodyIrr(b, &gRel));
        var reach: f32 = select(conePack(bodyConeAng(b, gAngR[b], tint,
                                                         b == nearIdx)), CONE_CULLED, (max(max(tint.r, tint.g), tint.b) < BODY_CULL_LEVEL));
        *fragColor = vec4f(gRel[b] / gDist[b], reach);
    }
    else if (px.x >= TX_TINT0 && px.x < TX_TINT0 + NUM_BODIES) {
        var b: i32 = px.x - TX_TINT0;
        var ill: f32 = 1.0;
        if (b != 0 && b != nearIdx && !bodyHasAtmosphere(b))
            { ill += illKA * exp(-max(dot(gRel[b] / gDist[b], illUpA), 0.0)
                               * (1.0 / MOON_ILLUSION_ALT)); }
        *fragColor = vec4f(bodyDotTint(b, gAngR[b], bodyIrr(b, &gRel)), ill);
    }
    else if (px.x >= TX_SURF0 && px.x < TX_SURF0 + NUM_BODIES) {
        var b: i32 = px.x - TX_SURF0;
        // Transiting moons over this body -- the shadow spots on Jupiter --
        // packed hi*45+lo (0 = none, hi = 0 when only one): the renderer
        // resolves at most two shadows directly instead of scanning the
        // moon roster per pixel.
        var castPk: f32 = 0.0;
        for (var m: i32 = FIRST_MOON; m < NUM_BODIES; m++) {
            if (moonPrimary(m) != b) { continue; }
            var s: vec3f = normalize(gRel[0] - gRel[m]);
            var d: vec3f = gRel[b] - gRel[m];
            var t: f32 = dot(d, s);
            if (t <= 0.0) { continue; }                 // primary is not sunward
            if (length(d - s * t) < bodyRad(b) + bodyRad(m)) {
                if      (castPk == 0.0) { castPk = f32(m); }
                else if (castPk < 45.0) { castPk = castPk * 45.0 + f32(m); }
            }
        }
        *fragColor = vec4f(bodySurfTint(b, bodyIrr(b, &gRel)), castPk);
    }
    else if (px.x >= TX_ATMO0 && px.x < TX_ATMO0 + NUM_BODIES) {
        var a: BodyDesc = bodyDesc(px.x - TX_ATMO0);
        *fragColor = vec4f(a.betaR * BETA_SCALE, a.hR);
    }
    else if (px.x >= TX_ATMO1 && px.x < TX_ATMO1 + NUM_BODIES) {
        var a: BodyDesc = bodyDesc(px.x - TX_ATMO1);
        *fragColor = vec4f(a.betaM * BETA_SCALE, a.hM);
    }
    else if (px.x >= TX_BODY0 && px.x < TX_BODY0 + NUM_BODIES) {
        var b: i32 = px.x - TX_BODY0;
        // pxSize is capped because gDist is floored at 1 m, which would
        // otherwise overflow fp16 if the camera ended up inside a body.
        *fragColor = vec4f(min((bodyRad(b) / gDist[b]) / pixAng, 4096.0),
                         bodyIrr(b, &gRel), gAngR[b], bodyPhsAt(b, gRel[0], gRel[b]));
    }
    else if (px.x == TX_HUD)      { *fragColor = vec4f(alignMode, f32(nearIdx), influence, illOff); }
    else if (px.x >= TX_POLE0 && px.x < TX_POLE0 + NUM_BODIES) {
        var b: i32 = px.x - TX_POLE0;
        *fragColor = vec4f(bodyPole(b), 1.0 / (1.0 - bodyOblate(b)));
    }
    else if (px.x == TX_TIME)     { *fragColor = pT; }
    else if (px.x == TX_TIME2)    { *fragColor = vec4f(wIdx, select(0.0, 1.0, cKey),
                                                   select(0.0, 1.0, pKey), prevM); }
    else if (px.x == TX_ADAPT)    { *fragColor = vec4f(adpOff, select(0.0, 1.0, adpInputActive),
                                                   phaseTurns(GRS_TPD, gSimWhole - MOON_EPOCH,
                                                              gSimFrac), beltFac); }
    else if (px.x == TX_LOCK)     { *fragColor = vec4f(lockState, prevR, hudOn, prevH); }
    else if (px.x == TX_DBG)      { *fragColor = vec4f(dbgOn, select(0.0, 1.0, dbgInputActive),
                                                   0.0, 0.0); }
    // Speed doubles as a visibility gate. The /vz divide happens here at fp32:
    // dividing a half-float direction by a small vz downstream amplifies rounding
    // into a visibly jittering marker. Speed is clamped off fp16's ceiling.
    else if (px.x == TX_VEL) {
        var vzFpv: f32 = dot(moveDir, forward);
        var fpvVisible: bool = length(moveDir) > 0.0 && vzFpv > 0.05;
        var fpvProj: vec2f = select(vec2f(0.0), vec2f(dot(moveDir, right), dot(moveDir, upC)) / vzFpv, fpvVisible);
        *fragColor = vec4f(fpvProj, 0.0, select(0.0, min(speed, 60000.0), fpvVisible));
    }
    else if (px.x >= TX_GLARE0 && px.x < TX_GLARE0 + NUM_GLARE) {
        // Four to a texel; the last is short unless NUM_BODIES divides by four.
        // Width is the source's own angular radius, so a resolved disc dims
        // over exactly its diameter as it slides behind a limb; sub-pixel
        // sources fall back to one pixel so they cannot pop between frames.
        // Each occluder tests in its own OBLATE frame, where it is a sphere:
        // the raw bounding sphere over-occludes near a squashed body's
        // horizon.
        var g: i32 = (px.x - TX_GLARE0) * 4;
        var gl: vec4f = vec4f(0.0);
        for (var c: i32 = 0; c < 4; c++) {
            var i: i32 = g + c;
            if (i >= NUM_BODIES) { break; }
            var w: f32 = max(gAngR[i], pixAng);
            var v: f32 = 1.0;
            for (var j: i32 = 0; j < NUM_BODIES; j++) {
                if (j == i || gDist[j] >= gDist[i]) { continue; }   // nearer occludes
                var aj: vec3f = bodyPole(j);
                var kj: f32 = 1.0 / (1.0 - bodyOblate(j));
                var pj: vec3f = oblScale(gRel[j], aj, kj);
                var pi: vec3f = oblScale(gRel[i], aj, kj);
                var dj: f32 = max(length(pj), 1.0);
                var aRj: f32 = asin(clamp(bodyRad(j) / dj, 0.0, 1.0));
                var sep: f32 = acos(clamp(dot(normalize(pi), pj / dj), -1.0, 1.0));
                v *= smoothstep(aRj - w, aRj + w, sep);
            }
            if      (c == 0) { gl.x = v; }
            else if (c == 1) { gl.y = v; }
            else if (c == 2) { gl.z = v; }
            else             { gl.w = v; }
        }
        *fragColor = gl;
    }
    else if (px.x == TX_INFO)   { *fragColor = vec4f(logPack(minAlt), logPack(length(velocity))); }
    else if (px.x == TX_INFO2)  { *fragColor = vec4f(logPack(tgtDist), fpvOn, prevF); }
    else if (px.x == TX_ATTRACT) { *fragColor = vec4f(attractOn, attractT, attractTour, attractPhase); }
    else {
        // Positions follow the ephemeris, so they drift every frame and not just
        // on rebase -- recompute rather than passing through.
        var slot: i32 = px.x - BODY_TEX0;
        var bIdx: i32 = slot / 3; var lvl: i32 = slot - bIdx * 3;
        var t0: vec4f; var t1: vec4f; var t2: vec4f;
        fo_encode(fp_relTo(origin, fp_fromWorld(bodyPos(bIdx))), &t0, &t1, &t2);
        *fragColor = select(select(t2, t1, (lvl == 1)), t0, (lvl == 0));
    }
}