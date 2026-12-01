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
const float AP_CRUISE = 0.0, AP_LIMB = 1.0, AP_DESCEND = 2.0,
            AP_SURFACE = 3.0, AP_CLIMB = 4.0,
            AP_OPEN = 5.0;   // spawn only; the tour never cycles back to it

// ---- Host input adapter (Shadertoy-only) ----
// Keyboard state rides a texture, one texel per JS keycode; the engine's
// input system replaces this. Note iMouse.xy only moves while a button is
// held, so every "hover" below is really the last click -- the click
// handling in INPUT carries that quirk.
bool keyDown(int code) { return fetchHP(iChannel1, ivec2(code, 0)).x > 0.5; }

// Signed sun->moon elongation seen from Earth; +pi is full moon. About the
// ecliptic north pole, which is world (0,1,0) under keplerToWorld's map.
float moonElong() {
    vec3 pe = bodyPos(3);
    vec3 s  = normalize(-pe);
    vec3 m  = normalize(bodyPos(IDX_LUNA) - pe);
    return atan(dot(cross(s, m), vec3(0.0, 1.0, 0.0)), dot(s, m));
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
float bodyIrrAt(int i, vec3 relSun, vec3 relI, vec3 relP) {
    vec3  toSun = relSun - relI;
    float dSun  = max(length(toSun), 1.0);
    float irr   = sunIrradianceRel(dSun);
    if (i >= FIRST_MOON) {
        vec3  toP = relP - relI;
        float dP  = max(length(toP), 1.0);
        float aP  = asin(clamp(bodyRad(moonPrimary(i)) / dP, 0.0, 1.0));
        float aS  = asin(clamp(bodyRad(0) / dSun, 0.0, 1.0));
        float sep = acos(clamp(dot(toP / dP, toSun / dSun), -1.0, 1.0));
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
float bodyConeAng(int i, float angR, vec3 tint, bool isNearest) {
    // The renderer fades the halo out as a body becomes a landscape (see
    // bodyGlare's smoothstep(0.35, 0.55, angR)); the reach reserved here must
    // fade with it, or a resolved body keeps a cone every pixel pays for a
    // halo that multiplies to zero.
    float fade = 1.0 - smoothstep(0.35, 0.55, angR);
    float tMax = max(max(tint.r, tint.g), tint.b) * max(fade, 1.0e-6);
    float halo = clamp(log(tMax * (0.2 / BODY_CULL_LEVEL)) * (1.0 / 15.0),
                       0.01, BODY_GLARE_REACH);
    // Moon-illusion headroom only for bodies the illusion can actually scale:
    // the tint writer excludes the nearest body, whose drawn disc is exactly
    // angR -- and which is the body most likely to be filling the screen.
    float disc = angR * ((bodyHasAtmosphere(i) || isNearest)
                         ? 1.0 : 1.0 + MOON_ILLUSION);
    return disc + halo;
}

// What leaves the body towards the camera: phase angle measured at the body,
// between the sun and us. Each phase law matches its body's surface law in
// the renderer's bodyShade.
float bodyPhsAt(int i, vec3 relSun, vec3 relI) {
    if (i == 0) return 1.0;
    vec3  toSun = relSun - relI;
    float dSun  = max(length(toSun), 1.0);
    float cosA  = dot(toSun / dSun, -relI / max(length(relI), 1.0));
    return bodyHasAtmosphere(i) ? lambertPhase(cosA)
                                : lsPhase(cosA) * oppositionSurge(cosA);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    ivec2 px = ivec2(fragCoord);
    if (px.x > TX_LAST || px.y > 0) { fragColor = vec4(0.0); return; }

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
            int b = px.x - TX_POLE0;
            fragColor = vec4(bodyPole(b), 1.0 / (1.0 - bodyOblate(b)));
            return;
        }
        if (px.x >= TX_ATMO0 && px.x < TX_ATMO0 + NUM_BODIES) {
            BodyDesc a = bodyDesc(px.x - TX_ATMO0);
            fragColor = vec4(a.betaR * BETA_SCALE, a.hR);
            return;
        }
        if (px.x >= TX_ATMO1 && px.x < TX_ATMO1 + NUM_BODIES) {
            BodyDesc a = bodyDesc(px.x - TX_ATMO1);
            fragColor = vec4(a.betaM * BETA_SCALE, a.hM);
            return;
        }
        vec4 f0 = fetchHP(iChannel0, 0);
        if (f0.w == STATE_MAGIC) {
            FixedPos org = FixedPos(f0.xyz,
                                    fetchHP(iChannel0, 1).xyz,
                                    fetchHP(iChannel0, 2).xyz,
                                    d3_unpack(fetchHP(iChannel0, 3),
                                              fetchHP(iChannel0, 4).w),
                                    fetchHP(iChannel0, 4).xyz);
            vec3 cam = fetchHP(iChannel0, TX_CAM_INT).xyz
                     + fetchHP(iChannel0, TX_CAM_FRAC).xyz;
            simClockSet(fetchHP(iChannel0, TX_TIME));
            float pxAng = 1.0 / iResolution.y;

            int b = (px.x >= TX_SURF0) ? px.x - TX_SURF0
                  : (px.x >= TX_TINT0) ? px.x - TX_TINT0
                  : (px.x >= TX_BDIR0) ? px.x - TX_BDIR0
                                       : px.x - TX_BODY0;
            vec3 relB = fp_relTo(org, fp_fromWorld(bodyPos(b))) - cam;
            vec3 relS = fp_relTo(org, fp_fromWorld(bodyPos(0))) - cam;
            vec3 relP = (b >= FIRST_MOON)
                      ? fp_relTo(org, fp_fromWorld(bodyPos(moonPrimary(b)))) - cam
                      : relS;
            float dB   = max(length(relB), 1.0);
            float angR = asin(clamp(bodyRad(b) / dB, 0.0, 1.0));
            float irr  = bodyIrrAt(b, relS, relB, relP);

            if (px.x < TX_BDIR0) {           // TX_BODY: px, irr, angR, phase
                fragColor = vec4(min((bodyRad(b) / dB) / pxAng, 4096.0), irr,
                                 angR, bodyPhsAt(b, relS, relB));
            } else if (px.x < TX_TINT0) {    // TX_BDIR: direction + reject
                vec3 tint = bodyDotTint(b, angR, irr);
                bool nearB = b == int(fetchHP(iChannel0, TX_HUD).y + 0.5);
                float reach = (max(max(tint.r, tint.g), tint.b) < BODY_CULL_LEVEL)
                            ? CONE_CULLED : conePack(bodyConeAng(b, angR, tint,
                                                                 nearB));
                fragColor = vec4(relB / dB, reach);
            } else if (px.x < TX_SURF0) {    // TX_TINT: tint + illusion factor
                vec4 hud = fetchHP(iChannel0, TX_HUD);
                int  nI  = int(hud.y + 0.5);
                float ill = 1.0;
                if (b != 0 && b != nI && !bodyHasAtmosphere(b)) {
                    vec3 relN = fp_relTo(org, fp_fromWorld(bodyPos(nI))) - cam;
                    ill += hud.z * (1.0 - hud.w) * MOON_ILLUSION
                         * exp(-max(dot(relB / dB, -normalize(relN)), 0.0)
                               * (1.0 / MOON_ILLUSION_ALT));
                }
                fragColor = vec4(bodyDotTint(b, angR, irr), ill);
            } else {                         // TX_SURF: surf tint + transits
                float castPk = 0.0;
                for (int m = moonFirst(b); m <= moonLast(b); m++) {
                    vec3  relM = fp_relTo(org, fp_fromWorld(bodyPos(m))) - cam;
                    vec3  s = normalize(relS - relM);
                    vec3  d = relB - relM;
                    float t = dot(d, s);
                    if (t <= 0.0) continue;
                    if (length(d - s * t) < bodyRad(b) + bodyRad(m)) {
                        if      (castPk == 0.0) castPk = float(m);
                        else if (castPk < 45.0) castPk = castPk * 45.0 + float(m);
                    }
                }
                fragColor = vec4(bodySurfTint(b, irr), castPk);
            }
            return;
        }
    }

    float aspect = iResolution.x / iResolution.y;

    vec4 p0 = fetchHP(iChannel0, 0);
    vec4 p1 = fetchHP(iChannel0, 1);
    vec4 p2 = fetchHP(iChannel0, 2);
    vec4 p3 = fetchHP(iChannel0, 3);
    vec4 p4 = fetchHP(iChannel0, 4);
    vec4 p5 = fetchHP(iChannel0, TX_CAM_INT);
    vec4 p6 = fetchHP(iChannel0, TX_CAM_FRAC);
    vec4 p7 = fetchHP(iChannel0, TX_ORIENT);
    vec4 p8 = fetchHP(iChannel0, TX_NAV);
    vec4 p9 = fetchHP(iChannel0, TX_UP);
    vec4 pL = fetchHP(iChannel0, TX_LOCK);
    vec4 pA = fetchHP(iChannel0, TX_ATTRACT);
    vec4 pM = fetchHP(iChannel0, TX_MOUSE);
    vec4 pB = fetchHP(iChannel0, TX_BASEFWD);
    vec4 pI2 = fetchHP(iChannel0, TX_INFO2);

    FixedPos origin = FixedPos(p0.xyz, p1.xyz, p2.xyz, d3_unpack(p3, p4.w), p4.xyz);
    vec3  camLocal    = p5.xyz + p6.xyz;
    float rebaseCount = p5.w;

    // STATE_MAGIC keys the check to the texel layout; see its definition.
    bool valid = (p0.w == STATE_MAGIC)
        && all(lessThan(origin.d0, vec3(B))) && all(greaterThanEqual(origin.d0, vec3(0.0)))
        && all(lessThan(origin.d1, vec3(B))) && all(greaterThanEqual(origin.d1, vec3(0.0)))
        && all(lessThan(origin.d2, vec3(B))) && all(greaterThanEqual(origin.d2, vec3(0.0)))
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
    vec4  pT  = fetchHP(iChannel0, TX_TIME);
    vec4  pT2 = fetchHP(iChannel0, TX_TIME2);
    if (iFrame == 0 || !valid) { pT = vec4(0.0); pT2 = vec4(0.0); }
    bool cKey = keyDown(188), pKey = keyDown(190);
    float wIdx = pT2.x;
    if (cKey && pT2.y < 0.5) {
        if (wIdx > 0.5) wIdx -= 1.0;
        else            pT = vec4(0.0);   // already at 1x: back to now
    }
    if (pKey && pT2.z < 0.5) wIdx = min(wIdx + 1.0, 6.0);
    float warp = TIME_WARPS[int(wIdx + 0.5)];
    // ~172-year ceiling on the offset (w carries base-2048 high days), frozen
    // at the cap, not wrapped -- enough for Halley's 2061 and 2134 returns.
    if (warp > 1.0 && (pT.w * 2048.0 + pT.x) < 62800.0) {
        pT.z += (warp - 1.0) * iTimeDelta * (1048576.0 / 86400.0);
        float cy;
        cy = floor(pT.z * (1.0 / 1024.0)); pT.z -= cy * 1024.0; pT.y += cy;
        cy = floor(pT.y * (1.0 / 1024.0)); pT.y -= cy * 1024.0; pT.x += cy;
        cy = floor(pT.x * (1.0 / 2048.0)); pT.x -= cy * 2048.0; pT.w += cy;
    }
    simClockSet(pT);

    float yaw, pitch, speedFactor; vec2 prevMouse; int targetPlanet;
    float lockState, prevR, hudOn, prevH, targetsOn, prevT, fpvOn, prevF;
    float attractOn, attractT, attractTour, attractPhase;
    float alignT = (iFrame == 0 || !valid) ? ALIGN_PITCH_TIME : pB.w;
    bool rebased = false;
    vec3 spawnUp = vec3(0.0);

    if (iFrame == 0 || !valid) {
        // Spawn at the NEXT full moon, where the opposition surge lives. Newton
        // on the true elongation via the synodic rate: the first step aims
        // forward around the circle, the rest are wrapped refinements; three
        // land within 0.05 deg of phase. The offset writes to TX_TIME like any
        // warp, so `,` at 1x still returns to now, and the date row shows it.
        float dFull = 0.0;
        for (int k = 0; k < 3; k++) {
            float e = pi - moonElong();
            dFull += ((k == 0) ? mod(e, 2.0 * pi)
                               : mod(e + pi, 2.0 * pi) - pi) * (1.0 / 0.212769);
            float w = floor(dFull), f = (dFull - w) * 1024.0;
            pT = vec4(w, floor(f), (f - floor(f)) * 1024.0, 0.0);
            simClockSet(pT);
        }

        // Earth backlit, the sun a bead on the rim. Placed ON the limb curve so
        // the hold below inherits it with nothing to correct -- anywhere off it
        // and the 0.4 s approach constant yanks the shot away.
        vec3  bp = bodyPos(3);
        float R  = bodyRad(3);
        vec3  s  = normalize(-bp);                        // body -> sun
        float sunAngR = asin(bodyRad(0) / length(bp));

        float u   = limbShotParam(sunAngR, SPAWN_SUN_BEAD);
        float rho = mix(AP_R_CRUISE, AP_R_LIMB, u);
        float th  = radians(mix(AP_TH_CRUISE, AP_TH_LIMB, u));
        vec3  t   = normalize(vec3(0.0, 1.0, 0.0) - s * s.y);   // polar plane through north
        spawnUp   = s * cos(th) + t * sin(th);                  // body -> camera
        origin    = fp_fromWorld(bp + spawnUp * (rho * R));
        camLocal  = vec3(0.0);

        // The tour's own framing, so this is the pose it would have arrived at.
        vec3  horizonAz = normalize(s * sin(th) - t * cos(th));
        float phi = -pi * 0.5 + max(asin(1.0 / rho) * AP_COMPOSE, AP_MIN_TILT);
        vec3  lookDir = horizonAz * cos(phi) + spawnUp * sin(phi);
        vec3  sbx, sbz; buildFrame(spawnUp, sbx, sbz);
        yaw   = atan(dot(lookDir, sbz), dot(lookDir, sbx));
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
        targetPlanet = int(p8.x); speedFactor = p8.y;
        lockState = pL.x; prevR = pL.y; hudOn = pL.z; prevH = pL.w;
        targetsOn = p8.z; prevT = p8.w;
        fpvOn = pI2.z; prevF = pI2.w;
        attractOn = pA.x; attractT = pA.y; attractTour = pA.z; attractPhase = pA.w;
    }

    // After a spawn or rebase the table still holds positions against the previous
    // origin, which decode to distance 0 and let collision shove the camera past
    // the Sun. Recompute directly while `rebased` is set.
    #define BODY_REL(i) (rebased ? fp_relTo(origin, fp_fromWorld(bodyPos(i))) : (fo_decode( \
        fetchHP(iChannel0, BODY_TEX0 + (i)*3    ), \
        fetchHP(iChannel0, BODY_TEX0 + (i)*3 + 1), \
        fetchHP(iChannel0, BODY_TEX0 + (i)*3 + 2)) - camLocal))

    // ---- INPUT: buttons, slider, look ----
    // manualOverride cancels the autopilot; userInput is broader and only retires
    // attract. A planet button retargets rather than overrides, but is still input.
    // Hit-tested where the press STARTED, so a look-drag across a widget cannot
    // hijack it. abs() because Shadertoy negates iMouse.w after the first frame.
    vec2 clickUV = abs(iMouse.zw) / iResolution.xy;
    bool hudClicked = (iMouse.z > 0.0) && railHit(clickUV, HUD_TOGGLE_C, aspect);
    bool tgtClicked = (iMouse.z > 0.0) && leftBtnHit(clickUV, 1, aspect);
    bool fpvClicked = (iMouse.z > 0.0) && leftBtnHit(clickUV, 2, aspect);
    bool illClicked = (iMouse.z > 0.0) && leftBtnHit(clickUV, 3, aspect);
    bool adpClicked = (iMouse.z > 0.0) && leftBtnHit(clickUV, 4, aspect);

    bool manualOverride = false;
    // Any press retires attract -- except the overlay toggles, which are what you
    // press in order to WATCH the tour.
    bool userInput = (iMouse.z > 0.0) && !hudClicked && !tgtClicked && !fpvClicked
                  && !illClicked && !adpClicked;
    bool lookInput = false;              // look-drag only; cancels the align settle
    bool alignClicked = false;
    if (iMouse.z > 0.0) {
        int btn = planetButtonAt(clickUV, aspect);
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
            vec2 delta = iMouse.xy - prevMouse;
            if (abs(iMouse.z - iMouse.x) < 1.0 && abs(iMouse.w - iMouse.y) < 1.0) delta = vec2(0.0);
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
    float minScore = 1e30;
    float minAlt = 0.0; vec3 nearRel = vec3(0.0); float nearRad = 1.0; int nearIdx = 0;
    for (int i = 0; i < NUM_BODIES; i++) {
        vec3 rel = BODY_REL(i);
        float alt = oblLen(rel, bodyPole(i), 1.0 / (1.0 - bodyOblate(i))) - bodyRad(i);
        float score = alt / bodyRad(i);
        if (score < minScore) {
            minScore = score;
            minAlt = alt; nearRel = rel; nearRad = bodyRad(i); nearIdx = i;
        }
    }
    minAlt = max(minAlt, 0.0);
    float influence = 1.0 - smoothstep(4.0 * nearRad, 8.0 * nearRad, minAlt);

    // ---- HUD VISIBILITY: H key or the top-right button ----
    // Rising edge: iMouse.z stays set for the whole press, so a level test would
    // toggle every frame. Not userInput -- see above.
    bool hudInputActive = keyDown(72) || hudClicked;
    if (hudInputActive && prevH < 0.5) hudOn = 1.0 - hudOn;
    prevH = hudInputActive ? 1.0 : 0.0;

    // ---- TARGET MARKERS: T key or the second left button ----
    // Same latch, same reason it is not userInput.
    bool tgtInputActive = keyDown(84) || tgtClicked;
    if (tgtInputActive && prevT < 0.5) targetsOn = 1.0 - targetsOn;
    prevT = tgtInputActive ? 1.0 : 0.0;

    // ---- FLIGHT PATH VECTOR: F key or the third left button ----
    bool fpvInputActive = keyDown(70) || fpvClicked;
    if (fpvInputActive && prevF < 0.5) fpvOn = 1.0 - fpvOn;
    prevF = fpvInputActive ? 1.0 : 0.0;

    // ---- MOON ILLUSION: M key or the fourth left button ----
    // State rides TX_HUD.w, the texel Buffer B already reads for the effect;
    // the latch rides TX_TIME2.w. Stored INVERTED (1 = off): a stale or zeroed
    // state buffer reads 0, so the effect is on by default even across a live
    // recompile, which keeps the old buffer and skips the spawn defaults.
    float illOff = (iFrame == 0 || !valid) ? 0.0 : fetchHP(iChannel0, TX_HUD).w;
    bool illInputActive = keyDown(77) || illClicked;
    if (illInputActive && pT2.w < 0.5) illOff = 1.0 - illOff;
    float prevM = illInputActive ? 1.0 : 0.0;

    // ---- NIGHT ADAPTATION TOGGLE: N key or the fifth left button ----
    // Same inverted-storage trick as the illusion: zero state means on.
    vec4  pAd    = fetchHP(iChannel0, TX_ADAPT);
    float adpOff = (iFrame == 0 || !valid) ? 0.0 : pAd.x;
    bool adpInputActive = keyDown(78) || adpClicked;
    if (adpInputActive && pAd.y < 0.5) adpOff = 1.0 - adpOff;

    // ---- ALIGN LOCK: R key or the first left button, context-sensitive, auto-release ----
    // ---- DEBUG STATE READOUT: V key ----
    // Prints the camera state and the near-silhouette angles on the HUD, so a
    // view can be quoted verbatim in a bug report and replayed offline.
    vec4  pDbg  = fetchHP(iChannel0, TX_DBG);
    float dbgOn = (iFrame == 0 || !valid) ? 0.0 : pDbg.x;
    bool dbgInputActive = keyDown(86);
    if (dbgInputActive && pDbg.y < 0.5) dbgOn = 1.0 - dbgOn;

    bool alignInputActive = keyDown(82) || alignClicked;
    if (alignInputActive) userInput = true;
    bool rPressed = alignInputActive && (prevR < 0.5);
    prevR = alignInputActive ? 1.0 : 0.0;

    if (rPressed) {
        if (lockState > 0.0)      lockState = 0.0;
        else if (influence > 0.0) lockState = 1.0;
        else                      lockState = 2.0;
        if (lockState > 0.0) alignT = 0.0;         // arm the pitch settle
    }
    if (lockState == 1.0 && influence <= 0.0) lockState = 0.0;
    if (lookInput) alignT = ALIGN_PITCH_TIME;      // manual look cancels the settle

    // ---- BASE FRAME ----
    // Two stacked transforms: this base carries the alignment, yaw/pitch ride on
    // top. Rotating the basis rigidly keeps the heading reference travelling with
    // it, so held yaw stays put while up moves.
    vec3 up, baseFwd, baseSide;
    baseFrame(p9, pB, up, baseFwd, baseSide);
    if (iFrame == 0 || !valid) {
        up = spawnUp;                        // local up at the opening waypoint
        vec3 t, u; buildFrame(up, t, u);
        baseFwd = t; baseSide = u;
    }

    vec3 desiredUp = up; float rate = 0.0;
    if (lockState == 1.0) { desiredUp = -normalize(nearRel); rate = 1.5 * max(influence, 0.25); }
    if (lockState == 2.0) { desiredUp = vec3(0.0, 1.0, 0.0); rate = 1.0; }

    vec3 axis = cross(up, desiredUp);
    float sn = length(axis);
    if (rate > 0.0 && sn > 1e-6) {
        axis /= sn;
        // Rate floor: the stored axes quantise at ~4.9e-4 rad, and a purely
        // proportional step falls under that near convergence, stranding the
        // horizon ~0.5 deg off level.
        float remain = atan(sn, dot(up, desiredUp));
        float ang = min(max(remain * min(iTimeDelta * rate, 1.0),
                            ALIGN_MIN_RATE * iTimeDelta), remain);
        up      = normalize(rotAxis(up, axis, ang));
        baseFwd = rotAxis(baseFwd, axis, ang);
        baseFwd = normalize(baseFwd - up * dot(baseFwd, up));
        baseSide = cross(baseFwd, up);
    }
    float alignMode = lockState;

    // ---- PITCH SETTLE ----
    // Nadir from orbit, level on the ground, blended across the last radius of
    // descent. Interpolating against the REMAINING time lands on target exactly as
    // the timer expires. Yaw is never driven here.
    if (alignT < ALIGN_PITCH_TIME) {
        float bodyPitch = asin(clamp(dot(normalize(nearRel), up), -1.0, 1.0));
        float nadir = smoothstep(0.02 * nearRad, 1.0 * nearRad, minAlt);
        float pitchTarget = bodyPitch * nadir;
        pitch = mix(pitch, pitchTarget,
                    clamp(iTimeDelta / max(ALIGN_PITCH_TIME - alignT, 1e-4), 0.0, 1.0));
        alignT = min(alignT + iTimeDelta, ALIGN_PITCH_TIME);
    }
    pitch = clamp(pitch, -pi/2.0 + 0.01, pi/2.0 - 0.01);   // sole bound on pitch

    vec3 forward = dirFromAngles(yaw, pitch, baseFwd, up, baseSide);
    vec3 right   = normalize(cross(forward, up));
    vec3 upC     = cross(right, forward);   // camera-space up, for the FPV projection

    // ---- MOVEMENT ----
    float speed = exp2(mix(log2(BASE_SPEED), log2(BOOST_SPEED), speedFactor));

    vec3 move = vec3(0.0);
    bool kbMove = false;
    if (keyDown(87)) { move += forward; manualOverride = true; kbMove = true; }
    if (keyDown(83)) { move -= forward; manualOverride = true; kbMove = true; }
    if (keyDown(68)) { move += right;   manualOverride = true; kbMove = true; }
    if (keyDown(65)) { move -= right;   manualOverride = true; kbMove = true; }
    if (keyDown(69)) { move += up;      manualOverride = true; kbMove = true; }
    if (keyDown(81)) { move -= up;      manualOverride = true; kbMove = true; }
    // 1-8 the planets, 9 Pluto (the ninth-planet reflex), 0 Ceres.
    for (int i = 48; i <= 57; i++)
        if (keyDown(i)) {
            targetPlanet = (i == 48) ? IDX_CERES : (i == 57) ? IDX_PLUTO : i - 48;
            userInput = true;
        }
    if (manualOverride) targetPlanet = 0;
    if (length(move) > 0.0) move = normalize(move);

    // ---- ATTRACT MODE ----
    if (manualOverride || userInput) attractOn = 0.0;
    if (attractOn > 0.5) {
        int tb = int(attractTour);
        if (!onTour(tb)) tb = 3;              // stale texel -> resume at Earth
        attractTour = float(tb);
        targetPlanet = tb;                    // HUD readout and button highlight only
        attractT += iTimeDelta;

        vec3  P = BODY_REL(tb);               // camera -> body
        float R = bodyRad(tb);
        float rLand = R + EYE_HEIGHT + 1.0;
        // Spherical on purpose: the path rides bodyRad, which circumscribes the
        // oblate ground, so it can never penetrate; the collision pass is oblate.
        float d   = max(length(P), R + EYE_HEIGHT);
        vec3  up0 = -P / d;                          // body -> camera: local up here
        vec3  s   = normalize(BODY_REL(0) - P);      // body -> sun

        // Orbital plane through the camera; fallback for the sun-body line.
        vec3 north = (abs(s.y) < 0.98) ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 tang = up0 - s * dot(up0, s);
        vec3 t = (length(tang) > 1e-3) ? normalize(tang)
                                       : normalize(north - s * dot(north, s));

        float thT, rT;                        // shot target, polar about the body
        if (attractPhase == AP_OPEN) {
            // The sun sets behind the limb, SPAWN_SUN_BEAD deep to occulted --
            // ground the limb sweep below covers in about one frame, hence its
            // own phase.
            float sunAngR = asin(clamp(bodyRad(0) / length(BODY_REL(0) - P), 0.0, 1.0));
            float u1 = limbShotParam(sunAngR, 1.0);           // sun fully behind
            float u  = mix(limbShotParam(sunAngR, SPAWN_SUN_BEAD), u1,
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
            float u = smoothstep(0.0, 1.0, attractT / AP_T_LIMB);
            thT = mix(AP_TH_CRUISE, AP_TH_LIMB, u);
            rT  = mix(AP_R_CRUISE, AP_R_LIMB, u) * R;
        } else if (attractPhase == AP_DESCEND) {
            // Midnight round to dawn as it drops, so the descent is toward light.
            float u = smoothstep(0.0, 1.0, attractT / AP_T_DESCEND);
            thT = mix(AP_TH_LIMB, AP_TH_LAND, u);
            rT  = mix(AP_R_LIMB * R, rLand, u);
        } else if (attractPhase == AP_SURFACE) {
            float u = smoothstep(0.0, 1.0, attractT / AP_T_SURFACE);
            thT = mix(AP_TH_LAND, AP_TH_SURFACE, u);
            rT  = rLand;
        } else {
            float u = smoothstep(0.0, 1.0, attractT / AP_T_CLIMB);
            thT = AP_TH_SURFACE;
            rT  = mix(rLand, AP_R_CLIMB * R, u);
        }

        float th = radians(thT);
        vec3  wp = P + (s * cos(th) + t * sin(th)) * rT;
        float dw = length(wp);

        float rate = (attractPhase == AP_CRUISE) ? ATTRACT_CRUISE_RATE : ATTRACT_MOVE_RATE;
        move  = (dw > 1.0) ? wp / dw : vec3(0.0);
        speed = (dw > 1.0) ? min(dw * rate, ATTRACT_CRUISE_MAX) : 0.0;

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
            attractTour  = float(tourNext(tb));   // cycles the PBTN_BODY route
        }

        // Framed from the camera's own polar position, so it stays continuous
        // whatever the waypoint does. horizonAz points sun-ward along the local
        // horizon, which is also the descent's direction of travel.
        float cth = clamp(dot(up0, s), -1.0, 1.0);
        float sth = sqrt(max(1.0 - cth * cth, 0.0));
        vec3  horizonAz = normalize(s * sth - t * cth);
        float angR = asin(clamp(R / d, 0.0, 1.0));
        float phi  = -pi * 0.5 + max(angR * AP_COMPOSE, AP_MIN_TILT);
        vec3  lookDir = normalize(horizonAz * cos(phi) + up0 * sin(phi));

        // In the base frame, so the aim survives whatever the align lock does.
        vec3  fL = vec3(dot(lookDir, baseFwd), dot(lookDir, up), dot(lookDir, baseSide));
        float k  = min(iTimeDelta * ATTRACT_TURN, 1.0);
        yaw  += (mod(atan(fL.z, fL.x) - yaw + pi, 2.0 * pi) - pi) * k;
        pitch = mix(pitch, asin(clamp(fL.y, -1.0, 1.0)), k);

        // Ground shots only. Attract owns pitch, so the settle stays closed.
        lockState = (attractPhase == AP_DESCEND || attractPhase == AP_SURFACE) ? 1.0 : 0.0;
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
        if (lockState == 1.0 || lockState == 2.0) lockState = 3.0;
        if (lockState == 3.0) alignT = ALIGN_PITCH_TIME;   // settle stays closed

        int b = targetPlanet;
        vec3 viewOffset = normalize(vec3(0.1, 0.05, -0.99));
        vec3 relTarget = BODY_REL(b) + viewOffset * (bodyRad(b) * 3.5);
        float dist = length(relTarget);

        if (dist > 500.0) {
            vec3 localUp = -normalize(nearRel);
            float ascend = 1.0 - smoothstep(0.02 * nearRad, 1.0 * nearRad, minAlt);
            vec3 travelDir = normalize(mix(relTarget / dist, localUp, ascend));

            vec3 lookDir = normalize(mix(normalize(BODY_REL(b)), travelDir, ascend));
            vec3 fL = vec3(dot(lookDir, baseFwd), dot(lookDir, up), dot(lookDir, baseSide));
            float targetPitch = asin(clamp(fL.y, -1.0, 1.0));
            float targetYaw   = atan(fL.z, fL.x);
            float yawDiff = mod(targetYaw - yaw + pi, pi * 2.0) - pi;
            float turnRate = min(iTimeDelta * 2.5, 1.0);
            yaw  += yawDiff * turnRate;
            pitch = mix(pitch, targetPitch, turnRate);

            float err = abs(mod(targetYaw - yaw + pi, pi * 2.0) - pi)
                      + abs(targetPitch - pitch);
            float alignFactor = smoothstep(0.5, 0.1, err);

            float departSpeed = max(minAlt, 50.0) * 1.5 + BASE_SPEED * 0.02;
            float arriveSpeed = dist * 0.9;
            speed = clamp(min(arriveSpeed, departSpeed) * alignFactor, 0.0, 5000000000000.0);
            move  = travelDir;
        } else {
            targetPlanet = 0;
        }
    }

    // Re-arm a suspended lock when the flight ends, context-sensitively as an
    // R press decides; the settle arms with it, so arrival levels the horizon.
    if (lockState == 3.0 && (targetPlanet == 0 || attractOn > 0.5)) {
        lockState = (influence > 0.0) ? 1.0 : 2.0;
        alignT = 0.0;
    }

    camLocal += move * speed * min(iTimeDelta, 0.05);
    vec3 velocity = move * speed;

    // ---- COLLISION ----
    // In the oblate frame, or the floor sits 5,700 km above Saturn's poles.
    // Radial pushout: scaling rel by minD/d in the scaled frame maps back to
    // the same scalar on rel, since oblScale is linear.
    for (int i = 0; i < NUM_BODIES; i++) {
        vec3 rel = BODY_REL(i);
        float d = oblLen(rel, bodyPole(i), 1.0 / (1.0 - bodyOblate(i)));
        float minD = bodyRad(i) + EYE_HEIGHT;
        if (d < minD) {
            if (d > 0.001) camLocal -= rel * (minD / d - 1.0);
            else           camLocal -= vec3(0.0, -1.0, 0.0) * minD;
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
        vec3 newRel = fp_relTo(origin, fp_fromWorld(bodyPos(nearIdx)));
        vec3 oldRel = fo_decode(fetchHP(iChannel0, BODY_TEX0 + nearIdx * 3),
                                fetchHP(iChannel0, BODY_TEX0 + nearIdx * 3 + 1),
                                fetchHP(iChannel0, BODY_TEX0 + nearIdx * 3 + 2));
        camLocal += newRel - oldRel;
    }

    // ---- REBASE ----
    if (any(greaterThan(abs(camLocal), vec3(REBASE_DIST)))) {
        vec3 shift = floor(camLocal);
        origin   = fp_add(origin, shift);
        camLocal -= shift;
        rebased = true; rebaseCount = mod(rebaseCount + 1.0, 1024.0);  // stays fp16-exact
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
    float pixAng = 1.0 / iResolution.y;
    vec3  gRel[NUM_BODIES];
    float gDist[NUM_BODIES];
    float gAngR[NUM_BODIES];
    for (int i = 0; i < NUM_BODIES; i++) {
        gRel[i]  = fp_relTo(origin, fp_fromWorld(bodyPos(i))) - camLocal;
        gDist[i] = max(length(gRel[i]), 1.0);
        gAngR[i] = asin(clamp(bodyRad(i) / gDist[i], 0.0, 1.0));
    }
    #define BODY_IRR(b) bodyIrrAt(b, gRel[0], gRel[b], \
                                   gRel[(b) >= FIRST_MOON ? moonPrimary(b) : 0])

    // Extinction along the sun's path to the camera, for the glare halo. Only an
    // atmosphere the camera is inside contributes; from space this is 1.
    vec3 sunTrans = vec3(1.0);
    vec3 sunDirA = gRel[0] / gDist[0];
    for (int i = 1; i < NUM_BODIES; i++) {
        BodyDesc bd = bodyDesc(i);
        if (!bd.hasAtmosphere || gDist[i] >= bd.rAtm) continue;
        float mu = dot(-gRel[i] / gDist[i], sunDirA);   // sun's zenith cosine
        sunTrans *= exp(-(bd.betaR * getOptDepth(gDist[i], mu, bd.rGround, bd.hR)
                        + bd.betaM * getOptDepth(gDist[i], mu, bd.rGround, bd.hM)));
    }

    float adaptStops = 0.0;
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
        vec3  upA    = -nearRel / max(length(nearRel), 1.0);
        float dElev  = smoothstep(-0.25, 0.0, dot(sunDirA, upA));
        float tSun   = dot(nearRel, sunDirA);
        float perp   = length(nearRel - sunDirA * tSun);
        // The sun itself can be nearest (heliocentric cruise); "inside the
        // sun's own shadow" is degenerate here and must read fully lit.
        float dShad  = (tSun > 0.0 && nearIdx != 0)
                     ? smoothstep(nearRad * 0.9, nearRad * 1.05, perp)
                     : 1.0;
        float sFac   = 1.0 - smoothstep(0.0, 0.25 * nearRad, minAlt);
        float D      = mix(dShad, dElev, sFac);
        float aTgt   = ADAPT_STOPS * (1.0 - D) * (1.0 - adpOff);
        float aPrev  = (iFrame == 0 || !valid) ? aTgt : fetchHP(iChannel0, TX_SUNTRANS).w;
        float tau    = (aTgt > aPrev) ? ADAPT_DARK_T : ADAPT_LIGHT_T;
        adaptStops   = mix(aTgt, aPrev, exp(-iTimeDelta / tau));
    }

    // ---- BELT WINDOW (see BELT_FIELD) ----
    // Where the camera sits against the main belt's torus, resolved here so the
    // renderer's per-pixel work stays a single texel read and one branch when
    // the field is compiled in. World Y is the ecliptic pole.
    float beltFac;
    {
        vec3  pHel = -gRel[0];                       // camera, sun-centred
        float rP   = length(pHel.xz) * (1.0 / AU_M);
        float hP   = abs(pHel.y) * (1.0 / AU_M);
        beltFac = (smoothstep(BELT_R0 - 0.3, BELT_R0, rP)
                 - smoothstep(BELT_R1, BELT_R1 + 0.3, rP))
                * (1.0 - smoothstep(0.5 * BELT_H, 2.0 * BELT_H, hP));
    }

    // ---- ILLUSION FRAME + NEAR SILHOUETTE (scalars; see TX_NEAR) ----
    float illKA  = influence * (1.0 - illOff) * MOON_ILLUSION;
    vec3  illUpA = -gRel[nearIdx] / gDist[nearIdx];
    vec3  nBs    = oblScale(gRel[nearIdx], bodyPole(nearIdx),
                            1.0 / (1.0 - bodyOblate(nearIdx)));
    float nDs    = max(length(nBs), 1.0);
    // Stored as a scaled versine; see CONE_VERS_SCALE for why neither a sine
    // nor a cosine survives this texel. The cosine comes off the geometry as
    // sqrt((d-R)(d+R))/d rather than sqrt(1 - sin^2), which cancels to nothing
    // from the surface, where d - R is meters against a 3400 km radius.
    float nRad   = bodyRad(nearIdx);
    float nCos   = (nDs > nRad) ? sqrt((nDs - nRad) * (nDs + nRad)) / nDs : 0.0;
    // Shrunk by CONE_DIR_ERR in the same step: cos(t - e) ~ cos t + e sin t.
    float nSin   = clamp(nRad / nDs, 0.0, 1.0);
    float nVers  = (1.0 - min(nCos + CONE_DIR_ERR * nSin, 1.0)) * CONE_VERS_SCALE;
    float nRatio = gDist[nearIdx] / nDs;

    // ---- COMET STATE (constants at the comet CONFIG block) ----
    // Tail frame and activity are per-frame scene state, so they resolve here
    // and ride TX_COMET0/1; the renderer only integrates the glows. The dust
    // lag needs the orbital motion, taken as a two-day finite difference of
    // the ephemeris -- Halley moves fastest at perihelion, ~2 deg of true
    // anomaly over that step, well under the tail's own width.
    vec3 cIon, cDust; float cAct, cReach;
    {
        vec3  hHel = gRel[IDX_HALLEY] - gRel[0];         // sun -> nucleus
        float rSun = max(length(hHel), 1.0);
        cIon = hHel / rSun;                              // anti-sunward
        cAct = pow(clamp(COMET_ACT_R * AU_M / rSun, 0.0, 1.0), 4.0);
        float ca, ce, ci, cN, cw, cM;
        planetElements(IDX_HALLEY, simDays(), ca, ce, ci, cN, cw, cM);
        vec3 h0 = keplerToWorld(ca, ce, radians(ci), radians(cN), radians(cw),
                                radians(mod(cM, 360.0)));
        planetElements(IDX_HALLEY, simDays() + 2.0, ca, ce, ci, cN, cw, cM);
        vec3 h1 = keplerToWorld(ca, ce, radians(ci), radians(cN), radians(cw),
                                radians(mod(cM, 360.0)));
        vec3 dv = h1 - h0;
        vec3 vHat = dv / max(length(dv), 1.0);
        cDust = normalize(cIon - vHat * 0.35);
        // Ray-reject cone about the nucleus direction, covering both tails
        // plus margin; 2.0 parks the comet culled while dormant, exactly as
        // TX_BDIR's unsatisfiable bound does for a culled body.
        float L = COMET_L_ION * 1.3 * sqrt(max(cAct, 1.0e-4));
        cReach = (cAct < 1.0e-4)
               ? 2.0
               : cos(min(atan(L, max(gDist[IDX_HALLEY] - L, 1.0)) + 0.1, pi));
    }

    float tgtDist = (targetPlanet > 0)
                  ? max(oblLen(gRel[targetPlanet], bodyPole(targetPlanet),
                               1.0 / (1.0 - bodyOblate(targetPlanet)))
                        - bodyRad(targetPlanet), 0.0) : 0.0;

    // Keeps yaw * YAW_SCALE inside fp16's exact integer range however the turn
    // accumulated. Every consumer takes yaw through cos/sin, so the wrap is free.
    yaw = mod(yaw + pi, 2.0 * pi) - pi;

    vec3 ci = floor(camLocal);
    vec3 cf = camLocal - ci;

    // ---- OUTPUT ----
    float d3hiZ;   // d3's third hi digit rides the fraction texel's spare lane
    vec4  d3tex = d3_pack(origin.d3, d3hiZ);
    if      (px.x == 0) fragColor = vec4(origin.d0, STATE_MAGIC);
    else if (px.x == 1) fragColor = vec4(origin.d1, 0.0);
    else if (px.x == 2) fragColor = vec4(origin.d2, 0.0);
    else if (px.x == 3) fragColor = d3tex;
    else if (px.x == 4) fragColor = vec4(origin.f,  d3hiZ);
    else if (px.x == TX_CAM_INT)  fragColor = vec4(ci, rebaseCount);
    else if (px.x == TX_CAM_FRAC) fragColor = vec4(cf, 0.0);
    else if (px.x == TX_ORIENT)   fragColor = orientPack(yaw, pitch);
    else if (px.x == TX_MOUSE)    fragColor = mousePack(prevMouse);
    else if (px.x == TX_NAV)      fragColor = vec4(float(targetPlanet), speedFactor, targetsOn, prevT);
    else if (px.x == TX_UP)       fragColor = vec4(up, nRatio);
    else if (px.x == TX_BASEFWD)  fragColor = vec4(baseFwd, alignT);
    else if (px.x == TX_SUNTRANS) fragColor = vec4(sunTrans, adaptStops);
    else if (px.x == TX_COMET0)   fragColor = vec4(cIon, cAct);
    else if (px.x == TX_COMET1)   fragColor = vec4(cDust, cReach);
    else if (px.x == TX_NEAR)     fragColor = vec4(nBs / nDs, nVers);
    else if (px.x == TX_ATMOA) {
        vec3 atmL = vec3(-1.0);
        for (int i = 1; i < NUM_BODIES; i++) {
            if (bodyHasAtmosphere(i) && (bodyRad(i) / gDist[i]) / pixAng >= DOT_PX) {
                if      (atmL.x < 0.0) atmL.x = float(i);
                else if (atmL.y < 0.0) atmL.y = float(i);
                else if (atmL.z < 0.0) atmL.z = float(i);
            }
        }
        fragColor = vec4(atmL, 0.0);
    }
    else if (px.x >= TX_CLUST0 && px.x < TX_CLUST0 + NUM_CLUST) {
        // System cluster cone (see TX_CLUST0 in Common): the primary's
        // direction with a bound covering every active member's own reject
        // cone -- conservative by construction, members re-test behind it.
        // Cull criterion identical to TX_BDIR's below.
        int c = px.x - TX_CLUST0 + 1;
        vec3  dirP = gRel[c] / gDist[c];
        float th = -1.0;
        int mf = moonFirst(c), ml = moonLast(c);
        for (int k = 0; k <= ml - mf + 1; k++) {
            int i = (k == 0) ? c : mf + k - 1;
            vec3 tint = bodyDotTint(i, gAngR[i], BODY_IRR(i));
            if (max(max(tint.r, tint.g), tint.b) < BODY_CULL_LEVEL) continue;
            float sep = (k == 0) ? 0.0
                      : acos(clamp(dot(dirP, gRel[i] / gDist[i]), -1.0, 1.0));
            th = max(th, sep + bodyConeAng(i, gAngR[i], tint, i == nearIdx));
        }
        // The comet's cluster also carries its tail cone while active, so the
        // renderer's comet pass can hide behind this texel too -- a dormant
        // or culled nucleus must not cull a live tail.
        if (c == IDX_HALLEY && cReach < 1.5)
            th = max(th, acos(clamp(cReach, -1.0, 1.0)));
        fragColor = vec4(dirP, (th < 0.0) ? CONE_CULLED : conePack(th));
    }
    else if (px.x >= TX_BDIR0 && px.x < TX_BDIR0 + NUM_BODIES) {
        int b = px.x - TX_BDIR0;
        // Peak level anywhere on the body, which bounds its glare too. Under the
        // cull level the reject bound goes to 2.0 and Buffer B never looks again.
        vec3 tint = bodyDotTint(b, gAngR[b], BODY_IRR(b));
        float reach = (max(max(tint.r, tint.g), tint.b) < BODY_CULL_LEVEL)
                    ? CONE_CULLED : conePack(bodyConeAng(b, gAngR[b], tint,
                                                         b == nearIdx));
        fragColor = vec4(gRel[b] / gDist[b], reach);
    }
    else if (px.x >= TX_TINT0 && px.x < TX_TINT0 + NUM_BODIES) {
        int b = px.x - TX_TINT0;
        float ill = 1.0;
        if (b != 0 && b != nearIdx && !bodyHasAtmosphere(b))
            ill += illKA * exp(-max(dot(gRel[b] / gDist[b], illUpA), 0.0)
                               * (1.0 / MOON_ILLUSION_ALT));
        fragColor = vec4(bodyDotTint(b, gAngR[b], BODY_IRR(b)), ill);
    }
    else if (px.x >= TX_SURF0 && px.x < TX_SURF0 + NUM_BODIES) {
        int b = px.x - TX_SURF0;
        // Transiting moons over this body -- the shadow spots on Jupiter --
        // packed hi*45+lo (0 = none, hi = 0 when only one): the renderer
        // resolves at most two shadows directly instead of scanning the
        // moon roster per pixel.
        float castPk = 0.0;
        for (int m = FIRST_MOON; m < NUM_BODIES; m++) {
            if (moonPrimary(m) != b) continue;
            vec3  s = normalize(gRel[0] - gRel[m]);
            vec3  d = gRel[b] - gRel[m];
            float t = dot(d, s);
            if (t <= 0.0) continue;                 // primary is not sunward
            if (length(d - s * t) < bodyRad(b) + bodyRad(m)) {
                if      (castPk == 0.0) castPk = float(m);
                else if (castPk < 45.0) castPk = castPk * 45.0 + float(m);
            }
        }
        fragColor = vec4(bodySurfTint(b, BODY_IRR(b)), castPk);
    }
    else if (px.x >= TX_ATMO0 && px.x < TX_ATMO0 + NUM_BODIES) {
        BodyDesc a = bodyDesc(px.x - TX_ATMO0);
        fragColor = vec4(a.betaR * BETA_SCALE, a.hR);
    }
    else if (px.x >= TX_ATMO1 && px.x < TX_ATMO1 + NUM_BODIES) {
        BodyDesc a = bodyDesc(px.x - TX_ATMO1);
        fragColor = vec4(a.betaM * BETA_SCALE, a.hM);
    }
    else if (px.x >= TX_BODY0 && px.x < TX_BODY0 + NUM_BODIES) {
        int b = px.x - TX_BODY0;
        // pxSize is capped because gDist is floored at 1 m, which would
        // otherwise overflow fp16 if the camera ended up inside a body.
        fragColor = vec4(min((bodyRad(b) / gDist[b]) / pixAng, 4096.0),
                         BODY_IRR(b), gAngR[b], bodyPhsAt(b, gRel[0], gRel[b]));
    }
    else if (px.x == TX_HUD)      fragColor = vec4(alignMode, float(nearIdx), influence, illOff);
    else if (px.x >= TX_POLE0 && px.x < TX_POLE0 + NUM_BODIES) {
        int b = px.x - TX_POLE0;
        fragColor = vec4(bodyPole(b), 1.0 / (1.0 - bodyOblate(b)));
    }
    else if (px.x == TX_TIME)     fragColor = pT;
    else if (px.x == TX_TIME2)    fragColor = vec4(wIdx, cKey ? 1.0 : 0.0,
                                                   pKey ? 1.0 : 0.0, prevM);
    else if (px.x == TX_ADAPT)    fragColor = vec4(adpOff, adpInputActive ? 1.0 : 0.0,
                                                   phaseTurns(GRS_TPD, gSimWhole - MOON_EPOCH,
                                                              gSimFrac), beltFac);
    else if (px.x == TX_LOCK)     fragColor = vec4(lockState, prevR, hudOn, prevH);
    else if (px.x == TX_DBG)      fragColor = vec4(dbgOn, dbgInputActive ? 1.0 : 0.0,
                                                   0.0, 0.0);
    // Speed doubles as a visibility gate. The /vz divide happens here at fp32:
    // dividing a half-float direction by a small vz downstream amplifies rounding
    // into a visibly jittering marker. Speed is clamped off fp16's ceiling.
    else if (px.x == TX_VEL) {
        float vzFpv = dot(move, forward);
        bool fpvVisible = length(move) > 0.0 && vzFpv > 0.05;
        vec2 fpvProj = fpvVisible ? vec2(dot(move, right), dot(move, upC)) / vzFpv : vec2(0.0);
        fragColor = vec4(fpvProj, 0.0, fpvVisible ? min(speed, 60000.0) : 0.0);
    }
    else if (px.x >= TX_GLARE0 && px.x < TX_GLARE0 + NUM_GLARE) {
        // Four to a texel; the last is short unless NUM_BODIES divides by four.
        // Width is the source's own angular radius, so a resolved disc dims
        // over exactly its diameter as it slides behind a limb; sub-pixel
        // sources fall back to one pixel so they cannot pop between frames.
        // Each occluder tests in its own OBLATE frame, where it is a sphere:
        // the raw bounding sphere over-occludes near a squashed body's
        // horizon.
        int g = (px.x - TX_GLARE0) * 4;
        vec4 gl = vec4(0.0);
        for (int c = 0; c < 4; c++) {
            int i = g + c;
            if (i >= NUM_BODIES) break;
            float w = max(gAngR[i], pixAng);
            float v = 1.0;
            for (int j = 0; j < NUM_BODIES; j++) {
                if (j == i || gDist[j] >= gDist[i]) continue;   // nearer occludes
                vec3  aj  = bodyPole(j);
                float kj  = 1.0 / (1.0 - bodyOblate(j));
                vec3  pj  = oblScale(gRel[j], aj, kj);
                vec3  pi  = oblScale(gRel[i], aj, kj);
                float dj  = max(length(pj), 1.0);
                float aRj = asin(clamp(bodyRad(j) / dj, 0.0, 1.0));
                float sep = acos(clamp(dot(normalize(pi), pj / dj), -1.0, 1.0));
                v *= smoothstep(aRj - w, aRj + w, sep);
            }
            if      (c == 0) gl.x = v;
            else if (c == 1) gl.y = v;
            else if (c == 2) gl.z = v;
            else             gl.w = v;
        }
        fragColor = gl;
    }
    else if (px.x == TX_INFO)   fragColor = vec4(logPack(minAlt), logPack(length(velocity)));
    else if (px.x == TX_INFO2)  fragColor = vec4(logPack(tgtDist), fpvOn, prevF);
    else if (px.x == TX_ATTRACT) fragColor = vec4(attractOn, attractT, attractTour, attractPhase);
    else {
        // Positions follow the ephemeris, so they drift every frame and not just
        // on rebase -- recompute rather than passing through.
        int slot = px.x - BODY_TEX0;
        int bIdx = slot / 3, lvl = slot - bIdx * 3;
        vec4 t0, t1, t2;
        fo_encode(fp_relTo(origin, fp_fromWorld(bodyPos(bIdx))), t0, t1, t2);
        fragColor = (lvl == 0) ? t0 : (lvl == 1) ? t1 : t2;
    }
}