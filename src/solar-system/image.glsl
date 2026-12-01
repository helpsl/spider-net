// IMAGE — HUD composite.
// iChannel0 = Buffer D, iChannel1 = Buffer A, iChannel2 = font atlas
// Buffer D hands over display-encoded [0,1] -- its write carries the display
// transform -- so this pass reads what the screen shows and only adds the HUD.

// ================= TEXT =================
// Shadertoy's "Font 1" on iChannel2, filtered linear: 1024x1024, 16x16 glyphs in
// ASCII order, row 0 at the top, coverage in .w. glyphCov is the only place that
// convention is encoded.

// Pen state. txtP is this pixel in cell units with +y DOWN, hence the g.y flip.
vec2  txtP;
vec2  txtCur;
float txtAcc;

float glyphCov(int c, vec2 g) {
    if (c < 33 || c > 126) return 0.0;              // space and out-of-range draw nothing
    int row = c / 16;
    vec2 cell = vec2(float(c - row * 16), float(15 - row));
    vec2 t = (cell + vec2(g.x, 1.0 - g.y)) / 16.0;
    float d = textureLod(iChannel2, t, 0.0).w;
    return smoothstep(TXT_EDGE - TXT_AA, TXT_EDGE + TXT_AA, d);
}

// The bounds test lets at most one cell per pixel reach the fetch, so a whole
// line costs one sample.
void ch(int c) {
    vec2 g = txtP - txtCur;
    txtCur.x += 1.0;
    if (g.x < 0.0 || g.x >= 1.0 || g.y < 0.0 || g.y >= 1.0) return;
    txtAcc += glyphCov(c, g);
}

void chName(int b) {
    for (int i = 0; i < BODY_NAME_STRIDE; i++) {
        int c = bodyNameChar(b, i);
        if (c == 0) break;
        ch(c);
    }
}

// Leading zeros suppressed. Fixed loop bound for drivers that handle dynamic
// iteration counts poorly. Eight digits: the year/s warp rate is 31557600.
void chUint(float v) {
    bool started = false;
    for (int k = 7; k >= 0; k--) {
        float d = floor(mod(v / pow(10.0, float(k)), 10.0));
        if (started || d > 0.0 || k == 0) { ch(48 + int(d)); started = true; }
    }
}

void ch2(int v) { ch(48 + v / 10); ch(48 + v - (v / 10) * 10); }   // zero-padded

// Explicit sign, so a pasted readout parses without knowing field widths.
void chSInt(float v) { ch(v < 0.0 ? 45 : 43); chUint(abs(v)); }
void chFixed(float v, int dec) {
    // Round at the printed precision so 9.99 at one decimal reads 10.0, not 9.9
    float s = pow(10.0, float(dec));
    v = floor(max(v, 0.0) * s + 0.5) / s;
    chUint(floor(v));
    if (dec <= 0) return;
    ch(46);                                          // '.'
    float f = v - floor(v);
    for (int k = 0; k < 3; k++) {
        if (k >= dec) break;
        f *= 10.0;
        float d = floor(f);
        ch(48 + int(d));
        f -= d;
    }
}

// `sig` significant figures. The source carries a constant RELATIVE error (see
// logPack), so a fixed decimal count invents digits at the top of a unit's range.
// 0.30103 is 1/log2(10); the epsilon stops exact powers of ten flooring low.
void chSig(float v, int sig) {
    if (v <= 0.0) { chUint(0.0); return; }
    float e = floor(log2(v) * 0.30103 + 1e-5);
    float q = pow(10.0, e - float(sig) + 1.0);   // place value of the last kept digit
    v = floor(v / q + 0.5) * q;
    chFixed(v, clamp(sig - 1 - int(e), 0, 3));
}

// The thresholds also hold every integer part inside chUint's 7 digits. Metres
// round rather than truncate, so a decode a hair under 412 does not read "411".
void chDist(float m) {
    if (m < 1000.0)     { chUint(floor(m + 0.5)); ch(32); ch(77); }                      // M
    else if (m < 1.0e9) { chSig(m / 1000.0, 4);  ch(32); ch(75); ch(77); }               // KM
    else                { chSig(m / AU_M, 4);    ch(32); ch(65); ch(85); }               // AU
}

