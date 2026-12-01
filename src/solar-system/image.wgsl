// IMAGE — HUD composite.
// iChannel0 = Buffer D, iChannel1 = Buffer A, iChannel2 = font atlas
// Buffer D hands over display-encoded [0,1] -- its write carries the display
// transform -- so this pass reads what the screen shows and only adds the HUD.

// ================= TEXT =================
// Shadertoy's "Font 1" on iChannel2, filtered linear: 1024x1024, 16x16 glyphs in
// ASCII order, row 0 at the top, coverage in .w. glyphCov is the only place that
// convention is encoded.

// Pen state. txtP is this pixel in cell units with +y DOWN, hence the g.y flip.
var<private> txtP: vec2f;
var<private> txtCur: vec2f;
var<private> txtAcc: f32;

fn glyphCov(c: i32, g: vec2f) -> f32 {
    if (c < 33 || c > 126) { return 0.0; }              // space and out-of-range draw nothing
    var row: i32 = c / 16;
    var cell: vec2f = vec2f(f32(c - row * 16), f32(15 - row));
    var t: vec2f = (cell + vec2f(g.x, 1.0 - g.y)) / 16.0;
    var d: f32 = textureSampleLevel(iChannel2, iChannel2Sampler, t, 0.0).w;
    return smoothstep(TXT_EDGE - TXT_AA, TXT_EDGE + TXT_AA, d);
}

// The bounds test lets at most one cell per pixel reach the fetch, so a whole
// line costs one sample.
fn ch(c: i32) {
    var g: vec2f = txtP - txtCur;
    txtCur.x += 1.0;
    if (g.x < 0.0 || g.x >= 1.0 || g.y < 0.0 || g.y >= 1.0) { return; }
    txtAcc += glyphCov(c, g);
}

fn chName(b: i32) {
    for (var i: i32 = 0; i < BODY_NAME_STRIDE; i++) {
        var c: i32 = bodyNameChar(b, i);
        if (c == 0) { break; }
        ch(c);
    }
}

// Leading zeros suppressed. Fixed loop bound for drivers that handle dynamic
// iteration counts poorly. Eight digits: the year/s warp rate is 31557600.
fn chUint(v: f32) {
    var started: bool = false;
    for (var k: i32 = 7; k >= 0; k--) {
        var d: f32 = floor(modF(v / pow(10.0, f32(k)), 10.0));
        if (started || d > 0.0 || k == 0) { ch(48 + i32(d)); started = true; }
    }
}

fn ch2(v: i32) { ch(48 + v / 10); ch(48 + v - (v / 10) * 10); }   // zero-padded

// Explicit sign, so a pasted readout parses without knowing field widths.
fn chSInt(v: f32) { ch(select(43, 45, v < 0.0)); chUint(abs(v)); }
fn chFixed(vIn: f32, dec: i32) { var v = vIn;
    // Round at the printed precision so 9.99 at one decimal reads 10.0, not 9.9
    var s: f32 = pow(10.0, f32(dec));
    v = floor(max(v, 0.0) * s + 0.5) / s;
    chUint(floor(v));
    if (dec <= 0) { return; }
    ch(46);                                          // '.'
    var f: f32 = v - floor(v);
    for (var k: i32 = 0; k < 3; k++) {
        if (k >= dec) { break; }
        f *= 10.0;
        var d: f32 = floor(f);
        ch(48 + i32(d));
        f -= d;
    }
}

// `sig` significant figures. The source carries a constant RELATIVE error (see
// logPack), so a fixed decimal count invents digits at the top of a unit's range.
// 0.30103 is 1/log2(10); the epsilon stops exact powers of ten flooring low.
fn chSig(vIn: f32, sig: i32) { var v = vIn;
    if (v <= 0.0) { chUint(0.0); return; }
    var e: f32 = floor(log2(v) * 0.30103 + 1e-5);
    var q: f32 = pow(10.0, e - f32(sig) + 1.0);   // place value of the last kept digit
    v = floor(v / q + 0.5) * q;
    chFixed(v, clamp(sig - 1 - i32(e), 0, 3));
}

// The thresholds also hold every integer part inside chUint's 7 digits. Metres
// round rather than truncate, so a decode a hair under 412 does not read "411".
fn chDist(m: f32) {
    if (m < 1000.0)     { chUint(floor(m + 0.5)); ch(32); ch(77); }                      // M
    else if (m < 1.0e9) { chSig(m / 1000.0, 4);  ch(32); ch(75); ch(77); }               // KM
    else                { chSig(m / AU_M, 4);    ch(32); ch(65); ch(85); }               // AU
}

fn chSpeed(v: f32) {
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
fn lineCov(d: f32, wIn: f32) -> f32 { var w = wIn;
    var hp: f32 = 0.5 / iResolution.y;
    w = max(w, hp);
    return 1.0 - smoothstep(w - hp, w + hp, abs(d));
}
// Ahead of the visibility gate and never hidden itself -- with everything else
// gone it is the only way back. The lens is two vertically offset discs.
fn drawHudToggle(colorIn: vec3f, uv: vec2f, aspect: f32, on: bool) -> vec3f { var color = colorIn;
    var d: vec2f = (uv - railCenter(HUD_TOGGLE_C, aspect)) * vec2f(aspect, 1.0);
    var r: f32 = length(d);
    if (r > HUD_TOGGLE_R + 0.004) { return color; }

    var aa: f32 = 1.5 / iResolution.y;
    var col: vec3f = select(vec3f(0.45), vec3f(0.3, 1.0, 0.5), on);
    var s: f32 = 0.016;

    color = mix(color, vec3f(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));

    var lens: f32 = max(length(d - vec2f(0.0, -0.55 * s)) - s,
                     length(d - vec2f(0.0,  0.55 * s)) - s);
    color = mix(color, col, smoothstep(aa, 0.0, abs(lens) - 0.0012));
    color = mix(color, col, smoothstep(aa, 0.0, r - 0.0042));            // pupil

    if (!on)                                                             // struck through
        { color = mix(color, col, smoothstep(aa, 0.0,
                    max(abs(dot(d, vec2f(0.7071, 0.7071))) - 0.0016,
                        r - HUD_TOGGLE_R * 0.82))); }
    return color;
}

// Beside the align lock, bottom left. Drawn after the visibility gate, unlike
// the HUD button: markers are HUD, so hiding the HUD takes this with them.
fn drawTgtToggle(colorIn: vec3f, uv: vec2f, aspect: f32, on: bool) -> vec3f { var color = colorIn;
    var d: vec2f = (uv - leftBtnCenter(1, aspect)) * vec2f(aspect, 1.0);
    var r: f32 = length(d);
    if (r > HUD_TOGGLE_R + 0.004) { return color; }

    var aa: f32 = 1.5 / iResolution.y;
    var col: vec3f = select(vec3f(0.45), vec3f(0.55, 0.80, 1.00), on);
    color = mix(color, vec3f(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    color = mix(color, col, lineCov(r - 0.0100, 0.0013));
    color = mix(color, col, lineCov(r, 0.0016));
    color = mix(color, col, lineCov(d.x, 0.0013) * step(0.013, abs(d.y)) * step(abs(d.y), 0.0185));
    color = mix(color, col, lineCov(d.y, 0.0013) * step(0.013, abs(d.x)) * step(abs(d.x), 0.0185));
    return color;
}

// Third in the left row. The icon is the marker it controls.
fn drawFpvToggle(colorIn: vec3f, uv: vec2f, aspect: f32, on: bool) -> vec3f { var color = colorIn;
    var d: vec2f = (uv - leftBtnCenter(2, aspect)) * vec2f(aspect, 1.0);
    var r: f32 = length(d);
    if (r > HUD_TOGGLE_R + 0.004) { return color; }

    var aa: f32 = 1.5 / iResolution.y;
    var col: vec3f = select(vec3f(0.45), vec3f(0.30, 1.00, 0.50), on);
    color = mix(color, vec3f(0.01, 0.01, 0.015),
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
fn drawIllToggle(colorIn: vec3f, uv: vec2f, aspect: f32, on: bool) -> vec3f { var color = colorIn;
    var d: vec2f = (uv - leftBtnCenter(3, aspect)) * vec2f(aspect, 1.0);
    var r: f32 = length(d);
    if (r > HUD_TOGGLE_R + 0.004) { return color; }

    var aa: f32 = 1.5 / iResolution.y;
    var col: vec3f = select(vec3f(0.45), vec3f(0.90, 0.88, 0.70), on);
    color = mix(color, vec3f(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    var cres: f32 = max(r - 0.0110, 0.0110 - length(d - vec2f(0.0048, 0.0022)));
    color = mix(color, col, smoothstep(aa, 0.0, cres));
    return color;
}

// Fifth in the left row: night adaptation, a brightness glyph -- core and rays.
fn drawAdaptToggle(colorIn: vec3f, uv: vec2f, aspect: f32, on: bool) -> vec3f { var color = colorIn;
    var d: vec2f = (uv - leftBtnCenter(4, aspect)) * vec2f(aspect, 1.0);
    var r: f32 = length(d);
    if (r > HUD_TOGGLE_R + 0.004) { return color; }

    var aa: f32 = 1.5 / iResolution.y;
    var col: vec3f = select(vec3f(0.45), vec3f(0.75, 0.78, 1.00), on);
    color = mix(color, vec3f(0.01, 0.01, 0.015),
                0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
    color = mix(color, col * 0.6, smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
    color = mix(color, col, smoothstep(aa, 0.0, r - 0.0045));
    var rays: f32 = lineCov(d.x, 0.0012) * step(0.008, abs(d.y)) * step(abs(d.y), 0.014)
               + lineCov(d.y, 0.0012) * step(0.008, abs(d.x)) * step(abs(d.x), 0.014)
               + lineCov(abs(d.x) - abs(d.y), 0.0016) * step(0.008, r) * step(r, 0.014);
    color = mix(color, col, clamp(rays, 0.0, 1.0));
    return color;
}

fn drawHUD(colorIn: vec3f, uv: vec2f, aspect: f32) -> vec3f { var color = colorIn;
    var cursor: vec2f = iMouse.xy / iResolution.xy;
    var hudOn: bool = fetchHP(iChannel1, TX_LOCK).z > 0.5;
    color = drawHudToggle(color, uv, aspect, hudOn);
    if (!hudOn) { return color; }

    var targetsOn: bool = fetchHP(iChannel1, TX_NAV).z > 0.5;
    var fpvOn: bool = fetchHP(iChannel1, TX_INFO2).z > 0.5;
    color = drawTgtToggle(color, uv, aspect, targetsOn);
    color = drawFpvToggle(color, uv, aspect, fpvOn);
    color = drawIllToggle(color, uv, aspect, fetchHP(iChannel1, TX_HUD).w < 0.5);
    color = drawAdaptToggle(color, uv, aspect, fetchHP(iChannel1, TX_ADAPT).x < 0.5);

    // ============ FLIGHT DISPLAY (base-frame relative) ============
    if (fpvOn) {
        var p7o: vec4f = fetchHP(iChannel1, TX_ORIENT);
        var camYaw: f32 = orientYaw(p7o); var camPitch: f32 = orientPitch(p7o);
        var upW: vec3f; var baseFwd: vec3f; var baseSide: vec3f;
        baseFrame(fetchHP(iChannel1, TX_UP), fetchHP(iChannel1, TX_BASEFWD), &upW, &baseFwd, &baseSide);
        var fwd: vec3f = dirFromAngles(camYaw, camPitch, baseFwd, upW, baseSide);
        var rgt: vec3f = normalize(cross(fwd, upW));
        var upC: vec3f = cross(rgt, fwd);

        var hudCol: vec3f = vec3f(0.3, 1.0, 0.5);
        var dCam: vec2f = (uv - 0.5) * vec2f(aspect, 1.0);

        // dirFromAngles(camYaw, p, ...) == cos(p)*fH + sin(p)*upW for any pitch
        // p, so hoisting fH keeps cos/sin(camYaw) out of the loop.
        var fH: vec3f = cos(camYaw) * baseFwd + sin(camYaw) * baseSide;

        // Pitch ladder: rungs every 15 deg at camera yaw
        for (var i: i32 = -5; i <= 5; i++) {
            var rung: f32 = f32(i) * (pi / 12.0);
            if (abs(rung) > pi * 0.49) { continue; }
            var dir: vec3f = cos(rung) * fH + sin(rung) * upW;
            var vz: f32 = dot(dir, fwd);
            if (vz < 0.2) { continue; }
            var proj: vec2f = vec2f(dot(dir, rgt), dot(dir, upC)) / vz;

            var halfW: f32 = select(0.05, 0.14, (i == 0));
            var gap: f32 = select(0.020, 0.035, (i == 0));
            var dd: vec2f = dCam - proj;
            if (abs(dd.x) < halfW && abs(dd.x) > gap) {
                var dash: f32 = select(1.0, step(0.5, fract(dd.x * 60.0)), (i < 0));
                color = mix(color, hudCol, 0.8 * dash * lineCov(dd.y, 0.0012));
            }
            if (i != 0 && ((i > 0 && dd.y > -0.008 && dd.y < 0.0)
                        || (i < 0 && dd.y < 0.008 && dd.y > 0.0)))
                { color = mix(color, hudCol, 0.8 * lineCov(abs(dd.x) - halfW, 0.0012)); }
        }

        // Heading ticks every 15 deg on the frame horizon
        for (var i: i32 = 0; i < 24; i++) {
            var tickYaw: f32 = f32(i) * (pi / 12.0);
            var dir: vec3f = cos(tickYaw) * baseFwd + sin(tickYaw) * baseSide;
            var vz: f32 = dot(dir, fwd);
            if (vz < 0.2) { continue; }
            var proj: vec2f = vec2f(dot(dir, rgt), dot(dir, upC)) / vz;
            var dd: vec2f = dCam - proj;
            var len: f32 = select(0.007, 0.014, (i % 6 == 0));
            if (dd.y > 0.0 && dd.y < len)
                { color = mix(color, hudCol, 0.6 * lineCov(dd.x, 0.0012)); }
        }

        // Flight path vector. Buffer A stores the screen-space offset already
        // divided by vz at fp32, so there is nothing to reproject here.
        var vel: vec4f = fetchHP(iChannel1, TX_VEL);
        if (vel.w > 1.0) {
            var dd: vec2f = dCam - vel.xy;
            color = mix(color, hudCol, lineCov(length(dd) - 0.010, 0.0015));
            color = mix(color, hudCol, lineCov(dd.y, 0.0012)
                        * step(0.010, abs(dd.x)) * step(abs(dd.x), 0.022));
            color = mix(color, hudCol, lineCov(dd.x, 0.0012)
                        * step(0.010, dd.y) * step(dd.y, 0.018));
        }
    }

    // ================= SPEED SLIDER (right edge) =================
    var nav: vec4f = fetchHP(iChannel1, TX_NAV);
    var speedFactor: f32 = nav.y;
    var targetPlanet: i32 = i32(nav.x);
    var hudTx: vec4f = fetchHP(iChannel1, TX_HUD);   // alignMode, nearestBody, influence

    if (uv.x > SPD_X - 0.020 && uv.x < SPD_X + 0.020
        && uv.y > SPD_Y0 - SPD_PAD && uv.y < SPD_Y1 + SPD_PAD) {
        var a: f32 = hudHoverAlpha(cursor, vec2f(SPD_X, 0.5), speedPanelHalf(), aspect);
        color = mix(color, vec3f(0.01, 0.01, 0.015), 0.85 * a);
        var lvl: f32 = mix(SPD_Y0, SPD_Y1, speedFactor);
        if (uv.x > SPD_X - SPD_W && uv.x < SPD_X + SPD_W
            && uv.y > SPD_Y0 && uv.y < SPD_Y1) {
            var bar: vec3f = select(vec3f(0.5), mix(vec3f(0.0, 0.7, 1.0), vec3f(1.0, 0.2, 0.1), speedFactor), uv.y < lvl);
            color = mix(color, bar, a);
        }
        if (uv.x > SPD_X - SPD_W * 2.5 && uv.x < SPD_X + SPD_W * 2.5
            && abs(uv.y - lvl) < 0.005)
            { color = mix(color, vec3f(1.0), a); }
    }

    // ================= PLANET LIST (left edge, Mercury at the top) =================
    {
        var aa: f32 = 1.5 / iResolution.y;
        var a: f32 = hudHoverAlpha(cursor, vec2f(LBTN_X, 0.5), planetPanelHalf(aspect), aspect);
        for (var i: i32 = 0; i < PBTN_N; i++) {
            var bi: i32 = PBTN_BODY[i];
            var d: vec2f = (uv - planetBtnCenter(i)) * vec2f(aspect, 1.0);
            var r: f32 = length(d);
            if (r > PBTN_R + 0.004) { continue; }
            color = mix(color, vec3f(0.01, 0.01, 0.015),
                        0.85 * a * smoothstep(PBTN_R + 0.004, PBTN_R, r));
            // Disc size tracks the slot's orbit order, so the column reads as
            // the solar system rather than identical dots; dwarfs draw small
            // -- the planet/dwarf tell -- and the comet smallest.
            var rad: f32 = select(select(0.0050 + f32(i) * 0.0007, 0.0045, (bi >= IDX_CERES)), 0.0035, (bi == IDX_HALLEY));
            color = mix(color, bodyDesc(bi).hudCol, a * smoothstep(aa, 0.0, r - rad));
            if (targetPlanet == bi)
                { color = mix(color, vec3f(1.0), a * lineCov(r - PBTN_R * 0.78, 0.0013)); }
        }
    }

    // ================= TARGET MARKERS =================
    // The sun, the body you are at, and its moons -- a handful of pixels from
    // anywhere the tour stops. Off-screen targets pin to the frame edge and keep
    // their label, which is what makes this a way of FINDING something.
    if (targetsOn) {
        var p7t: vec4f = fetchHP(iChannel1, TX_ORIENT);
        var upT: vec3f; var fwdT: vec3f; var sideT: vec3f;
        baseFrame(fetchHP(iChannel1, TX_UP), fetchHP(iChannel1, TX_BASEFWD), &upT, &fwdT, &sideT);
        var f: vec3f = dirFromAngles(orientYaw(p7t), orientPitch(p7t), fwdT, upT, sideT);
        var rg: vec3f = normalize(cross(f, upT));
        var uc: vec3f = cross(rg, f);
        var camL: vec3f = fetchHP(iChannel1, TX_CAM_INT).xyz + fetchHP(iChannel1, TX_CAM_FRAC).xyz;

        var dCam: vec2f = (uv - 0.5) * vec2f(aspect, 1.0);
        var bx: f32 = aspect * 0.5 - 0.035; var by: f32 = 0.5 - 0.035;   // inset frame border
        var nearI: i32 = i32(hudTx.y + 0.5);
        var prim: i32 = select(nearI, moonPrimary(nearI), (nearI >= FIRST_MOON));

        for (var i: i32 = 0; i < NUM_BODIES; i++) {
            // Uniform across the frame, so the branch is coherent.
            if (i == nearI) { continue; }
            if (!(i == 0 || i == prim
                  || (i >= FIRST_MOON && moonPrimary(i) == prim))) { continue; }

            var rel: vec3f = fo_decode(fetchHP(iChannel1, BODY_TEX0 + i * 3    ),
                                 fetchHP(iChannel1, BODY_TEX0 + i * 3 + 1),
                                 fetchHP(iChannel1, BODY_TEX0 + i * 3 + 2)) - camL;
            var L: f32 = length(rel);
            if (L < 1.0) { continue; }
            var dir: vec3f = rel / L;
            var vz: f32 = dot(dir, f);
            var pc: vec2f = vec2f(dot(dir, rg), dot(dir, uc));
            var sp: vec2f = vec2f(0.0);
            var onScreen: bool = false;
            if (vz > 1e-3) {
                sp = pc / vz;
                onScreen = abs(sp.x) < bx && abs(sp.y) < by;
            }
            if (!onScreen) {
                // Behind the camera the projection mirrors through the origin, so
                // steer by the in-plane component and pin to the nearest border.
                var d2: vec2f = select(pc, sp, (vz > 1e-3));
                d2 = select(vec2f(0.0, -1.0), normalize(d2), (length(d2) > 1e-6));
                sp = d2 * min(bx / max(abs(d2.x), 1e-4), by / max(abs(d2.y), 1e-4));
            }

            var mc: vec3f = select(select(vec3f(0.78, 0.90, 1.00), vec3f(0.55, 0.80, 1.00), (i < FIRST_MOON)), vec3f(1.00, 0.86, 0.45), (i == 0));  // its moons
            var dd: vec2f = dCam - sp;
            var rr: f32 = length(dd);
            color = mix(color, mc, lineCov(rr - 0.011, 0.0012));
            if (onScreen) {
                color = mix(color, mc, lineCov(rr, 0.0016));
            } else {
                // Pointing further out, so an edge marker reads as "keep turning".
                var n2: vec2f = normalize(sp);
                var al: f32 = dot(dd, n2); var ac: f32 = dot(dd, vec2f(-n2.y, n2.x));
                color = mix(color, mc, lineCov(ac, 0.0014)
                            * step(0.014, al) * step(al, 0.028));
            }

            // Name width in dCam units is len * TXT_W_SMALL * ts -- the aspect
            // cancels, since a glyph is TXT_W_SMALL*ts/aspect wide in uv.
            var ts: f32 = min(1.0, aspect / TXT_FIT_ASPECT);
            var wS: f32 = TXT_W_SMALL * ts / aspect; var hS: f32 = TXT_H_SMALL * ts;
            var nw: f32 = f32(bodyNameLen(i)) * TXT_W_SMALL * ts;
            var lxc: f32 = select(sp.x + 0.016, sp.x - 0.016 - nw, (sp.x > 0.0));
            var lx: f32 = 0.5 + lxc / aspect;
            var ly: f32 = 0.5 + sp.y + hS * 0.5;
            txtP   = vec2f((uv.x - lx) / wS, (ly - uv.y) / hS);
            txtCur = vec2f(0.0);
            txtAcc = 0.0;
            chName(i);
            color = mix(color, mc, clamp(txtAcc, 0.0, 1.0));
        }
    }

    // ================= ALIGN BUTTON (bottom-left) =================
    // Mode is the button's colour: grey off, green aligned to the body, blue to
    // the world.
    {
        var mode: i32 = i32(hudTx.x + 0.5);
        var d: vec2f = (uv - leftBtnCenter(0, aspect)) * vec2f(aspect, 1.0);
        var r: f32 = length(d);
        if (r <= HUD_TOGGLE_R + 0.004) {
            var aa: f32 = 1.5 / iResolution.y;
            var col: vec3f = select(select(vec3f(0.45), vec3f(0.30, 0.70, 1.00), (mode == 2)), vec3f(0.20, 1.00, 0.40), (mode == 1));
            color = mix(color, vec3f(0.01, 0.01, 0.015),
                        0.85 * smoothstep(HUD_TOGGLE_R + 0.004, HUD_TOGGLE_R, r));
            color = mix(color, col * 0.6,
                        smoothstep(aa, 0.0, abs(r - HUD_TOGGLE_R) - 0.0012));
            // A limb with an up vector standing off it.
            color = mix(color, col, lineCov(length(d - vec2f(0.0, -0.020)) - 0.020, 0.0013)
                                    * step(d.y, 0.003));
            color = mix(color, col, lineCov(d.x, 0.0013)
                                    * step(0.003, d.y) * step(d.y, 0.014));
        }
    }

    // ================= INFO READOUT (top-left) =================
    {
        var nearIdx: i32 = i32(hudTx.y + 0.5);
        var info: vec4f = fetchHP(iChannel1, TX_INFO);
        var alt: f32 = logUnpack(info.xy);
        var spd: f32 = logUnpack(info.zw);
        var tgtDist: f32 = logUnpack(fetchHP(iChannel1, TX_INFO2).xy);

        var txtCol: vec3f = vec3f(0.3, 1.0, 0.5);          // matches the attitude HUD
        var x0: f32 = 0.020;
        var ts: f32 = min(1.0, aspect / TXT_FIT_ASPECT);   // see TXT_FIT_ASPECT
        var wB: f32 = TXT_W_BIG   * ts / aspect; var hB: f32 = TXT_H_BIG   * ts;
        var wS: f32 = TXT_W_SMALL * ts / aspect; var hS: f32 = TXT_H_SMALL * ts;

        // Card derived from the scaled metrics, so the backing tracks the text
        // rather than boxing empty space. The target line is the only optional row.
        var nameY: f32 = 0.972;
        var telemY: f32 = nameY - hB - 0.006;
        // The time row appears whenever the clock is not simply "now" -- while
        // warping, and afterwards while the offset holds; its vanishing is the
        // confirmation that , stepped back to the present.
        var warp: f32 = TIME_WARPS[i32(fetchHP(iChannel1, TX_TIME2).x + 0.5)];
        var simOff: f32 = timeOffsetDays(fetchHP(iChannel1, TX_TIME));
        var timeRow: bool = warp > 1.5 || simOff > 1.0e-6;
        var rows: f32 = 3.0 + (select(0.0, 1.0, (targetPlanet > 0)))
                           + (select(0.0, 1.0, timeRow));
        var bot: f32 = telemY - rows * hS - 0.008;
        var cardW: f32 = x0 + TXT_MAX_COLS * wS;
        color = mix(color, vec3f(0.01, 0.01, 0.015),
                    0.55 * smoothstep(cardW, cardW - 0.04, uv.x)
                         * smoothstep(bot, bot + 0.015, uv.y)
                         * smoothstep(0.992, 0.982, uv.y));

        txtP   = vec2f((uv.x - x0) / wB, (nameY - uv.y) / hB);
        txtCur = vec2f(0.0);
        txtAcc = 0.0;
        chName(nearIdx);
        color = mix(color, txtCol, clamp(txtAcc, 0.0, 1.0));

        // Each line resets the pen to column 0 of its row.
        txtP   = vec2f((uv.x - x0) / wS, (telemY - uv.y) / hS);
        txtCur = vec2f(0.0);
        txtAcc = 0.0;

        ch(65); ch(76); ch(84); ch(32);              // "ALT "
        chDist(alt);

        txtCur = vec2f(0.0, 1.0);
        ch(86); ch(69); ch(76); ch(32);              // "VEL "
        chSpeed(spd);

        txtCur = vec2f(0.0, 2.0);
        ch(73); ch(78); ch(70); ch(76);              // "INFL"

        if (targetPlanet > 0) {                      // autopilot destination
            txtCur = vec2f(0.0, 3.0);
            ch(62); ch(62); ch(32);                  // ">> "
            chName(targetPlanet);
            ch(32);
            chDist(tgtDist);
        }

        if (timeRow) {
            txtCur = vec2f(0.0, rows - 1.0);
            if (warp > 1.5) { chUint(warp); ch(88); ch(32); }   // e.g. "3600X "
            // Sim date, Fliegel-Van Flandern from the JDN; the split clock
            // keeps the rounding exact. simClockSet here because this branch
            // is the pass's only clock consumer -- omitting it once showed
            // 2000-01-01, the unset globals' epoch.
            simClockSet(fetchHP(iChannel1, TX_TIME));
            var j: i32 = 2451545 + i32(gSimWhole) + (select(0, 1, (gSimFrac >= 0.5)));
            var a: i32 = j + 32044;
            var b: i32 = (4 * a + 3) / 146097;
            var c: i32 = a - (146097 * b) / 4;
            var d: i32 = (4 * c + 3) / 1461;
            var e: i32 = c - (1461 * d) / 4;
            var m: i32 = (5 * e + 2) / 153;
            chUint(f32(100 * b + d - 4800 + m / 10));         // year
            ch(45); ch2(m + 3 - 12 * (m / 10));                 // -month
            ch(45); ch2(e - (153 * m + 2) / 5 + 1);             // -day
        }
        color = mix(color, txtCol, clamp(txtAcc, 0.0, 1.0));

        // How far inside the nearest body's alignment envelope you are, which
        // decides whether the align lock gives you its up or the world's. Fill
        // colour is the mode you would get, matching the button.
        var infl: f32 = clamp(hudTx.z, 0.0, 1.0);
        var mode: i32 = i32(hudTx.x + 0.5);
        var bcol: vec3f = select(select(select(vec3f(0.35), vec3f(0.90, 0.70, 0.20), (infl > 0.0)), vec3f(0.30, 0.70, 1.00), (mode == 2)), vec3f(0.20, 1.00, 0.40), (mode == 1));
        var bx0: f32 = x0 + 5.0 * wS; var bx1: f32 = x0 + (TXT_MAX_COLS - 1.0) * wS;
        var bmid: f32 = telemY - 2.5 * hS;
        if (uv.x > bx0 && uv.x < bx1 && abs(uv.y - bmid) < 0.28 * hS)
            { color = mix(color, select(bcol * 0.25, bcol, (uv.x < mix(bx0, bx1, infl))), 0.9); }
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
        var ts: f32 = min(1.0, aspect / TXT_FIT_ASPECT);
        var wS: f32 = TXT_W_SMALL * ts / aspect; var hS: f32 = TXT_H_SMALL * ts;

        var rel0: i32 = i32(fetchHP(iChannel1, TX_HUD).y + 0.5);
        var rel: vec3f = (fo_decode(fetchHP(iChannel1, BODY_TEX0 + rel0 * 3    ),
                              fetchHP(iChannel1, BODY_TEX0 + rel0 * 3 + 1),
                              fetchHP(iChannel1, BODY_TEX0 + rel0 * 3 + 2))
                    - fetchHP(iChannel1, TX_CAM_INT).xyz
                    - fetchHP(iChannel1, TX_CAM_FRAC).xyz) * -1e-6;

        var po: vec4f = fetchHP(iChannel1, TX_ORIENT);
        var upW: vec3f; var baseFwd: vec3f; var baseSide: vec3f;
        baseFrame(fetchHP(iChannel1, TX_UP), fetchHP(iChannel1, TX_BASEFWD), &upW, &baseFwd, &baseSide);
        var fwd: vec3f = dirFromAngles(orientYaw(po), orientPitch(po),
                                 baseFwd, upW, baseSide);
        // The camera's own up, perpendicular to fwd: replaying it as the base
        // up reproduces the roll exactly, which the reference up cannot.
        var upC: vec3f = cross(normalize(cross(fwd, upW)), fwd);
        simClockSet(fetchHP(iChannel1, TX_TIME));

        var drawnDeg: f32 = degrees(fetchHP(iChannel1, TX_BODY0 + rel0).z);
        var netDeg: f32 = degrees(acos(clamp(1.0 - fetchHP(iChannel1, TX_NEAR).w
                                            * (1.0 / CONE_VERS_SCALE), -1.0, 1.0)));

        // GND: the renderer's own ground intersection for the centre ray, run
        // here against the same texels it uses. 0 means the ray found no
        // surface -- which, standing on one, says the miss is in the intersect
        // and not in what covers it afterwards.
        var gpk: vec4f = fetchHP(iChannel1, TX_POLE0 + rel0);
        var gnd: f32 = rayOblateIntersect(vec3f(0.0), fwd, -rel * 1e6,
                                       bodyRad(rel0) * fetchHP(iChannel1, TX_TINT0 + rel0).w,
                                       gpk.xyz, gpk.w).x;

        txtP   = vec2f((uv.x - 0.020) / wS, (0.030 + 2.0 * hS - uv.y) / hS);
        txtCur = vec2f(0.0);
        txtAcc = 0.0;

        ch(82); ch(69); ch(76); ch(32);                    // "REL " (body, Mm)
        chUint(f32(rel0)); ch(32);
        ch(select(43, 45, rel.x < 0.0)); chFixed(abs(rel.x), 3); ch(32);
        ch(select(43, 45, rel.y < 0.0)); chFixed(abs(rel.y), 3); ch(32);
        ch(select(43, 45, rel.z < 0.0)); chFixed(abs(rel.z), 3);

        txtCur = vec2f(0.0, 1.0);
        ch(70); ch(87); ch(68); ch(32);                    // "FWD "
        chSInt(floor(fwd.x * 1000.0 + 0.5)); ch(32);
        chSInt(floor(fwd.y * 1000.0 + 0.5)); ch(32);
        chSInt(floor(fwd.z * 1000.0 + 0.5));
        ch(32); ch(85); ch(80); ch(32);                    // " UP "
        chSInt(floor(upC.x * 1000.0 + 0.5)); ch(32);
        chSInt(floor(upC.y * 1000.0 + 0.5)); ch(32);
        chSInt(floor(upC.z * 1000.0 + 0.5));

        txtCur = vec2f(0.0, 2.0);
        ch(68); ch(32);                                    // "D "
        chUint(f32(gSimWhole)); ch(46);
        var fr: f32 = gSimFrac;
        for (var k: i32 = 0; k < 5; k++) {
            fr *= 10.0;
            var dg: f32 = floor(fr);
            ch(48 + i32(dg));
            fr -= dg;
        }
        ch(32); ch(32); ch(83); ch(73); ch(76); ch(32);    // "  SIL "
        chFixed(drawnDeg, 3); ch(47); chFixed(netDeg, 3);  // drawn / net
        ch(32); ch(32); ch(71); ch(78); ch(68); ch(32);    // "  GND "
        chFixed(max(gnd, 0.0), 1);                         // metres, 0 = miss

        color = mix(color, vec3f(1.0, 0.8, 0.3), clamp(txtAcc, 0.0, 1.0));
    }

    return color;
}

fn mainImage(fragColor: ptr<function, vec4f>, fragCoord: vec2f) {
    var uv: vec2f = fragCoord / iResolution.xy;
    var aspect: f32 = iResolution.x / iResolution.y;

    var color: vec3f = textureSampleLevel(iChannel0, iChannel0Sampler, uv, 0.0).rgb;
    color = drawHUD(color, uv, aspect);

    *fragColor = vec4f(color, 1.0);
}