void chSpeed(float v) {
    if (v < 1000.0)     { chUint(floor(v + 0.5)); ch(32); ch(77); ch(47); ch(83); }              // M/S
    else if (v < 1.0e9) { chSig(v / 1000.0, 4);  ch(32); ch(75); ch(77); ch(47); ch(83); }       // KM/S
    else                { chSig(v / AU_M, 4);    ch(32); ch(65); ch(85); ch(47); ch(83); }       // AU/S
}

// ================= HUD =================
// Overlay, drawn after tonemapping in display space.

// Coverage of a line of half-width w at signed distance d, in frame-height units.
// Widened to half a pixel and antialiased over one: every stroke here is ~2.6 px
// at 1080p but 0.9 px in Shadertoy's default window, where a hard threshold drops
// the line entirely between pixel centres and it flickers out as the camera turns.
float lineCov(float d, float w) {
    float hp = 0.5 / iResolution.y;
    w = max(w, hp);
    return 1.0 - smoothstep(w - hp, w + hp, abs(d));
}
// Ahead of the visibility gate and never hidden itself -- with everything else
// gone it is the only way back. The lens is two vertically offset discs.
vec3 drawHudToggle(vec3 color, vec2 uv, float aspect, bool on) {
    vec2 d = (uv - railCenter(HUD_TOGGLE_C, aspect)) * vec2(aspect, 1.0);
    float r = length(d);
    if (r > HUD_TOGGLE_R + 0.004) return color;

    float aa = 1.5 / iResolution.y;
    vec3 col = on ? vec3(0.3, 1.0, 0.5) : vec3(0.45);
    float s = 0.016;

    color = mix(color, vec3(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));

    float lens = max(length(d - vec2(0.0, -0.55 * s)) - s,
                     length(d - vec2(0.0,  0.55 * s)) - s);
    color = mix(color, col, smoothstep(aa, 0.0, abs(lens) - 0.0012));
    color = mix(color, col, smoothstep(aa, 0.0, r - 0.0042));            // pupil

    if (!on)                                                             // struck through
        color = mix(color, col, smoothstep(aa, 0.0,
                    max(abs(dot(d, vec2(0.7071, 0.7071))) - 0.0016,
                        r - HUD_TOGGLE_R * 0.82)));
    return color;
}

// Beside the align lock, bottom left. Drawn after the visibility gate, unlike
// the HUD button: markers are HUD, so hiding the HUD takes this with them.
vec3 drawTgtToggle(vec3 color, vec2 uv, float aspect, bool on) {
    vec2 d = (uv - leftBtnCenter(1, aspect)) * vec2(aspect, 1.0);
    float r = length(d);
    if (r > HUD_TOGGLE_R + 0.004) return color;

    float aa = 1.5 / iResolution.y;
    vec3 col = on ? vec3(0.55, 0.80, 1.00) : vec3(0.45);
    color = mix(color, vec3(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    color = mix(color, col, lineCov(r - 0.0100, 0.0013));
    color = mix(color, col, lineCov(r, 0.0016));
    color = mix(color, col, lineCov(d.x, 0.0013) * step(0.013, abs(d.y)) * step(abs(d.y), 0.0185));
    color = mix(color, col, lineCov(d.y, 0.0013) * step(0.013, abs(d.x)) * step(abs(d.x), 0.0185));
    return color;
}

// Third in the left row. The icon is the marker it controls.
vec3 drawFpvToggle(vec3 color, vec2 uv, float aspect, bool on) {
    vec2 d = (uv - leftBtnCenter(2, aspect)) * vec2(aspect, 1.0);
    float r = length(d);
    if (r > HUD_TOGGLE_R + 0.004) return color;

    float aa = 1.5 / iResolution.y;
    vec3 col = on ? vec3(0.30, 1.00, 0.50) : vec3(0.45);
    color = mix(color, vec3(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    color = mix(color, col, lineCov(r - 0.0075, 0.0013));                    // ring
    color = mix(color, col, lineCov(d.y, 0.0013)
                            * step(0.0075, abs(d.x)) * step(abs(d.x), 0.0155));
    color = mix(color, col, lineCov(d.x, 0.0013)
                            * step(0.0075, d.y) * step(d.y, 0.0135));
    return color;
}

// Fourth in the left row: the moon illusion, a crescent for the drawn-size moon.
vec3 drawIllToggle(vec3 color, vec2 uv, float aspect, bool on) {
    vec2 d = (uv - leftBtnCenter(3, aspect)) * vec2(aspect, 1.0);
    float r = length(d);
    if (r > HUD_TOGGLE_R + 0.004) return color;

    float aa = 1.5 / iResolution.y;
    vec3 col = on ? vec3(0.90, 0.88, 0.70) : vec3(0.45);
    color = mix(color, vec3(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    float cres = max(r - 0.0110, 0.0110 - length(d - vec2(0.0048, 0.0022)));
    color = mix(color, col, smoothstep(aa, 0.0, cres));
    return color;
}

// Fifth in the left row: night adaptation, a brightness glyph -- core and rays.
vec3 drawAdaptToggle(vec3 color, vec2 uv, float aspect, bool on) {
    vec2 d = (uv - leftBtnCenter(4, aspect)) * vec2(aspect, 1.0);
    float r = length(d);
    if (r > HUD_TOGGLE_R + 0.004) return color;

    float aa = 1.5 / iResolution.y;
    vec3 col = on ? vec3(0.75, 0.78, 1.00) : vec3(0.45);
    color = mix(color, vec3(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    color = mix(color, col, smoothstep(aa, 0.0, r - 0.0045));
    float rays = lineCov(d.x, 0.0012) * step(0.008, abs(d.y)) * step(abs(d.y), 0.014)
               + lineCov(d.y, 0.0012) * step(0.008, abs(d.x)) * step(abs(d.x), 0.014)
               + lineCov(abs(d.x) - abs(d.y), 0.0016) * step(0.008, r) * step(r, 0.014);
    color = mix(color, col, clamp(rays, 0.0, 1.0));
    return color;
}

vec3 drawHUD(vec3 color, vec2 uv, float aspect) {
    vec2 cursor = iMouse.xy / iResolution.xy;
    bool hudOn = fetchHP(iChannel1, TX_LOCK).z > 0.5;
    color = drawHudToggle(color, uv, aspect, hudOn);
    if (!hudOn) return color;

    bool targetsOn = fetchHP(iChannel1, TX_NAV).z > 0.5;
    bool fpvOn     = fetchHP(iChannel1, TX_INFO2).z > 0.5;
    color = drawTgtToggle(color, uv, aspect, targetsOn);
    color = drawFpvToggle(color, uv, aspect, fpvOn);
    color = drawIllToggle(color, uv, aspect, fetchHP(iChannel1, TX_HUD).w < 0.5);
    color = drawAdaptToggle(color, uv, aspect, fetchHP(iChannel1, TX_ADAPT).x < 0.5);

    // ============ FLIGHT DISPLAY (base-frame relative) ============
    if (fpvOn) {
        vec4 p7o = fetchHP(iChannel1, TX_ORIENT);
        float camYaw = orientYaw(p7o), camPitch = orientPitch(p7o);
        vec3 upW, baseFwd, baseSide;
        baseFrame(fetchHP(iChannel1, TX_UP), fetchHP(iChannel1, TX_BASEFWD),
                  upW, baseFwd, baseSide);
        vec3 fwd = dirFromAngles(camYaw, camPitch, baseFwd, upW, baseSide);
        vec3 rgt = normalize(cross(fwd, upW));
        vec3 upC = cross(rgt, fwd);

        vec3 hudCol = vec3(0.3, 1.0, 0.5);
        vec2 dCam = (uv - 0.5) * vec2(aspect, 1.0);

        // dirFromAngles(camYaw, p, ...) == cos(p)*fH + sin(p)*upW for any pitch
        // p, so hoisting fH keeps cos/sin(camYaw) out of the loop.
        vec3 fH = cos(camYaw) * baseFwd + sin(camYaw) * baseSide;

        // Pitch ladder: rungs every 15 deg at camera yaw
        for (int i = -5; i <= 5; i++) {
            float rung = float(i) * (pi / 12.0);
            if (abs(rung) > pi * 0.49) continue;
            vec3 dir = cos(rung) * fH + sin(rung) * upW;
            float vz = dot(dir, fwd);
            if (vz < 0.2) continue;
            vec2 proj = vec2(dot(dir, rgt), dot(dir, upC)) / vz;

            float halfW = (i == 0) ? 0.14 : 0.05;
            float gap   = (i == 0) ? 0.035 : 0.020;
            vec2 dd = dCam - proj;
            if (abs(dd.x) < halfW && abs(dd.x) > gap) {
                float dash = (i < 0) ? step(0.5, fract(dd.x * 60.0)) : 1.0;
                color = mix(color, hudCol, 0.8 * dash * lineCov(dd.y, 0.0012));
            }
            if (i != 0 && ((i > 0 && dd.y > -0.008 && dd.y < 0.0)
                        || (i < 0 && dd.y < 0.008 && dd.y > 0.0)))
                color = mix(color, hudCol, 0.8 * lineCov(abs(dd.x) - halfW, 0.0012));
        }

        // Heading ticks every 15 deg on the frame horizon
        for (int i = 0; i < 24; i++) {
            float tickYaw = float(i) * (pi / 12.0);
            vec3 dir = cos(tickYaw) * baseFwd + sin(tickYaw) * baseSide;
            float vz = dot(dir, fwd);
            if (vz < 0.2) continue;
            vec2 proj = vec2(dot(dir, rgt), dot(dir, upC)) / vz;
            vec2 dd = dCam - proj;
            float len = (i % 6 == 0) ? 0.014 : 0.007;
            if (dd.y > 0.0 && dd.y < len)
                color = mix(color, hudCol, 0.6 * lineCov(dd.x, 0.0012));
        }

        // Flight path vector. Buffer A stores the screen-space offset already
        // divided by vz at fp32, so there is nothing to reproject here.
        vec4 vel = fetchHP(iChannel1, TX_VEL);
        if (vel.w > 1.0) {
            vec2 dd = dCam - vel.xy;
            color = mix(color, hudCol, lineCov(length(dd) - 0.010, 0.0015));
            color = mix(color, hudCol, lineCov(dd.y, 0.0012)
                        * step(0.010, abs(dd.x)) * step(abs(dd.x), 0.022));
            color = mix(color, hudCol, lineCov(dd.x, 0.0012)
                        * step(0.010, dd.y) * step(dd.y, 0.018));
        }
    }

    // ================= SPEED SLIDER (right edge) =================
    vec4 nav = fetchHP(iChannel1, TX_NAV);
    float speedFactor = nav.y;
    int targetPlanet  = int(nav.x);
    vec4 hudTx = fetchHP(iChannel1, TX_HUD);   // alignMode, nearestBody, influence

    if (uv.x > SPD_X - 0.020 && uv.x < SPD_X + 0.020
        && uv.y > SPD_Y0 - SPD_PAD && uv.y < SPD_Y1 + SPD_PAD) {
        float a = hudHoverAlpha(cursor, vec2(SPD_X, 0.5), speedPanelHalf(), aspect);
        color = mix(color, vec3(0.01, 0.01, 0.015), 0.85 * a);
        float lvl = mix(SPD_Y0, SPD_Y1, speedFactor);
        if (uv.x > SPD_X - SPD_W && uv.x < SPD_X + SPD_W
            && uv.y > SPD_Y0 && uv.y < SPD_Y1) {
            vec3 bar = uv.y < lvl
                     ? mix(vec3(0.0, 0.7, 1.0), vec3(1.0, 0.2, 0.1), speedFactor)
                     : vec3(0.5);
            color = mix(color, bar, a);
        }
        if (uv.x > SPD_X - SPD_W * 2.5 && uv.x < SPD_X + SPD_W * 2.5
            && abs(uv.y - lvl) < 0.005)
            color = mix(color, vec3(1.0), a);
    }

    // ================= PLANET LIST (left edge, Mercury at the top) =================
    {
        float aa = 1.5 / iResolution.y;
        float a  = hudHoverAlpha(cursor, vec2(LBTN_X, 0.5), planetPanelHalf(aspect), aspect);
        for (int i = 0; i < PBTN_N; i++) {
            int   bi = PBTN_BODY[i];
            vec2  d = (uv - planetBtnCenter(i)) * vec2(aspect, 1.0);
            float r = length(d);
            if (r > PBTN_R + 0.004) continue;
            color = mix(color, vec3(0.01, 0.01, 0.015),
                        0.85 * a * smoothstep(PBTN_R + 0.004, PBTN_R, r));
            // Disc size tracks the slot's orbit order, so the column reads as
            // the solar system rather than identical dots; dwarfs draw small
            // -- the planet/dwarf tell -- and the comet smallest.
            float rad = (bi == IDX_HALLEY) ? 0.0035
                      : (bi >= IDX_CERES)  ? 0.0045
                                           : 0.0050 + float(i) * 0.0007;
            color = mix(color, bodyDesc(bi).hudCol, a * smoothstep(aa, 0.0, r - rad));
            if (targetPlanet == bi)
                color = mix(color, vec3(1.0), a * lineCov(r - PBTN_R * 0.78, 0.0013));
        }
    }

    // ================= TARGET MARKERS =================
    // The sun, the body you are at, and its moons -- a handful of pixels from
    // anywhere the tour stops. Off-screen targets pin to the frame edge and keep
    // their label, which is what makes this a way of FINDING something.
    if (targetsOn) {
        vec4 p7t = fetchHP(iChannel1, TX_ORIENT);
        vec3 upT, fwdT, sideT;
        baseFrame(fetchHP(iChannel1, TX_UP), fetchHP(iChannel1, TX_BASEFWD),
                  upT, fwdT, sideT);
        vec3 f = dirFromAngles(orientYaw(p7t), orientPitch(p7t), fwdT, upT, sideT);
        vec3 rg = normalize(cross(f, upT));
        vec3 uc = cross(rg, f);
        vec3 camL = fetchHP(iChannel1, TX_CAM_INT).xyz + fetchHP(iChannel1, TX_CAM_FRAC).xyz;

        vec2  dCam = (uv - 0.5) * vec2(aspect, 1.0);
        float bx = aspect * 0.5 - 0.035, by = 0.5 - 0.035;   // inset frame border
        int   nearI = int(hudTx.y + 0.5);
        int   prim  = (nearI >= FIRST_MOON) ? moonPrimary(nearI) : nearI;

        for (int i = 0; i < NUM_BODIES; i++) {
            // Uniform across the frame, so the branch is coherent.
            if (i == nearI) continue;
            if (!(i == 0 || i == prim
                  || (i >= FIRST_MOON && moonPrimary(i) == prim))) continue;

            vec3 rel = fo_decode(fetchHP(iChannel1, BODY_TEX0 + i * 3    ),
                                 fetchHP(iChannel1, BODY_TEX0 + i * 3 + 1),
                                 fetchHP(iChannel1, BODY_TEX0 + i * 3 + 2)) - camL;
            float L = length(rel);
            if (L < 1.0) continue;
            vec3  dir = rel / L;
            float vz  = dot(dir, f);
            vec2  pc  = vec2(dot(dir, rg), dot(dir, uc));
            vec2  sp  = vec2(0.0);
            bool  onScreen = false;
            if (vz > 1e-3) {
                sp = pc / vz;
                onScreen = abs(sp.x) < bx && abs(sp.y) < by;
            }
            if (!onScreen) {
                // Behind the camera the projection mirrors through the origin, so
                // steer by the in-plane component and pin to the nearest border.
                vec2 d2 = (vz > 1e-3) ? sp : pc;
                d2 = (length(d2) > 1e-6) ? normalize(d2) : vec2(0.0, -1.0);
                sp = d2 * min(bx / max(abs(d2.x), 1e-4), by / max(abs(d2.y), 1e-4));
            }

            vec3 mc = (i == 0)          ? vec3(1.00, 0.86, 0.45)   // sun
                    : (i < FIRST_MOON)  ? vec3(0.55, 0.80, 1.00)   // the primary
                                        : vec3(0.78, 0.90, 1.00);  // its moons
            vec2  dd = dCam - sp;
            float rr = length(dd);
            color = mix(color, mc, lineCov(rr - 0.011, 0.0012));
            if (onScreen) {
                color = mix(color, mc, lineCov(rr, 0.0016));
            } else {
                // Pointing further out, so an edge marker reads as "keep turning".
                vec2  n2 = normalize(sp);
                float al = dot(dd, n2), ac = dot(dd, vec2(-n2.y, n2.x));
                color = mix(color, mc, lineCov(ac, 0.0014)
                            * step(0.014, al) * step(al, 0.028));
            }

            // Name width in dCam units is len * TXT_W_SMALL * ts -- the aspect
            // cancels, since a glyph is TXT_W_SMALL*ts/aspect wide in uv.
            float ts = min(1.0, aspect / TXT_FIT_ASPECT);
            float wS = TXT_W_SMALL * ts / aspect, hS = TXT_H_SMALL * ts;
            float nw = float(bodyNameLen(i)) * TXT_W_SMALL * ts;
            float lxc = (sp.x > 0.0) ? sp.x - 0.016 - nw : sp.x + 0.016;
            float lx  = 0.5 + lxc / aspect;
            float ly  = 0.5 + sp.y + hS * 0.5;
            txtP   = vec2((uv.x - lx) / wS, (ly - uv.y) / hS);
            txtCur = vec2(0.0);
            txtAcc = 0.0;
            chName(i);
            color = mix(color, mc, clamp(txtAcc, 0.0, 1.0));
        }
    }

    // ================= ALIGN BUTTON (bottom-left) =================
    // Mode is the button's colour: grey off, green aligned to the body, blue to
    // the world.
    {
        int  mode = int(hudTx.x + 0.5);
        vec2 d = (uv - leftBtnCenter(0, aspect)) * vec2(aspect, 1.0);
        float r = length(d);
        if (r <= HUD_TOGGLE_R + 0.004) {
            float aa = 1.5 / iResolution.y;
            vec3 col = (mode == 1) ? vec3(0.20, 1.00, 0.40)
                     : (mode == 2) ? vec3(0.30, 0.70, 1.00) : vec3(0.45);
            color = mix(color, vec3(0.01, 0.01, 0.015),
                        0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
            color = mix(color, col * 0.6,
                        smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
            // A limb with an up vector standing off it.
            color = mix(color, col, lineCov(length(d - vec2(0.0, -0.020)) - 0.020, 0.0013)
                                    * step(d.y, 0.003));
            color = mix(color, col, lineCov(d.x, 0.0013)
                                    * step(0.003, d.y) * step(d.y, 0.014));
        }
    }

    // ================= INFO READOUT (top-left) =================
    {
        int   nearIdx = int(hudTx.y + 0.5);
        vec4  info    = fetchHP(iChannel1, TX_INFO);
        float alt     = logUnpack(info.xy);
        float spd     = logUnpack(info.zw);
        float tgtDist = logUnpack(fetchHP(iChannel1, TX_INFO2).xy);

        vec3  txtCol = vec3(0.3, 1.0, 0.5);          // matches the attitude HUD
        float x0 = 0.020;
        float ts = min(1.0, aspect / TXT_FIT_ASPECT);   // see TXT_FIT_ASPECT
        float wB = TXT_W_BIG   * ts / aspect, hB = TXT_H_BIG   * ts;
        float wS = TXT_W_SMALL * ts / aspect, hS = TXT_H_SMALL * ts;

        // Card derived from the scaled metrics, so the backing tracks the text
        // rather than boxing empty space. The target line is the only optional row.
        float nameY  = 0.972;
        float telemY = nameY - hB - 0.006;
        // The time row appears whenever the clock is not simply "now" -- while
        // warping, and afterwards while the offset holds; its vanishing is the
        // confirmation that , stepped back to the present.
        float warp   = TIME_WARPS[int(fetchHP(iChannel1, TX_TIME2).x + 0.5)];
        float simOff = timeOffsetDays(fetchHP(iChannel1, TX_TIME));
        bool timeRow = warp > 1.5 || simOff > 1.0e-6;
        float rows   = 3.0 + ((targetPlanet > 0) ? 1.0 : 0.0)
                           + (timeRow ? 1.0 : 0.0);
        float bot    = telemY - rows * hS - 0.008;
        float cardW  = x0 + TXT_MAX_COLS * wS;
        color = mix(color, vec3(0.01, 0.01, 0.015),
                    0.55 * smoothstep(cardW, cardW - 0.04, uv.x)
                         * smoothstep(bot, bot + 0.015, uv.y)
                         * smoothstep(0.992, 0.982, uv.y));

        txtP   = vec2((uv.x - x0) / wB, (nameY - uv.y) / hB);
        txtCur = vec2(0.0);
        txtAcc = 0.0;
        chName(nearIdx);
        color = mix(color, txtCol, clamp(txtAcc, 0.0, 1.0));

        // Each line resets the pen to column 0 of its row.
        txtP   = vec2((uv.x - x0) / wS, (telemY - uv.y) / hS);
        txtCur = vec2(0.0);
        txtAcc = 0.0;

        ch(65); ch(76); ch(84); ch(32);              // "ALT "
        chDist(alt);

        txtCur = vec2(0.0, 1.0);
        ch(86); ch(69); ch(76); ch(32);              // "VEL "
        chSpeed(spd);

        txtCur = vec2(0.0, 2.0);
        ch(73); ch(78); ch(70); ch(76);              // "INFL"

        if (targetPlanet > 0) {                      // autopilot destination
            txtCur = vec2(0.0, 3.0);
            ch(62); ch(62); ch(32);                  // ">> "
            chName(targetPlanet);
            ch(32);
            chDist(tgtDist);
        }

        if (timeRow) {
            txtCur = vec2(0.0, rows - 1.0);
            if (warp > 1.5) { chUint(warp); ch(88); ch(32); }   // e.g. "3600X "
            // Sim date, Fliegel-Van Flandern from the JDN; the split clock
            // keeps the rounding exact. simClockSet here because this branch
            // is the pass's only clock consumer -- omitting it once showed
            // 2000-01-01, the unset globals' epoch.
            simClockSet(fetchHP(iChannel1, TX_TIME));
            int j = 2451545 + int(gSimWhole) + ((gSimFrac >= 0.5) ? 1 : 0);
            int a = j + 32044;
            int b = (4 * a + 3) / 146097;
            int c = a - (146097 * b) / 4;
            int d = (4 * c + 3) / 1461;
            int e = c - (1461 * d) / 4;
            int m = (5 * e + 2) / 153;
            chUint(float(100 * b + d - 4800 + m / 10));         // year
            ch(45); ch2(m + 3 - 12 * (m / 10));                 // -month
            ch(45); ch2(e - (153 * m + 2) / 5 + 1);             // -day
        }
        color = mix(color, txtCol, clamp(txtAcc, 0.0, 1.0));

        // How far inside the nearest body's alignment envelope you are, which
        // decides whether the align lock gives you its up or the world's. Fill
        // colour is the mode you would get, matching the button.
        float infl = clamp(hudTx.z, 0.0, 1.0);
        int   mode = int(hudTx.x + 0.5);
        vec3  bcol = (mode == 1)  ? vec3(0.20, 1.00, 0.40)
                   : (mode == 2)  ? vec3(0.30, 0.70, 1.00)
                   : (infl > 0.0) ? vec3(0.90, 0.70, 0.20) : vec3(0.35);
        float bx0 = x0 + 5.0 * wS, bx1 = x0 + (TXT_MAX_COLS - 1.0) * wS;
        float bmid = telemY - 2.5 * hS;
        if (uv.x > bx0 && uv.x < bx1 && abs(uv.y - bmid) < 0.28 * hS)
            color = mix(color, (uv.x < mix(bx0, bx1, infl)) ? bcol : bcol * 0.25, 0.9);
    }

    // ---- DEBUG STATE READOUT (V key) ----
    // The camera state, printed to be quoted verbatim in a bug report: REL is
    // the camera relative to the nearest body, in megametres, and FWD/UP are
    // the camera axes x1000; D is the sim epoch in days since J2000. Relative
    // rather than heliocentric because simDays() is one fp32, whose ulp at
    // 1e4 days is 84 s of orbital motion -- a body position recomputed
    // anywhere but Buffer A lands up to ~2.5 Mm away.
    //
    // SIL is the pair that has to agree: the drawn angular radius of the
    // nearest body, then the safety net's silhouette for the same body. The
    // first comes from the per-body fast path, one frame behind; the second
    // from the same-frame heavy path. A gap between them is a black annulus
    // on screen -- the net writing unlit depth over ground the renderer drew
    // smaller.
    if (fetchHP(iChannel1, TX_DBG).x > 0.5) {
        float ts = min(1.0, aspect / TXT_FIT_ASPECT);
        float wS = TXT_W_SMALL * ts / aspect, hS = TXT_H_SMALL * ts;

        int  rel0 = int(fetchHP(iChannel1, TX_HUD).y + 0.5);
        vec3 rel = (fo_decode(fetchHP(iChannel1, BODY_TEX0 + rel0 * 3    ),
                              fetchHP(iChannel1, BODY_TEX0 + rel0 * 3 + 1),
                              fetchHP(iChannel1, BODY_TEX0 + rel0 * 3 + 2))
                    - fetchHP(iChannel1, TX_CAM_INT).xyz
                    - fetchHP(iChannel1, TX_CAM_FRAC).xyz) * -1e-6;

        vec4 po = fetchHP(iChannel1, TX_ORIENT);
        vec3 upW, baseFwd, baseSide;
        baseFrame(fetchHP(iChannel1, TX_UP), fetchHP(iChannel1, TX_BASEFWD),
                  upW, baseFwd, baseSide);
        vec3 fwd = dirFromAngles(orientYaw(po), orientPitch(po),
                                 baseFwd, upW, baseSide);
        // The camera's own up, perpendicular to fwd: replaying it as the base
        // up reproduces the roll exactly, which the reference up cannot.
        vec3 upC = cross(normalize(cross(fwd, upW)), fwd);
        simClockSet(fetchHP(iChannel1, TX_TIME));

        float drawnDeg = degrees(fetchHP(iChannel1, TX_BODY0 + rel0).z);
        float netDeg   = degrees(acos(clamp(1.0 - fetchHP(iChannel1, TX_NEAR).w
                                            * (1.0 / CONE_VERS_SCALE), -1.0, 1.0)));

        // GND: the renderer's own ground intersection for the centre ray, run
        // here against the same texels it uses. 0 means the ray found no
        // surface -- which, standing on one, says the miss is in the intersect
        // and not in what covers it afterwards.
        vec4 gpk = fetchHP(iChannel1, TX_POLE0 + rel0);
        float gnd = rayOblateIntersect(vec3(0.0), fwd, -rel * 1e6,
                                       bodyRad(rel0) * fetchHP(iChannel1, TX_TINT0 + rel0).w,
                                       gpk.xyz, gpk.w).x;

        txtP   = vec2((uv.x - 0.020) / wS, (0.030 + 2.0 * hS - uv.y) / hS);
        txtCur = vec2(0.0);
        txtAcc = 0.0;

        ch(82); ch(69); ch(76); ch(32);                    // "REL " (body, Mm)
        chUint(float(rel0)); ch(32);
        ch(rel.x < 0.0 ? 45 : 43); chFixed(abs(rel.x), 3); ch(32);
        ch(rel.y < 0.0 ? 45 : 43); chFixed(abs(rel.y), 3); ch(32);
        ch(rel.z < 0.0 ? 45 : 43); chFixed(abs(rel.z), 3);

        txtCur = vec2(0.0, 1.0);
        ch(70); ch(87); ch(68); ch(32);                    // "FWD "
        chSInt(floor(fwd.x * 1000.0 + 0.5)); ch(32);
        chSInt(floor(fwd.y * 1000.0 + 0.5)); ch(32);
        chSInt(floor(fwd.z * 1000.0 + 0.5));
        ch(32); ch(85); ch(80); ch(32);                    // " UP "
        chSInt(floor(upC.x * 1000.0 + 0.5)); ch(32);
        chSInt(floor(upC.y * 1000.0 + 0.5)); ch(32);
        chSInt(floor(upC.z * 1000.0 + 0.5));

        txtCur = vec2(0.0, 2.0);
        ch(68); ch(32);                                    // "D "
        chUint(float(gSimWhole)); ch(46);
        float fr = gSimFrac;
        for (int k = 0; k < 5; k++) {
            fr *= 10.0;
            float dg = floor(fr);
            ch(48 + int(dg));
            fr -= dg;
        }
        ch(32); ch(32); ch(83); ch(73); ch(76); ch(32);    // "  SIL "
        chFixed(drawnDeg, 3); ch(47); chFixed(netDeg, 3);  // drawn / net
        ch(32); ch(32); ch(71); ch(78); ch(68); ch(32);    // "  GND "
        chFixed(max(gnd, 0.0), 1);                         // metres, 0 = miss

        color = mix(color, vec3(1.0, 0.8, 0.3), clamp(txtAcc, 0.0, 1.0));
    }

    return color;
}

void mainImage( out vec4 fragColor, in vec2 fragCoord ) {
    vec2 uv = fragCoord / iResolution.xy;
    float aspect = iResolution.x / iResolution.y;

    vec3 color = texHP(iChannel0, uv).rgb;
    color = drawHUD(color, uv, aspect);

    fragColor = vec4(color, 1.0);
}