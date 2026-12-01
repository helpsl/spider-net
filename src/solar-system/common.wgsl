// ================= COMMON =================

// Texel x of a buffer's state row (row 0). The name is the GLSL version's,
// whose helpers forced full precision on mobile drivers; WGSL's f32 always is.
fn fetchHP(ch: texture_2d<f32>, x: i32) -> vec4f { return textureLoad(ch, vec2i(x, 0), 0); }

// GLSL's mod: floored, so the result takes the divisor's sign (WGSL's % truncates).
fn modF(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn modV2(x: vec2f, y: f32) -> vec2f { return x - y * floor(x / y); }
fn modV3(x: vec3f, y: f32) -> vec3f { return x - y * floor(x / y); }

// ================= CONFIG =================
// Everything meant to be adjusted, and the only place any of it is defined --
// the passes below carry no defaults of their own. The star table's own
// parameters sit with the table, in Buffer B.

// ---- Quality and cost ----
// How much real catalogue compiles in; the procedural field covers the rest.
// Every tier clears the ~12 KB a driver may refuse to bind a const array past.
//   0  mag <= 3.4    260 stars    1.7 KB   completes the common asterisms
//   1  mag <= 4.0    523 stars    2.9 KB
//   2  mag <= 4.5    925 stars    5.5 KB
//   3  mag <= 5.0   1637 stars   10.1 KB
#ifndef STAR_QUALITY
#define STAR_QUALITY 3
#endif
#ifndef STAR_FIELD
#define STAR_FIELD   1              // 0 drops the procedural faint field and
                                    // the Milky Way band with it
#endif

const STEPS_PRIMARY: i32 = 12;      // atmosphere march steps; the single biggest
                                    // cost on a planet surface
const DOT_PX: f32 = 1.5;            // below this projected radius a body is a
                                    // dot, with no intersection test
const SCATTER_PX: f32 = 6.0;        // below this its atmosphere is an analytic
                                    // tint rather than a march
const BODY_GLARE_REACH: f32 = 0.35;    // rad past the limb; the CAP on the
                                       // brightness-scaled reject cone (see
                                       // bodyConeAng). Too small clips the
                                       // brightest bodies' halos.
const BODY_CULL_LEVEL: f32 = 1.0e-4;   // Buffer A drops a body dimmer than this
                                       // everywhere. 1.2/255 after tonemap.

// ---- Saturn's rings ----
// Real boundaries, in body radii against this shader's Saturn radius.
const RING_C0: f32 = 1.2872;      // C inner, 74,658 km
const RING_B0: f32 = 1.5862;      // B inner, 92,000 km
const RING_CAS0: f32 = 2.0272;    // Cassini inner, 117,580 km
const RING_CAS1: f32 = 2.1064;    // Cassini outer, 122,170 km
const RING_A1: f32 = 2.3582;      // A outer, 136,775 km
const RING_TAU_C: f32 = 0.10; const RING_TAU_B: f32 = 1.20;
const RING_TAU_D: f32 = 0.08; const RING_TAU_A: f32 = 0.50;
const RING_EDGE: f32 = 0.004;     // ~230 km softening; real edges are sharp but
                                  // alias on a plane seen this obliquely
const RING_COL: vec3f = vec3f(0.62, 0.58, 0.50);   // icy, faintly warm
const RING_SUN: f32 = 2.0;        // ring light scale; EXPOSURE would be the
                                  // physical choice, the 1.33x over it is a lift
// Two lobes because ring particles have both: back off regolith, forward by
// diffraction off dust. Which dominates depends on which side you view from.
const RING_P_BACK: f32 = 0.65;    // weight on the back lobe
const RING_G_BACK: f32 = 0.35;
const RING_G_FWD: f32 = 0.72;

// ---- Uranus's and Neptune's rings ----
// Narrow and dark where Saturn's are broad and bright: invisible from Earth,
// unmissable on arrival, which is what makes them worth a profile each now
// that the camera can get there. Real radii against this shader's body radii.
// Uranus: ten threads collapsed into four annuli -- the 6/5/4 group,
// alpha+beta, eta/gamma/delta, and epsilon. Each annulus carries its REAL
// half-width and optical depth; the renderer widens whatever is unresolved
// to the sampling footprint with tau x width conserved (see ringAnnulus), so
// these numbers must stay the physical ones -- authoring them wider or
// deeper multiplies the blocked light. Merged groups carry their summed
// equivalent widths at tau 1; epsilon keeps its own mean depth. Charcoal
// albedo ~0.05.
const URING_R_654: f32 = 1.690; const URING_HW_654: f32 = 1.0e-4; const URING_TAU_654: f32 = 1.0;
const URING_R_AB: f32 = 1.808; const URING_HW_AB: f32 = 1.0e-4; const URING_TAU_AB: f32 = 1.0;
const URING_R_EGD: f32 = 1.918; const URING_HW_EGD: f32 = 2.0e-4; const URING_TAU_EGD: f32 = 1.0;
const URING_R_EPS: f32 = 2.046; const URING_HW_EPS: f32 = 1.0e-3; const URING_TAU_EPS: f32 = 1.5;
const URING_A1: f32 = 2.052;                            // outer edge, for gates
const URING_COL: vec3f = vec3f(0.055, 0.055, 0.055);
// Neptune: Le Verrier and Adams, the two that clear tau 1e-3, at their real
// widths and depths. The Adams arcs (Liberte/Egalite/Fraternite, tau ~0.1
// over a tenth of the ring) are azimuthally averaged into its tau -- the
// profile machinery is radial. Galle/Lassell at tau ~1e-4 are left out.
// Dusty, faintly red.
const NRING_R_LEV: f32 = 2.217; const NRING_HW_LEV: f32 = 2.3e-3; const NRING_TAU_LEV: f32 = 0.003;
const NRING_R_ADA: f32 = 2.622; const NRING_HW_ADA: f32 = 7.0e-4; const NRING_TAU_ADA: f32 = 0.014;
const NRING_A1: f32 = 2.630;
const NRING_COL: vec3f = vec3f(0.07, 0.062, 0.056);
// Jupiter's ring is real but tau ~1e-6 of forward-scattered dust; even parked
// inside it there is nothing a backscatter profile can honestly show, so it is
// omitted rather than faked.

// ---- Solar corona ----
// Baumbach-Allen K+F corona, drawn outside the limb. Anchored against the
// full moon, not the disc: the disc's stored radiance is tonemap-capped far
// under its true ratio to the moon, so the real corona/disc ratio would sink
// the corona below the stars -- CORONA_LEVEL is the real ~1.6x full-moon
// surface brightness under the same EXPOSURE anchor. Surface brightness is
// distance-invariant, so no irradiance factor. Invisible next to daylight
// glare, as it should be; it surfaces at totality or heavy extinction. Drawn
// round: streamer flattening moves with the solar cycle, and a static
// ellipse would be fake precision.
const CORONA_LEVEL: f32 = 0.28;    // scene radiance at the limb
const CORONA_REACH: f32 = 6.0;     // solar radii; ~1e-4 of the limb level there

// ---- Asteroid belt sprites ----
// OFF by default because the honest belt is empty space: >km rocks sit
// ~0.4 AU apart, and the belt's dust is already the zodiacal light. The
// define offers the alternative -- a procedural rock field at ~1000x the
// real density, a labelled perceptual deviation in the moon illusion's
// class. The named asteroids are real bodies either way.
// Perf bisect switch, for reading the frame rate against one subsystem at a
// time on the device that actually shows the dip -- desktop GPUs absorb the
// occupancy pressure that defines the mobile budget, so they cannot answer
// this. 0 compiles everything in, identically to not having the switch.
//   1 = mute the per-body walks (Buffer B's intersect walk, Buffer C's sprites)
//   2 = mute the atmosphere march and tint (Buffer D)
//   3 = mute surface extras: giant bands, GRS, moon and ring shadows (Buffer D)
//   4 = mute glare halos only (Buffer C keeps the dots)
//   5 = mute Buffer C's sprite walk only (Buffer B keeps resolving, so the
//       ground still draws -- isolates the register cost the sprites added
//       to the star pass from everything else)
#ifndef PERF_MUTE
#define PERF_MUTE 0
#endif

#ifndef BELT_FIELD
#define BELT_FIELD 0
#endif
const BELT_CELL: f32 = 2.0e9;      // one rock per cell, ~0.013 AU
const BELT_STEPS: i32 = 10;        // cells marched along the ray
const BELT_R0: f32 = 2.06; const BELT_R1: f32 = 3.27; // real radial extent, AU
const BELT_H: f32 = 0.25;          // vertical e-fold of the visibility window, AU
const BELT_COL: vec3f = vec3f(0.11, 0.105, 0.095);

// ---- Comet (1P/Halley) ----
// The nucleus is body IDX_HALLEY, an ordinary airless rock. The coma and two
// tails are analytic glows fed by Buffer A's TX_COMET state: the ion tail
// runs the anti-sunward line, the dust tail lags toward the negative of the
// orbital motion -- the real fan's curvature collapsed to a straight
// average. Activity follows the ~r^-4 sublimation law, saturating inside
// COMET_ACT_R and dormant far out. Lengths and widths in metres at full
// activity; levels judged by eye against the zodiacal light, like ZL_LEVEL.
const COMET_ACT_R: f32 = 2.2;        // AU; (ACT_R/r)^4 outside, 1 inside
const COMET_L_ION: f32 = 8.0e10;     // full-activity tail lengths
const COMET_L_DUST: f32 = 3.0e10;
const COMET_W0: f32 = 2.0e8;         // shared root width at the coma
const COMET_W_ION: f32 = 1.6e9;      // widths at the tail tips, full activity
const COMET_W_DUST: f32 = 5.0e9;     // the fan, azimuthally averaged
const COMET_W_COMA: f32 = 1.2e8;
const COMET_LEVEL: f32 = 4.0e-4;
const COMET_COL_ION: vec3f = vec3f(0.35, 0.55, 1.00);  // CO+ blue
const COMET_COL_DUST: vec3f = vec3f(1.00, 0.88, 0.72); // reflected sunlight

// ---- Lighting ----
const SUN_INTENSITY: f32 = 20.0;
// The camera's fixed exposure anchor: places 1 AU noon diffuse in the
// tonemap's identity window, whatever the albedo belongs to. Never measured
// and never fed back -- the bounded night gain below (ADAPT_STOPS) is
// feed-forward geometry, and daylight always renders at exactly this anchor.
const EXPOSURE: f32 = 1.5;
const ATMO_SCALE_HEIGHTS: f32 = 12.0;   // atmosphere top, in Rayleigh scale
                                        // heights; density is ~6e-6 of surface
// Skylight on the ground: the sky hemisphere lights what the direct sun
// cannot, tinted by the body's own scattering colour -- without it a surface
// goes pure black the instant the sun sets. Judged by eye; the ramp spans a
// few degrees of solar depression to well-risen. Atmospheric bodies only:
// airless regolith has no sky and stays black at night.
const SKY_AMB: f32 = 0.03;       // fraction of full sun, at high sun
const SKY_AMB_LO: f32 = -0.30;   // sin(sun elevation) where it reaches zero
const SKY_AMB_HI: f32 = 0.10;    // and where it saturates

// ---- Stars ----
// An ANGLE, not a pixel count, so a star holds the same fraction of the frame at
// any resolution. Sized against the DISPLAYED width, which the tonemap toe and
// gamma widen to ~1.5x the sigma.
const STAR_PSF: f32 = 0.000556;         // rad; 0.6 px at 1080p, ~1.1 displayed
const STAR_MAG0_PEAK: f32 = 0.9;    // magnitude 0 display level; a fixed camera
                                    // calibration, like EXPOSURE
const SUN_MIN_R: f32 = STAR_PSF * 1.5;        // point source past ~5.6 AU
const DOT_R: f32 = 1.0 / 1080.0;              // drawn radius of a body-dot
const DOT_MIN_LEVEL: f32 = 0.15;    // dot floor, planets
// Distance-independent, so it also bounds what Buffer A can cull: a body drawn
// at its floor is visible and cannot be dropped.
const DOT_MIN_MOON: f32 = 0.01;
const DOT_FULL_R: f32 = DOT_PX / 1080.0;      // radius for full dot brightness;
                                    // both angles, fixed at their 1080p value
// ---- Milky Way ----
// Galactic frame in the ecliptic J2000 coordinates the star tables use.
const MW_POLE: vec3f = vec3f(-0.86767, -0.00035, 0.49715);   // north galactic pole
const MW_CENTRE: vec3f = vec3f(-0.05469, -0.99371, -0.09776); // toward Sgr A*
// The faint field concentrates toward the plane, renormalised so the all-sky
// count stays the measured one; the unresolved light below the field draws as
// an analytic band, brighter toward the bulge. Levels judged by eye against
// the faintest resolved stars.
const MW_FIELD_K: f32 = 0.8;        // e^-k|sin b| field weighting, ~2:1 after cap
const MW_FIELD_NORM: f32 = 1.45;    // 1 / the weighting's all-sky mean
const MW_TIGHT: f32 = 24.0;         // band half-width ~10 deg in sin b
const MW_LEVEL: f32 = 0.015;
const MW_BULGE: f32 = 1.0;          // up to double toward the centre
const MW_COL: vec3f = vec3f(1.0, 0.93, 0.82);

// ---- Zodiacal light ----
// Sunlight off interplanetary dust: an ecliptic band rising steeply toward the
// sun -- the false dawn -- plus the gegenschein, the dust's opposition surge
// at the antisolar point. Fades with heliocentric distance via the local
// irradiance. Levels judged by eye against the Milky Way.
const ZL_LEVEL: f32 = 0.022;    // in-plane level at 90 deg elongation; the
                                // falloff exponent is pinned at 2.5 in
                                // zodiacalLight's rsqrt form, 11:1 over it
const ZL_GEG: f32 = 0.004;      // gegenschein peak over the local band
const ZL_COL: vec3f = vec3f(1.0, 0.97, 0.92);   // scattered sunlight, near-white

// ---- Moon illusion ----
// Perceptual, not physical: the flattened sky-dome makes a horizon moon or sun
// read 1.5-2x larger in life, and a screen's miniaturised context cannot
// re-create that percept, so this bakes it in. Drawn size only -- lighting,
// shadows and penumbrae stay true, and the sun and moon share one factor per
// direction, so an eclipse's overlap geometry is preserved. Keyed to the
// body's altitude over the LOCAL horizon, never camera pitch, so it cannot
// zoom mid-motion; it fades with the influence envelope, as the real illusion
// does without terrain, and applies to airless discs and the sun only -- an
// atmospheric disc would need its shell scaled through the march. 0 disables;
// the M key / crescent button toggles it at runtime, stored inverted in
// TX_HUD.w so a stale buffer defaults on.
const MOON_ILLUSION: f32 = 0.7;         // extra drawn size at the horizon
const MOON_ILLUSION_ALT: f32 = 0.15;    // decay in sin(altitude); ~25 deg reach

// ---- Night adaptation ----
// Feed-forward dark adaptation: gain rises as the analytic daylight estimate
// falls. Geometry only -- sun elevation over the local horizon, or occlusion
// aloft -- with no readback and no content feedback, so it cannot pump. Capped:
// +3 stops lifts the full moon to ~90% display while daylight stays at gain 1,
// where every calibration and tm_check contract is untouched. 0 disables; the
// N key / rays button toggles at runtime via TX_ADAPT, inverted like the
// illusion's flag so a stale buffer defaults on.
const ADAPT_STOPS: f32 = 3.0;
// ---- Automatic white balance ----
// Chromatic adaptation, the colour twin of the night adaptation above and
// built the same way: feed-forward and analytic, never by measuring the
// frame. The adapting illuminant comes from state Buffer A already resolves:
// the sun's transmittance to the camera (white in space, so the balance
// shuts itself off there) plus the enclosing sky's scatter tint. Luminance
// is preserved -- only chromaticity moves -- and the gain is clamped so deep
// twilight cannot invert into a wild opposing cast.
const LUMA_W: vec3f = vec3f(0.2126, 0.7152, 0.0722);   // Rec.709 luminance
const WB_ADAPT: f32 = 0.6;    // fraction of the cast neutralised; the eye's
                              // own chromatic adaptation is partial (~60-80%).
                              // 0 disables the effect for A/B comparison
const WB_SKY: f32 = 0.5;      // weight of the sky's scatter tint in the
                              // illuminant as direct sunlight extinguishes
const WB_FLOOR: f32 = 0.02;   // illuminant luminance where adaptation has
                              // fully faded: night has no illuminant to
                              // adapt to, and rod vision is not chromatic
const ADAPT_DARK_T: f32 = 10.0;     // seconds to adapt into darkness
const ADAPT_LIGHT_T: f32 = 1.0;     // seconds back to daylight

// ---- Glare ----
// Breaks the glare's radial symmetry, which otherwise bands into concentric
// arcs. Re-seeded every frame for the eye to integrate, so it needs ~40 fps.
const GLARE_BREAKUP: f32 = 0.029;    // uniform in [-1,1], RMS 0.577

// ---- Flight ----
const BASE_SPEED: f32 = 50000.0;
const BOOST_SPEED: f32 = 100000000000.0;
const EYE_HEIGHT: f32 = 2.0;
const MOUSE_SENS: f32 = 0.006;
const ALIGN_PITCH_TIME: f32 = 1.2;    // ship pitch settle on an align lock
const ALIGN_MIN_RATE: f32 = 0.09;     // rad/s floor; under the fp16 quantum the
                                      // align stalls 0.5 deg short of level

// ---- Time warp ----
// , and . step the simulation clock through these rates. The floor above 1x is
// 60x: the offset's finest stored lane is 82 ms of sim time, and a slower rate
// would accumulate under it and stall. The top tiers reach cometary
// timescales in seconds of real time.
const TIME_WARPS: array<f32, 7> = array<f32, 7>(1.0, 60.0, 3600.0, 86400.0, 604800.0,
                                                 2629800.0, 31557600.0);

// ---- Attract mode ----
// Polar about the body: theta from the sub-solar point (0 noon, 180 midnight),
// radius in body radii. Neighbouring phases share endpoints to stay C1 -- change
// one and change its neighbour.
const AP_TH_CRUISE: f32 = 150.0;     // approach as a crescent
const AP_TH_LIMB: f32 = 180.0;       // fully backlit
const AP_TH_LAND: f32 = 70.0;        // sun 20 deg above the horizon
const AP_TH_SURFACE: f32 = 55.0;     // drift sunward while grounded
const AP_R_CRUISE: f32 = 6.0;
const AP_R_LIMB: f32 = 3.2;          // the disc spans ~36 deg in a 53 deg frame
const AP_R_CLIMB: f32 = 3.0;
const AP_T_LIMB: f32 = 9.0;          // phase durations, seconds
const AP_T_DESCEND: f32 = 12.0;
const AP_T_SURFACE: f32 = 10.0;
const AP_T_CLIMB: f32 = 6.0;
const AP_T_CRUISE_MAX: f32 = 60.0;   // safety timeout; normally distance-gated
const ATTRACT_CRUISE_RATE: f32 = 1.2;      // fraction of remaining per second
const ATTRACT_CRUISE_MAX: f32 = 5.0e11;    // m/s; keeps the outer legs short
const ATTRACT_MOVE_RATE: f32 = 2.5;        // tracks the moving waypoint closely
const ATTRACT_TURN: f32 = 2.0;             // camera slew, per second
const AP_COMPOSE: f32 = 1.1;       // pitch = -90 + angR * this
const AP_MIN_TILT: f32 = 0.087;    // rad; floor so a distant body sits off centre
// Opening shot: the limb sweep crosses the sun's diameter in about one frame, so
// the backlit-rim moment gets its own phase. The bead starts this far inside the
// limb in sun radii and ends at 1, so the hold IS the sun setting behind it.
const SPAWN_SUN_BEAD: f32 = 0.35;    // ~28% of the disc showing
const AP_T_OPEN: f32 = 6.0;          // seconds

// ---- Tonemap (Uchimura) ----
const TM_P: f32 = 1.0;     // peak white
const TM_A: f32 = 1.0;     // linear-section slope
const TM_M: f32 = 0.22;    // toe end / linear start
const TM_L: f32 = 0.4;     // linear-section length
const TM_C: f32 = 1.33;    // toe curvature; this is what lifts a star's tails
const TM_B: f32 = 0.0;     // black offset
// Channel crosstalk ahead of the curve -- the transform's only path to white,
// since the max-component curve cannot change chromaticity. Real optics
// scatter blinding light achromatically; this is that, explicitly. The window
// is scene luminance, +3.2 to +5.2 stops over TM_M under the fixed EXPOSURE.
const TM_XTALK: f32 = 1.0;       // fully achromatic at the window's top
const TM_XTALK_LO: f32 = 2.0;    // scene luminance where crosstalk starts
const TM_XTALK_HI: f32 = 8.0;    // and where it reaches TM_XTALK

// ---- HUD layout ----
// Planet list: a vertical column down the left edge, Mercury at the top, centred
// on the frame. x is raw uv for the reason the button row below is; the pitch is
// in uv.y, which is already the aspect-corrected axis. The top is derived from
// the centre so the column stays centred if the pitch or the count changes.
// Slots map to bodies through PBTN_BODY below; not every body has a slot.
const PBTN_N: i32 = 14;
// Radius and pitch must keep the column clear of the info card's bottom edge
// (at its five-row tallest) and of the button row -- check both before
// growing either, or the count.
const PBTN_R: f32 = 0.017;
const PBTN_DY: f32 = 0.040;
const PBTN_Y0: f32 = 0.5 + 6.5 * PBTN_DY;    // (PBTN_N - 1) / 2 steps above centre
// Bottom-left row: align lock, target markers, flight path vector, moon
// illusion, night adaptation. x is raw uv
// so they stay put on a portrait frame; only the SPACING is aspect-corrected, so
// the gap matches the right rail at any shape.
const LBTN_X: f32 = 0.070; const LBTN_DX: f32 = 0.057; const BTN_ROW_Y: f32 = 0.0475;
// Speed slider, right edge. Its ends sit level with the outermost planet buttons
// so the two columns read as a pair, and it is centred by construction. The
// travel-to-value mapping is here rather than in either pass because Buffer A
// reads a click through it and Image draws through it -- separate copies drifted.
const SPD_X: f32 = 0.950; const SPD_W: f32 = 0.004;
const SPD_Y0: f32 = 0.5 - 6.5 * PBTN_DY; const SPD_Y1: f32 = 0.5 + 6.5 * PBTN_DY;
const SPD_PAD: f32 = 0.022;    // card margin; matches the button radius

fn speedFromY(uvy: f32) -> f32 { return clamp((uvy - SPD_Y0) / (SPD_Y1 - SPD_Y0), 0.0, 1.0); }
fn speedRailHit(uvPos: vec2f) -> bool { return uvPos.x > SPD_X - 0.03; }

// x is raw uv so these sit on the speed rail rather than tracking the edge.
const HUD_TOGGLE_C: vec2f = vec2f(0.95, 0.945);
const HUD_TOGGLE_R: f32 = 0.022;

// The planet column and the speed rail idle near-transparent and fade up as the
// cursor nears them. Shadertoy only moves iMouse.xy while a button is held, so
// here that tracks the last click, not true hover. The idle level stays legible
// on purpose: touch has no hover at all.
const HUD_IDLE_ALPHA: f32 = 0.25;
const HUD_HOVER_PAD: f32 = 0.10;     // uv distance over which it fades up

// Signed distance to an axis-aligned box, aspect-corrected so the falloff is
// round on screen rather than stretched with the frame.
fn hudBoxDist(p: vec2f, c: vec2f, halfExt: vec2f, aspect: f32) -> f32 {
    let d: vec2f = (abs(p - c) - halfExt) * vec2f(aspect, 1.0);
    return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}

fn hudHoverAlpha(cursor: vec2f, c: vec2f, halfExt: vec2f, aspect: f32) -> f32 {
    return mix(HUD_IDLE_ALPHA, 1.0,
               smoothstep(HUD_HOVER_PAD, 0.0, hudBoxDist(cursor, c, halfExt, aspect)));
}

// Panel extents, so the fade region cannot drift from what is drawn.
fn planetPanelHalf(aspect: f32) -> vec2f {
    return vec2f(PBTN_R / aspect, 6.5 * PBTN_DY + PBTN_R);
}
fn speedPanelHalf() -> vec2f {
    return vec2f(0.020, (SPD_Y1 - SPD_Y0) * 0.5 + SPD_PAD);
}
const TXT_EDGE: f32 = 0.5;     // font atlas value at the glyph outline
const TXT_AA: f32 = 0.06;      // half-width of the antialiased band
const TXT_W_BIG: f32 = 0.030; const TXT_H_BIG: f32 = 0.042;
const TXT_W_SMALL: f32 = 0.018; const TXT_H_SMALL: f32 = 0.026;
// Widest readout line: ">> ENCELADUS 1234567 M" -- 3 + 9 + 1 + 9. The card is
// cut to this, and the text scaled so it fits inside TXT_MAX_W of the frame.
const TXT_MAX_COLS: f32 = 23.0; const TXT_MAX_W: f32 = 0.30;
// Glyphs are aspect-corrected so they keep their shape, which makes a LINE wide
// in uv on a portrait frame. Below this aspect the whole block scales down --
// capping the width alone instead squashes the glyphs to a third of proportion.
const TXT_FIT_ASPECT: f32 = TXT_MAX_COLS * TXT_W_SMALL / TXT_MAX_W;

// ---- Constants ----
const pi: f32 = 3.14159265359;
// 0 = sun, then heliocentric bodies (planets, dwarfs, asteroids, the comet),
// then moons from FIRST_MOON up, grouped by primary inward-out. Every body is
// a flyable destination; the roster and its omissions are the README's
// contract. BODY_NAMES below is the authoritative index map.
const NUM_BODIES: i32 = 33;
const FIRST_MOON: i32 = 17;
const IDX_CERES: i32 = 9; const IDX_PLUTO: i32 = 10;
const IDX_HALLEY: i32 = 16;
const IDX_LUNA: i32 = 17; const IDX_TITAN: i32 = 26;

// ---- Geometry ----
fn raySphereIntersect(ro: vec3f, rd: vec3f, center: vec3f, radius: f32) -> vec2f {
    let oc: vec3f = ro - center;
    let b: f32 = dot(oc, rd);
    // Perpendicular-distance form; the usual discriminant cancels
    // catastrophically in fp32 at planetary distances.
    let qc: vec3f = oc - b * rd;
    var h: f32 = radius * radius - dot(qc, qc);
    if (h < 0.0) { return vec2f(-1.0); }
    h = sqrt(h);
    return vec2f(-b - h, -b + h);
}

// ---- Oblate spheroids ----
// The giants are visibly squashed -- Saturn by 10%. Convention: bodyRad is the
// EQUATORIAL radius and the pole is scaled by 1 - f, so the ellipsoid sits
// inside the sphere and every spherical bound (culls, gates, sprite sizes)
// stays conservative. k below is always 1 / (1 - f); k = 1 is exactly a sphere.
fn bodyOblate(i: i32) -> f32 {
    if (i == 5) { return 0.0649; } // Jupiter
    if (i == 6) { return 0.0980; } // Saturn
    if (i == 7) { return 0.0229; } // Uranus
    if (i == 8) { return 0.0171; } // Neptune
    if (i == 9) { return 0.0748; } // Ceres
    if (i == 11) { return 0.210; } // Vesta -- a spheroid stand-in for a
                                 // genuinely battered ellipsoid
    return 0.0;                  // Earth's 0.0034 stays under a pixel;
                                 // irregular bodies draw as mean spheres
}

// Stretch the polar component by k, mapping the spheroid to bodyRad's sphere.
fn oblScale(v: vec3f, axis: vec3f, k: f32) -> vec3f {
    return v + axis * (dot(axis, v) * (k - 1.0));
}

// Spherical-space radius of a point: its true altitude contours follow the
// squashed shape, which is also what the real atmosphere does.
fn oblLen(q: vec3f, axis: vec3f, k: f32) -> f32 { return length(oblScale(q, axis, k)); }

// raySphereIntersect against the spheroid: scale, renormalise, and keep the
// same perpendicular-distance form -- the plain quadratic cancels in fp32 at
// planetary distances just as badly here. t returns in TRUE ray units.
fn rayOblateIntersect(ro: vec3f, rd: vec3f, center: vec3f, radius: f32, axis: vec3f, k: f32) -> vec2f {
    let os: vec3f = oblScale(ro - center, axis, k);
    let ds: vec3f = oblScale(rd, axis, k);
    let il: f32 = inverseSqrt(dot(ds, ds));
    let du: vec3f = ds * il;
    let b: f32 = dot(os, du);
    let qc: vec3f = os - b * du;
    var h: f32 = radius * radius - dot(qc, qc);
    if (h < 0.0) { return vec2f(-1.0); }
    h = sqrt(h);
    return vec2f((-b - h) * il, (-b + h) * il);
}

// ---- Fixed-point base-1024 position (half-float-safe) ----
// The floating-origin scheme, in texel-storable form: the engine equivalent
// is 64-bit body/camera positions on the CPU with a camera-relative
// single-precision hand-off to the GPU, and this whole block collapses to a
// double-precision subtract there. Here the origin advances in exact integer
// digits so fp16/fp32 storage never rounds it.
const B: f32 = 1024.0;

struct FixedPos { d0: vec3f, d1: vec3f, d2: vec3f, d3: vec3f, f: vec3f, }

// d3 passes fp16's 2048 exact-integer limit at outer-system magnitudes, so it
// splits into parts that each stay an exact integer. Three axes of a 45-value
// hi digit cannot share one fp16 word (45^2 = 2025 is the most two can), so
// z's digit rides the fraction texel's spare lane. +-22 digits hold |pos| to
// ~2.4e13 m -- Eris's aphelion with headroom; the camera clamps at the
// ceiling.
fn d3_pack(d3: vec3f, hiZ: ptr<function, f32>) -> vec4f {
    let lo: vec3f = modV3(d3, B);
    let hi: vec3f = clamp(floor(d3 / B) + 22.0, vec3f(0.0), vec3f(44.0));
    *hiZ = hi.z;
    return vec4f(lo, hi.x + hi.y * 45.0);
}
fn d3_unpack(t: vec4f, hiZ: f32) -> vec3f {
    var hi: vec3f;
    hi.x = modF(t.w, 45.0);
    hi.y = floor(t.w / 45.0);
    hi.z = hiZ;
    return t.xyz + (hi - 22.0) * B;
}

fn fp_fromWorld(p: vec3f) -> FixedPos {
    let f: vec3f = fract(p);
    var ip: vec3f = floor(p);
    let d0: vec3f = modV3(ip, B); ip = floor(ip / B);
    let d1: vec3f = modV3(ip, B); ip = floor(ip / B);
    let d2: vec3f = modV3(ip, B); ip = floor(ip / B);
    let d3: vec3f = ip;
    return FixedPos(d0, d1, d2, d3, f);
}

fn fp_add(a: FixedPos, delta: vec3f) -> FixedPos {
    let df: vec3f = fract(delta);
    let di: vec3f = floor(delta);

    var f: vec3f = a.f + df;
    var c: vec3f = floor(f);
    f = fract(f);

    var d0: vec3f = a.d0 + modV3(di, B) + c;
    c = floor(d0 / B) + floor(di / B);
    d0 = modV3(d0, B);

    var d1: vec3f = a.d1 + modV3(c, B);
    c = floor(d1 / B) + floor(c / B);
    d1 = modV3(d1, B);

    var d2: vec3f = a.d2 + modV3(c, B);
    c = floor(d2 / B) + floor(c / B);
    d2 = modV3(d2, B);

    let d3: vec3f = a.d3 + c;

    d0 = clamp(d0, vec3f(0.0), vec3f(B - 0.001));
    d1 = clamp(d1, vec3f(0.0), vec3f(B - 0.001));
    d2 = clamp(d2, vec3f(0.0), vec3f(B - 0.001));

    return FixedPos(d0, d1, d2, d3, f);
}

fn fp_relTo(cam: FixedPos, q: FixedPos) -> vec3f {
    return ((q.d3 - cam.d3) * B * B * B)
         + ((q.d2 - cam.d2) * B * B)
         + ((q.d1 - cam.d1) * B)
         + (q.d0 - cam.d0)
         + (q.f - cam.f);
}

// ---- State buffer texel layout ----
// Fixed-size first, then everything scaling with NUM_BODIES, so adding a body
// extends the tail instead of running over the next allocation.
const TX_CAM_INT: i32 = 5;   // camLocal integer part, .w = rebase count
const TX_CAM_FRAC: i32 = 6;  // camLocal fraction
const TX_ORIENT: i32 = 7;    // split yaw (see orientPack), pitch in .z
const TX_NAV: i32 = 8;       // targetPlanet, speedFactor
const TX_UP: i32 = 9;        // smoothed up vector; w the TX_NEAR distance ratio
const TX_HUD: i32 = 10;      // alignMode, nearestBody, influence; w is
                             // the moon illusion's off flag (inverted)
const TX_LOCK: i32 = 11;     // lockState, prev align-input active, hudOn, prev hud-input active
const TX_VEL: i32 = 12;      // FPV screen-space offset (pre-divided by vz), .w = speed (0 = hidden)
const TX_INFO: i32 = 13;     // log-packed: .xy altitude, .zw speed
const TX_ATTRACT: i32 = 14;  // active, phase timer, tour index, phase
const TX_MOUSE: i32 = 15;    // previous-frame mouse, split (see mousePack)
const TX_INFO2: i32 = 16;    // target distance, then fpvOn and its latch
// Stored rather than rebuilt from TX_UP: buildFrame's azimuth axis comes from up
// alone, bears no relation to heading, and jumps at the 0.98 reference switch.
const TX_BASEFWD: i32 = 17;  // base forward in .xyz, align-settle timer in .w
const TX_SUNTRANS: i32 = 18; // extinction sun -> camera; w holds the
                             // night-adaptation gain, log2 stops

// Comet per-frame state: TX_COMET0 the anti-sunward ion-tail direction with
// the activity scalar in w; TX_COMET1 the dust-tail direction (lagged toward
// the negative of the orbital motion) with the ray-reject cosine in w, 2.0
// when the comet is dormant or culled -- the TX_BDIR convention.
const TX_COMET0: i32 = 19;
const TX_COMET1: i32 = 20;
// The nearest body's silhouette, pre-resolved for the grazing-ray safety net:
// xyz its direction in its own oblate frame, w its scaled angular radius as a
// versine (see CONE_VERS_SCALE), shrunk by CONE_DIR_ERR. The
// true-distance/scaled-distance ratio rides TX_UP.w.
// Silhouette and cone half-angles ride their texel as a scaled VERSINE,
// 1 - cos(theta), never as a raw sine or cosine. Half-float steps by 2^-11
// against 1.0, so a cosine loses 6% of a 3 deg silhouette and collapses
// entirely past 14 deg, while a sine saturates to 1.0 at the horizon and
// hands the net the whole hemisphere. The versine is small where the angle is
// small and order-1 where it is large, so relative precision holds at both
// ends; the scale lifts the small end clear of fp16's 6.1e-5 subnormal floor,
// which a bare versine crosses below ~0.65 deg.
const CONE_VERS_SCALE: f32 = 1024.0;
// Store and test through this pair, never by hand: the two sides have to agree
// about the encoding, and a cone written as a cosine reads as a cone that
// admits nothing.
// Visibility-record kinds and packing; the layout is Buffer B's output
// contract. Depth takes THREE lanes: the split log's fraction alone holds
// 0.034% in half-float, and 0.034% of a limb distance moves the shading
// point kilometres -- over a display level at the terminator. Splitting the
// fraction base-1024 (the integer lane is fp16-exact) leaves 3e-7. Body id
// and kind share the fourth lane as small exact integers.
const VIS_SKY: f32 = 0.0; const VIS_BODY: f32 = 1.0; const VIS_SUN: f32 = 2.0; const VIS_NET: f32 = 3.0;
fn visPackDepth(x: f32) -> vec3f {
    let l: f32 = log2(x + 1.0); let i: f32 = floor(l); let f: f32 = (l - i) * 1024.0;
    return vec3f(i, floor(f), f - floor(f));
}
fn visUnpackDepth(t: vec3f) -> f32 {
    return exp2(t.x + (t.y + t.z) * (1.0 / 1024.0)) - 1.0;
}
fn visPackTag(id: f32, kind: f32) -> f32 { return (id + 1.0) + 64.0 * kind; }
fn visTagKind(tag: f32) -> f32 { return floor(tag * (1.0 / 64.0)); }
fn visTagId(tag: f32) -> f32   { return tag - 64.0 * visTagKind(tag) - 1.0; }
// Sky is kind 0 with id -1, so its tag is exactly 0: "covered" is tag >= 63.5.
// coneHas dots the ray against an fp16-stored axis whose length lands at
// 1 +- ~3e-4, and that error adds straight onto the versine. The pad absorbs
// the worst case: cull cones only widen, where an unpadded faint cone
// (versine ~1e-4) can round into admitting nothing and the body silently
// vanishes. Occluding cones must NOT take it; they normalize instead.
const CONE_LEN_PAD: f32 = 5.0e-4 * CONE_VERS_SCALE;
fn conePack(ang: f32) -> f32  { return (1.0 - cos(min(ang, pi))) * CONE_VERS_SCALE
                                    + CONE_LEN_PAD; }
fn coneHas(c: vec4f, rd: vec3f) -> bool {
    return dot(rd, c.xyz) > 1.0 - c.w * (1.0 / CONE_VERS_SCALE);
}
const CONE_CULLED: f32 = -1.0;    // negative versine: the test needs
                                  // dot > 1 + 1/SCALE, beyond even an
                                  // fp16 axis rounding high -- fp16-exact
// A stored direction is a unit vector in half-float, so its components carry
// 2^-11 and the axis it describes lands up to ~0.02 deg from the true one. The
// near silhouette is pulled in by that much before it is written, because the
// net paints unlit depth: claiming sky outside the drawn limb is a black rim,
// while falling a hairline short only leaves the case the net already misses.
const CONE_DIR_ERR: f32 = 6.0e-4;    // rad
const TX_NEAR: i32 = 21;
// xyz: indices of atmosphere bodies currently resolved past DOT_PX, -1 pads
// -- three at once is already contrived. w free.
const TX_ATMOA: i32 = 22;
// System cluster cones, one per heliocentric body: its direction with a
// reject bound wide enough for the primary and every ACTIVE moon's own cone.
// The per-pixel loop dismisses a whole planet system on one texel and a dot
// -- the visibility floors keep most of the roster alive, so a flat per-body
// scan pays for the full roster at every pixel. Unsatisfiable (2.0) when
// nothing in the system survives the cull; opens to the whole sky from
// inside the system, where members genuinely surround the camera.
const NUM_CLUST: i32 = FIRST_MOON - 1;
const TX_CLUST0: i32 = 23;

// ---- per-body blocks, in NUM_BODIES order ----
// Glare visibility, four bodies to a texel: body i at TX_GLARE0 + i/4, component
// i%4. View-independent, so Buffer A resolves it once instead of an
// O(NUM_BODIES^2) acos loop per pixel.
const NUM_GLARE: i32 = (NUM_BODIES + 3) / 4;
const TX_GLARE0: i32 = TX_CLUST0 + NUM_CLUST;
const TX_BODY0: i32 = TX_GLARE0 + NUM_GLARE;     // pxSize, irr, angR, phase
// Direction plus reject bound -- the ONLY thing the per-pixel loop needs to
// dismiss a body, one fetch and a dot instead of decoding a position it is about
// to discard. Buffer A parks an unsatisfiable 2.0 in .w to cull a body outright,
// since dot(rd, dir) never exceeds 1.
const TX_BDIR0: i32 = TX_BODY0 + NUM_BODIES;
const TX_TINT0: i32 = TX_BDIR0 + NUM_BODIES;     // see bodyDotTint; w the
                                                 // body's moon-illusion drawn-
                                                 // size factor, screen-constant
                                                 // so it resolves once here
const TX_SURF0: i32 = TX_TINT0 + NUM_BODIES;     // see bodySurfTint; w packs
                                                 // the transiting-moon
                                                 // indices, see moonShadow
// Atmosphere: (betaR * BETA_SCALE, hR) and (betaM * BETA_SCALE, hM). Scaled
// because the raw coefficients run 1e-6 to 3e-5 -- SUBNORMAL in fp16, below the
// 6.1e-5 smallest normal, and a mobile driver may flush those to zero and take
// the atmosphere with them. They need range, not mantissa, hence a scale rather
// than a two-word split.
const BETA_SCALE: f32 = 1.0e6;
const TX_ATMO0: i32 = TX_SURF0 + NUM_BODIES;
const TX_ATMO1: i32 = TX_ATMO0 + NUM_BODIES;
const BODY_TEX0: i32 = TX_ATMO1 + NUM_BODIES;
// Warp offset days: x whole (0..2047), y,z fraction in base-1024 lanes, w a
// base-2048 high word on x -- all fp16-exact in storage. The cap lives in the
// warp block; phaseTurns' day-boundary residual grows with the offset,
// staying sub-degree on the fastest moons at the far end.
const TX_TIME: i32 = BODY_TEX0 + NUM_BODIES * 3;
const TX_TIME2: i32 = TX_TIME + 1;     // x warp index, yzw key latches
const TX_ADAPT: i32 = TX_TIME2 + 1;    // x night-adaptation off flag (inverted,
                                       // so stale buffers default on), y latch,
                                       // z the GRS spin angle in turns,
                                       // w the asteroid-belt window factor
// Per body: spin axis in xyz, 1/(1-f) in w. Constants, but reading them beats
// re-deriving: with a dynamic body index the bodyPole/bodyOblate chains cannot
// fold, and they were running per pixel in four renderer functions.
const TX_DBG: i32 = TX_ADAPT + 1;      // x debug-readout on (V key), y its latch
const TX_POLE0: i32 = TX_DBG + 1;
// Host constraint: Buffer A stores state on row 0, so the canvas must be at
// least TX_LAST + 1 px wide. The engine's uniform buffers have no such tie.
const TX_LAST: i32 = TX_POLE0 + NUM_BODIES - 1;

// Buffer A's validity magic, derived from the layout so any change that
// moves the table re-keys it: a live recompile over an old-layout buffer
// then fails validation and respawns instead of decoding the wrong texels.
// A reshuffle that preserves TX_LAST must change the base constant.
// Host adapter: the engine initialises state explicitly and drops the magic.
const STATE_MAGIC: f32 = 1000.0 + f32(TX_LAST);

// ---- fp16-safe packing ----
// Split into integer plus fraction: fp16's step is ~4.9e-4 RELATIVE, and each of
// these is a small delta riding on a large value.

// Yaw quantises to 1.95e-3 rad near pi -- two pixels, coarser than one frame of
// a slow pan, which stalls it. Scaling first gives ~2e-6 rad.
const YAW_SCALE: f32 = 256.0;
// Pitch rides the same split as yaw, across the two lanes that were spare.
// Held raw it quantised to 4.9e-4 rad -- 0.7 px of camera pointing at 1440p,
// static and invisible on its own, but it snaps between lattice values as the
// view turns. Scaled first it holds 1.9e-6.
fn orientPack(yaw: f32, pitch: f32) -> vec4f {
    let ys: f32 = yaw * YAW_SCALE; let yi: f32 = floor(ys);
    let ps: f32 = pitch * YAW_SCALE; let pf: f32 = floor(ps);
    return vec4f(yi, ys - yi, pf, ps - pf);
}
fn orientYaw(t: vec4f) -> f32 { return (t.x + t.y) / YAW_SCALE; }
fn orientPitch(t: vec4f) -> f32 { return (t.z + t.w) / YAW_SCALE; }

// Pixel coordinates pass fp16's 2048 exact-integer limit at 1440p and quantise
// to 2px, injecting 0.7 deg per frame into the look delta -- which random-walks,
// since prevMouse is rewritten every frame. 64 holds 0.03px.
const MOUSE_SPLIT: f32 = 64.0;
fn mousePack(m: vec2f) -> vec4f   { let i: vec2f = floor(m / MOUSE_SPLIT); return vec4f(i, m - i * MOUSE_SPLIT); }
fn mouseUnpack(t: vec4f) -> vec2f { return t.xy * MOUSE_SPLIT + t.zw; }

// Magnitudes reach 1e12, past fp16's 65504 ceiling, so these store as logs -- but
// a log makes the relative step absolute, and decoded error would reach 2.2%.
// Splitting holds 0.03%, which the readout's four figures assume. Display only.
fn logPack(x: f32) -> vec2f   { let l: f32 = log2(x + 1.0); let i: f32 = floor(l); return vec2f(i, l - i); }
fn logUnpack(t: vec2f) -> f32  { return exp2(t.x + t.y) - 1.0; }

// ---- Solar system ----
const REBASE_DIST: f32 = 1024.0;

// ---- Real ephemeris (Keplerian elements, epoch J2000.0) ----
// Elements and secular rates from Paul Schlyter's "How to compute planetary
// positions". Good to a few arcminutes for centuries either side of J2000.
const AU_M: f32 = 149597870700.0;
const SUN_ANG_R_1AU: f32 = 4.6504e-3;    // sets every penumbra width

// Simulation clock: wall-clock plus the warp offset carried in TX_TIME. Held
// SPLIT -- whole days and day fraction -- because their fp32 sum steps by 84 s
// at this magnitude, which judders anything fast (Io, the GRS spin) at the
// mid warps. Slow consumers may take simDays(); fast ones feed both parts to
// phaseTurns, where the fraction keeps its full resolution. Every pass calls
// simClockSet before its first ephemeris use.
var<private> gSimWhole: f32 = 0.0; // integer-valued days since J2000
var<private> gSimFrac: f32 = 0.0; // [0, 1)

fn timeOffsetDays(t: vec4f) -> f32 {   // TX_TIME parts; layout at the texel index
    return t.w * 2048.0 + t.x + (t.y + t.z * (1.0 / 1024.0)) * (1.0 / 1024.0);
}

fn simClockSet(t: vec4f) {
    // Host adapter: iDate is LOCAL, and Shadertoy has no UTC uniform, so this
    // carries the viewer's offset as error -- negligible at this scale. The
    // engine supplies real UTC and this becomes a plain epoch conversion. jdn is ~2.46e6, where fp32
    // steps by 0.25: the epoch comes off while the value is still an exact
    // integer; summed the other way round, time quantises to 6-hour steps.
    let y: f32 = iDate.x; let m: f32 = iDate.y; let day: f32 = iDate.z;
    let a: f32 = floor((14.0 - m) / 12.0);
    let yy: f32 = y + 4800.0 - a;
    let mm: f32 = m + 12.0 * a - 3.0;
    let jdn: f32 = day + floor((153.0 * mm + 2.0) / 5.0) + 365.0 * yy
                 + floor(yy / 4.0) - floor(yy / 100.0) + floor(yy / 400.0) - 32045.0;
    let f: f32 = 0.5 + iDate.w * (1.0 / 86400.0)          // jd is noon-based
               + (t.y + t.z * (1.0 / 1024.0)) * (1.0 / 1024.0);
    let c: f32 = floor(f);
    gSimWhole = (jdn - 2451545.0 - 1.0) + t.w * 2048.0 + t.x + c;
    gSimFrac  = f - c;
}

fn simDays() -> f32 { return gSimWhole + gSimFrac; }

// Phase in turns, whole days and fraction taken separately so neither loses
// digits to the other. Whole turns per day come off first, which collapses the
// magnitude for anything faster than once a day; the residual r * wholeDay
// error moves only at day boundaries and stays under 0.1 deg inside the
// TX_TIME cap.
fn phaseTurns(turnsPerDay: f32, wholeDay: f32, frac: f32) -> f32 {
    let r: f32 = turnsPerDay - floor(turnsPerDay + 0.5);
    return fract(r * wholeDay + turnsPerDay * frac);
}

// E - e*sin(E) = M by Newton-Raphson. E = M converges for gentle ellipses but
// can diverge near perihelion at high eccentricity; past 0.5 the seed
// switches to pi, the classical globally convergent choice for any e < 1.
fn solveKepler(M: f32, e: f32) -> f32 {
    var E: f32 = select(M, pi, (e > 0.5));
    for (var k: i32 = 0; k < 10; k++) { E -= (E - e * sin(E) - M) / (1.0 - e * cos(E)); }
    return E;
}

// Elements (radians, AU) -> heliocentric metres. X/Z span the ecliptic, Y is its
// north pole. Ecliptic (x, y, z) maps to world as (x, z, -y): the negation is
// load-bearing, since (x, z, y) transposes two axes and mirrors the system.
// Invisible while only planets are drawn -- but the star table shares this frame.
fn keplerToWorld(a: f32, e: f32, inc: f32, N: f32, w: f32, M: f32) -> vec3f {
    let E: f32 = solveKepler(M, e);
    let xv: f32 = a * (cos(E) - e);
    let yv: f32 = a * sqrt(1.0 - e * e) * sin(E);
    let v: f32 = atan2(yv, xv);
    let r: f32 = sqrt(xv * xv + yv * yv);

    let vw: f32 = v + w;
    let xh: f32 = r * (cos(N) * cos(vw) - sin(N) * sin(vw) * cos(inc));
    let zh: f32 = r * (sin(N) * cos(vw) + cos(N) * sin(vw) * cos(inc));
    let yh: f32 = r * (sin(vw) * sin(inc));
    return vec3f(xh, yh, -zh) * AU_M;
}

// The star table is authored in ecliptic, so this is where the frames meet.
fn worldToEcliptic(v: vec3f) -> vec3f { return vec3f(v.x, -v.z, v.y); }

// J2000 elements plus per-day secular rates (degrees, AU). Earth is separate.
// 1..8 are Schlyter's planet set; Pluto is Standish's mean-orbit row (rates
// converted from per-century, a ~250-year fit). The small bodies are JPL
// SBDB/Horizons osculating elements with the mean anomaly propagated to
// J2000 at the epoch's own mean motion and no other rates: exact at their
// epoch, best near the present, drifting arcminutes-per-decade as the
// giants perturb.
fn planetElements(i: i32, d: f32, a: ptr<function, f32>, e: ptr<function, f32>, inc: ptr<function, f32>, N: ptr<function, f32>, w: ptr<function, f32>, M: ptr<function, f32>) {
    if (i == 1) { // Mercury
        *a = 0.387098;                *e = 0.205635 + 5.59e-10 * d;
        *inc = 7.0047 + 5.00e-8 * d;  *N = 48.3313 + 3.24587e-5 * d;
        *w = 29.1241 + 1.01444e-5 * d; *M = 168.6562 + 4.0923344368 * d;
    } else if (i == 2) { // Venus
        *a = 0.723330;                 *e = 0.006773 - 1.302e-9 * d;
        *inc = 3.3946 + 2.75e-8 * d;   *N = 76.6799 + 2.46590e-5 * d;
        *w = 54.8910 + 1.38374e-5 * d; *M = 48.0052 + 1.6021302244 * d;
    } else if (i == 4) { // Mars
        *a = 1.523688;                 *e = 0.093405 + 2.516e-9 * d;
        *inc = 1.8497 - 1.78e-8 * d;    *N = 49.5574 + 2.11081e-5 * d;
        *w = 286.5016 + 2.92961e-5 * d; *M = 18.6021 + 0.5240207766 * d;
    } else if (i == 5) { // Jupiter
        *a = 5.20256;                  *e = 0.048498 + 4.469e-9 * d;
        *inc = 1.3030 - 1.557e-7 * d;   *N = 100.4542 + 2.76854e-5 * d;
        *w = 273.8777 + 1.64505e-5 * d; *M = 19.8950 + 0.0830853001 * d;
    } else if (i == 6) { // Saturn
        *a = 9.55475;                  *e = 0.055546 - 9.499e-9 * d;
        *inc = 2.4886 - 1.081e-7 * d;   *N = 113.6634 + 2.38980e-5 * d;
        *w = 339.3939 + 2.97661e-5 * d; *M = 316.9670 + 0.0334442282 * d;
    } else if (i == 7) { // Uranus
        *a = 19.18171 - 1.55e-8 * d;    *e = 0.047318 + 7.45e-9 * d;
        *inc = 0.7733 + 1.9e-8 * d;     *N = 74.0005 + 1.3978e-5 * d;
        *w = 96.6612 + 3.0565e-5 * d;   *M = 142.5905 + 0.011725806 * d;
    } else if (i == 8) { // Neptune
        *a = 30.05826 + 3.313e-8 * d;   *e = 0.008606 + 2.15e-9 * d;
        *inc = 1.7700 - 2.55e-7 * d;    *N = 131.7806 + 3.0173e-5 * d;
        *w = 272.8461 - 6.027e-6 * d;   *M = 260.2471 + 0.005995147 * d;
    } else if (i == 9) { // Ceres
        *a = 2.7655526;                 *e = 0.0796923;
        *inc = 10.58803;                *N = 80.24863;
        *w = 73.29421;                  *M = 5.20272 + 0.21430445 * d;
    } else if (i == 10) { // Pluto
        *a = 39.4816868 - 2.106e-8 * d; *e = 0.2488077 + 1.77e-9 * d;
        *inc = 17.14175 + 8.42e-8 * d;  *N = 110.30347 - 2.839e-7 * d;
        *w = 113.76329 - 7.219e-7 * d;  *M = 14.86205 + 0.0039765773 * d;
    } else if (i == 11) { // Vesta
        *a = 2.3613660;                 *e = 0.0902037;
        *inc = 7.14393;                 *N = 103.70129;
        *w = 151.46865;                 *M = 338.57907 + 0.27161836 * d;
    } else if (i == 12) { // Pallas
        *a = 2.7695590;                 *e = 0.2307001;
        *inc = 34.93279;                *N = 172.88662;
        *w = 310.96992;                 *M = 349.52137 + 0.21383960 * d;
    } else if (i == 13) { // Eris
        *a = 67.9339469;                *e = 0.4382385;
        *inc = 43.92583;                *N = 36.00477;
        *w = 150.79492;                 *M = 194.77836 + 0.00176025 * d;
    } else if (i == 14) { // Makemake
        *a = 45.5709332;                *e = 0.1588890;
        *inc = 29.02786;                *N = 79.29483;
        *w = 297.09227;                 *M = 139.00322 + 0.00320385 * d;
    } else if (i == 15) { // Haumea
        *a = 43.0602902;                *e = 0.1944430;
        *inc = 28.20847;                *N = 121.78606;
        *w = 240.69055;                 *M = 189.53108 + 0.00348810 * d;
    } else { // 1P/Halley (i == IDX_HALLEY)
        // Retrograde (i > 90). The mean anomaly is anchored to the PREDICTED
        // 2061-07-28 perihelion: two-body motion cannot honour the observed
        // 1986 return as well, and only the future is reachable by warp.
        *a = 17.9215074;                *e = 0.9672702;
        *inc = 162.19604;               *N = 59.50787;
        *w = 112.44962;                 *M = 67.84301 + 0.01299099 * d;
    }
}

// Seed only: the azimuth axis comes from `up` alone and jumps at the 0.98
// reference switch. Live orientation goes through baseFrame.
fn buildFrame(up: vec3f, bx: ptr<function, vec3f>, bz: ptr<function, vec3f>) {
    let refAxis: vec3f = select(vec3f(1,0,0), vec3f(0,0,1), (abs(dot(up, vec3f(0,0,1))) < 0.98));
    *bx = normalize(cross(up, refAxis));
    *bz = cross(*bx, up);
}

// North pole, world, unit. IAU WGCCRE 2015, converted from equatorial J2000
// offline. Separate from bodyDesc because the ephemeris below runs first.
fn bodyPole(i: i32) -> vec3f {
    if (i == 1) { return vec3f( 0.091378,  0.992467,  0.081600); } // obliquity  7.0
    if (i == 2) { return vec3f( 0.018691,  0.999766, -0.010873); } //            1.2
    if (i == 3) { return vec3f( 0.000000,  0.917482, -0.397777); } //           23.4
    if (i == 4) { return vec3f( 0.446151,  0.893235,  0.055508); } //           26.7
    if (i == 5) { return vec3f(-0.014599,  0.999252,  0.035818); } //            2.2
    if (i == 6) { return vec3f( 0.085479,  0.882520, -0.462442); } //           28.1
    if (i == 7) { return vec3f(-0.212000,  0.134363,  0.967989); } //           82.3
    if (i == 8) { return vec3f( 0.355883,  0.882731,  0.306810); } //           28.0
    if (i == 9) { return vec3f( 0.144103,  0.989153, -0.028484); } //            8.4
    // Pluto spins retrograde like Uranus; Charon's orbit rides this pole.
    if (i == 10) { return vec3f(-0.677968, -0.387766, -0.624498); } //          112.8
    if (i == 11) { return vec3f( 0.466283,  0.845447,  0.260382); } //           32.3
    // Pallas's pole is the roster's least certain, ~10 deg published spread.
    if (i == 12) { return vec3f( 0.837521, -0.264365, -0.478194); } //          105.3
    return vec3f(0.0, 1.0, 0.0);
}

fn moonPrimary(i: i32) -> i32 {
    if (i == IDX_LUNA) { return 3; }   // Moon
    if (i <= 19) { return 4; }         // Phobos, Deimos
    if (i <= 23) { return 5; }         // Io, Europa, Ganymede, Callisto
    if (i <= 27) { return 6; }         // Enceladus, Rhea, Titan, Iapetus
    if (i <= 30) { return 7; }         // Miranda, Titania, Oberon
    if (i == 31) { return 8; }         // Triton
    return IDX_PLUTO;                  // Charon
}

// Each primary's moons occupy one contiguous index range; empty is (1, 0).
// MUST mirror moonPrimary above -- the cluster walk iterates these.
fn moonFirst(c: i32) -> i32 {
    switch c {
        case 3: { return IDX_LUNA; }  case 4: { return 18; }  case 5: { return 20; }  case 6: { return 24; }
        case 7: { return 28; }        case 8: { return 31; }  case IDX_PLUTO: { return 32; }
        default: { return 1; }
    }
}
fn moonLast(c: i32) -> i32 {
    switch c {
        case 3: { return IDX_LUNA; }  case 4: { return 19; }  case 5: { return 23; }  case 6: { return 27; }
        case 7: { return 30; }        case 8: { return 31; }  case IDX_PLUTO: { return 32; }
        default: { return 0; }
    }
}

// Offset from the primary. Luna uses real elements, so its position and phase are
// right; its orbit is inclined to the ECLIPTIC, not Earth's equator, hence the
// separate path. The rest orbit within half a degree of their primary's equator
// at e < 0.01, so a circular orbit off the pole vector is good to a few hundred
// km. Their mean longitudes are NOT fitted -- that needs Lieske's E5 theory.
// Sizes, distances, periods and planes are real; orbital phase is not.
//
// Which makes the epoch free, and taking it recent buys precision: phaseTurns'
// r * wholeDay residual grows with days from here (budget at TX_TIME).
// Intra-day motion rides the fraction lane and is exact regardless.
const MOON_EPOCH: f32 = 9000.0;    // days since J2000, about 2024-08

fn moonOffset(i: i32) -> vec3f {
    if (i == IDX_LUNA) {
        let d: f32 = simDays(); // 13 deg/day at worst; 84 s steps are sub-pixel
        let N: f32 = 125.1228 - 0.0529538083 * d;
        let w: f32 = 318.0634 + 0.1643573223 * d;
        let M: f32 = 115.3654 + 13.0649929509 * d;
        return keplerToWorld(2.56660e-3, 0.054900, radians(5.1454),   // 60.27 Re
                             radians(modF(N, 360.0)), radians(modF(w, 360.0)),
                             radians(modF(M, 360.0)));
    }
    // Negative tpd is a retrograde orbit. The "primary's equator" rule bends
    // two truths: Triton's real orbit adds a ~23 deg tilt, and Iapetus rides
    // its Laplace plane ~15 deg off the equator.
    var a: f32; var tpd: f32; var ph: f32;
    if      (i == 18) { a = 9.37600e6;  tpd = 1.0 /  0.318910; ph = 0.41; }  // Phobos
    else if (i == 19) { a = 2.34632e7;  tpd = 1.0 /  1.262441; ph = 0.86; }  // Deimos
    else if (i == 20) { a = 4.21700e8;  tpd = 1.0 /  1.769138; ph = 0.28; }  // Io
    else if (i == 21) { a = 6.71034e8;  tpd = 1.0 /  3.551181; ph = 0.49; }  // Europa
    else if (i == 22) { a = 1.070412e9; tpd = 1.0 /  7.154553; ph = 0.77; }  // Ganymede
    else if (i == 23) { a = 1.882709e9; tpd = 1.0 / 16.689018; ph = 0.12; }  // Callisto
    else if (i == 24) { a = 2.37948e8;  tpd = 1.0 /  1.370218; ph = 0.55; }  // Enceladus
    else if (i == 25) { a = 5.27108e8;  tpd = 1.0 /  4.518212; ph = 0.19; }  // Rhea
    else if (i == 26) { a = 1.221870e9; tpd = 1.0 / 15.945000; ph = 0.63; }  // Titan
    else if (i == 27) { a = 3.56082e9;  tpd = 1.0 / 79.321500; ph = 0.94; }  // Iapetus
    else if (i == 28) { a = 1.29390e8;  tpd = 1.0 /  1.413479; ph = 0.07; }  // Miranda
    else if (i == 29) { a = 4.35910e8;  tpd = 1.0 /  8.705872; ph = 0.72; }  // Titania
    else if (i == 30) { a = 5.83520e8;  tpd = 1.0 / 13.463239; ph = 0.33; }  // Oberon
    else if (i == 31) { a = 3.54759e8;  tpd = -1.0 / 5.876854; ph = 0.58; }  // Triton
    else              { a = 1.95910e7;  tpd = 1.0 /  6.387230; ph = 0.21; }  // Charon,
                                       // about Pluto's centre; the real pair's
                                       // barycentric wobble is not carried
    var u: vec3f; var v: vec3f; buildFrame(bodyPole(moonPrimary(i)), &u, &v);
    let th: f32 = 2.0 * pi * (phaseTurns(tpd, gSimWhole - MOON_EPOCH, gSimFrac) + ph);
    return (cos(th) * u + sin(th) * v) * a;
}

fn primaryPos(i: i32) -> vec3f {
    if (i == 0) { return vec3f(0.0); } // sun sits at the origin

    let d: f32 = simDays();
    if (i == 3) {
        // This set has no Earth orbit -- it gives the Sun's apparent geocentric
        // orbit. With N = i = 0 that is planar, and Earth is its negation.
        var e: f32 = 0.016709 - 1.151e-9 * d;
        var w: f32 = 282.9404 + 4.70935e-5 * d;
        var M: f32 = 356.0470 + 0.9856002585 * d;
        return -keplerToWorld(1.0, e, 0.0, 0.0, radians(w), radians(modF(M, 360.0)));
    }

    var a: f32; var e: f32; var inc: f32; var N: f32; var w: f32; var M: f32;
    planetElements(i, d, &a, &e, &inc, &N, &w, &M);
    return keplerToWorld(a, e, radians(inc), radians(N), radians(w), radians(modF(M, 360.0)));
}

// GLSL has no recursion, hence the split from primaryPos.
fn bodyPos(i: i32) -> vec3f {
    if (i < FIRST_MOON) { return primaryPos(i); }
    return primaryPos(moonPrimary(i)) + moonOffset(i);
}

// Equatorial radii (see bodyOblate's convention); irregular bodies carry
// their volumetric mean.
fn bodyRad(i: i32) -> f32 {
    if (i == 1) { return 2439000.0; }
    if (i == 2) { return 6051000.0; }
    if (i == 3) { return 6371000.0; }
    if (i == 4) { return 3389500.0; }
    if (i == 5) { return 69000000.0; }
    if (i == 6) { return 58000000.0; }
    if (i == 7) { return 25000000.0; }
    if (i == 8) { return 24000000.0; }
    if (i ==  9) { return 482100.0; } // Ceres
    if (i == 10) { return 1188300.0; } // Pluto
    if (i == 11) { return 282500.0; } // Vesta
    if (i == 12) { return 256000.0; } // Pallas
    if (i == 13) { return 1163000.0; } // Eris
    if (i == 14) { return 715000.0; } // Makemake
    if (i == 15) { return 797000.0; } // Haumea: mean sphere of a genuinely
                                     // triaxial, fast-spinning body
    if (i == 16) { return 5500.0; }  // 1P/Halley nucleus
    if (i == 17) { return 1737400.0; } // Moon
    if (i == 18) { return 11080.0; } // Phobos
    if (i == 19) { return 6270.0; }  // Deimos
    if (i == 20) { return 1821600.0; } // Io
    if (i == 21) { return 1560800.0; } // Europa
    if (i == 22) { return 2634100.0; } // Ganymede
    if (i == 23) { return 2410300.0; } // Callisto
    if (i == 24) { return 252100.0; } // Enceladus
    if (i == 25) { return 763800.0; } // Rhea
    if (i == 26) { return 2574700.0; } // Titan
    if (i == 27) { return 734500.0; } // Iapetus
    if (i == 28) { return 235800.0; } // Miranda
    if (i == 29) { return 788400.0; } // Titania
    if (i == 30) { return 761400.0; } // Oberon
    if (i == 31) { return 1353400.0; } // Triton
    if (i == 32) { return 606000.0; } // Charon
    return 696340000.0;
}

// ---- Body descriptions ----
// The material. Position comes from bodyPos, per-frame lighting from Buffer A.
struct BodyDesc {
    rGround: f32,
    rAtm: f32,
    col: vec3f,            // albedo of the visible surface -- the cloud deck
                           // on Venus and the giants
    hudCol: vec3f,         // HUD button tint
    betaR: vec3f, betaM: vec3f, // Rayleigh / Mie scattering coefficients
    hR: f32, hM: f32,      // Rayleigh / Mie scale heights
    hasAtmosphere: bool,
    spinAxis: vec3f,       // north pole, world, unit; see bodyPole
    ringOuter: f32,        // ring outer radius in body radii; 0 = none
}

// Cheap enough for the per-pixel loop gates, which the full bodyDesc chain is
// not. bodyDesc reads them, so one source. Pluto's ~1e-5 bar haze is below a
// visible-light pass and stays out.
fn bodyHasAtmosphere(i: i32) -> bool { return (i >= 2 && i <= 8) || i == IDX_TITAN; }
// The ringed bodies, as named constants.
const RING_BODY: i32 = 6;            // Saturn; also gates its ring SHADOW path
const RING_BODY_U: i32 = 7; const RING_BODY_N: i32 = 8;
fn bodyRingOuter(i: i32) -> f32 {
    if (i == RING_BODY)   { return RING_A1; }
    if (i == RING_BODY_U) { return URING_A1; }
    if (i == RING_BODY_N) { return NRING_A1; }
    return 0.0;
}

// Ozone. Only Earth carries a visible amount, so like RING_BODY it skips the
// texel plumbing. Absorption only, never scattered, and folded onto the
// Rayleigh profile rather than the real 25 km shell -- right Chappuis colours,
// slight over-absorption on ground-hugging paths. Values give the real
// vertical optical depth (0.010, 0.028, 0.001) over the 8 km scale height.
const OZONE_BODY: i32 = 3;
const BETA_O: vec3f = vec3f(1.2e-6, 3.5e-6, 0.16e-6);

// Multiple scattering, judged by eye: indirect light arrives with MS_SPREAD of
// the direct optical depth at MS_GAIN strength, normalised so thin paths are
// unchanged. This is what keeps twilight -- and its blue -- alive after the
// direct term is extinguished. MS_HORIZON softens the per-sample sun edge
// over a band ABOVE the local horizon, in sin(elevation): a band below it
// admitted only through-ground red light and turned twilight pink.
const MS_GAIN: f32 = 0.3;
const MS_SPREAD: f32 = 0.25;    // the march computes exp(-tau) as the wide
                                // lobe squared twice, exact only because
                                // this is 1/4
const MS_HORIZON: f32 = 0.05;

// Earth's ocean sun-glint: specular on the material, not geography -- the
// water fraction stands in for the map that does not exist here. Peaks cross
// into TM_XTALK and whiten, the sparkle path.
const GLINT_BODY: i32 = 3;
const GLINT_F0: f32 = 0.02;      // water's Fresnel at normal incidence
const GLINT_POW: f32 = 160.0;    // Blinn lobe ~ Cox-Munk slopes at a ~2 m/s
                                 // breeze: the glitter reads as a column
                                 // under the sun, not a horizon-long band
const GLINT_SEA: f32 = 0.71;     // ocean fraction of the surface

// ---- Render material ----
// What the renderer is allowed to know about a body's surface behaviour, as
// data: at the engine port these are the material constants bound with each
// draw, and the index-keyed authoring around them stops existing at GPU
// runtime. Render code branches on material fields, never on body indices;
// only the record loaders (loadBody and friends) and this function consult
// the authoring tables.
struct Material {
    hasAtmosphere: bool,   // Lambert + scattering shell; regolith otherwise
    ringOuter: f32,        // ring outer radius in body radii; 0 = none
    bands: vec3f,          // zonal bands: pitch, amplitude, polar hood; y = 0 none
    hasGRS: bool,
    hasGlint: bool,
    hasOzone: bool,
}

fn bodyMaterial(i: i32) -> Material {
    var m: Material;
    m.hasAtmosphere = bodyHasAtmosphere(i);
    m.ringOuter     = bodyRingOuter(i);
    if      (i == 5) { m.bands = vec3f(24.0, 0.45, 0.20); }  // Jupiter
    else if (i == 6) { m.bands = vec3f(16.0, 0.18, 0.10); }  // Saturn
    else if (i == 8) { m.bands = vec3f(10.0, 0.10, 0.0); }   // Neptune; Uranus is
                                                         // genuinely featureless
    else             { m.bands = vec3f(0.0); }
    m.hasGRS   = (i == 5);
    m.hasGlint = (i == GLINT_BODY);
    m.hasOzone = (i == OZONE_BODY);
    return m;
}

fn bodyDesc(i: i32) -> BodyDesc {
    var d: BodyDesc;
    d.rGround = bodyRad(i);
    d.hasAtmosphere = bodyHasAtmosphere(i);
    d.betaR = vec3f(0.0); d.betaM = vec3f(0.0);
    d.hR = 1.0; d.hM = 1.0;
    d.spinAxis = bodyPole(i); d.ringOuter = bodyRingOuter(i);
    if (i == 1) {          // Mercury
        d.col = vec3f(0.068, 0.065, 0.06); d.hudCol = vec3f(0.55, 0.53, 0.50);
    } else if (i == 2) {   // Venus
        // col is the cloud deck, as for the giants: the real atmosphere is ~30
        // optical depths and the solid surface is never seen, which a 12-step
        // single-scatter shell cannot carry. Albedo ~0.68, faintly yellow; the
        // thin shell above the deck keeps the limb and the twilight.
        d.col = vec3f(0.70, 0.67, 0.58);   d.hudCol = vec3f(0.85, 0.75, 0.55);
        d.betaR = vec3f(25.0e-6, 22.0e-6, 12.0e-6); d.betaM = vec3f(40.0e-6);
        d.hR = 15900.0; d.hM = 4000.0;
    } else if (i == 3) {   // Earth
        d.col = vec3f(0.04, 0.08, 0.06);   d.hudCol = vec3f(0.25, 0.45, 0.80);
        // Mie at maritime-clear; continental haze turns the all-ocean
        // surface milky at low sun.
        d.betaR = vec3f(5.8e-6, 13.5e-6, 33.1e-6);  d.betaM = vec3f(10.0e-6);
        d.hR = 8000.0;  d.hM = 1200.0;
    } else if (i == 4) {   // Mars
        d.col = vec3f(0.15, 0.05, 0.02);   d.hudCol = vec3f(0.80, 0.35, 0.15);
        // Suspended dust wearing the Rayleigh label; the slope is REVERSED on
        // purpose. Scattering goes as beta, so the day sky is butterscotch;
        // extinction hits red hardest, so the glow around a setting sun is
        // blue. Both as photographed. The real CO2 Rayleigh is ~1% of this.
        d.betaR = vec3f(23.0e-6, 13.5e-6, 5.0e-6);  d.betaM = vec3f(8.0e-6);
        d.hR = 11100.0; d.hM = 1600.0;
    } else if (i == 5) {   // Jupiter
        d.col = vec3f(0.45, 0.38, 0.32);   d.hudCol = vec3f(0.75, 0.62, 0.48);
        d.betaR = vec3f(10.0e-6, 9.0e-6, 8.0e-6);   d.betaM = vec3f(50.0e-6);
        d.hR = 27000.0; d.hM = 5000.0;
    } else if (i == 6) {   // Saturn
        d.col = vec3f(0.55, 0.50, 0.35);   d.hudCol = vec3f(0.85, 0.78, 0.55);
        d.betaR = vec3f(12.0e-6, 10.0e-6, 5.0e-6);  d.betaM = vec3f(40.0e-6);
        d.hR = 59000.0; d.hM = 8000.0;
    } else if (i == 7) {   // Uranus
        d.col = vec3f(0.3, 0.6, 0.7);      d.hudCol = vec3f(0.45, 0.75, 0.80);
        d.betaR = vec3f(2.0e-6, 15.0e-6, 25.0e-6);  d.betaM = vec3f(10.0e-6);
        d.hR = 27000.0; d.hM = 2000.0;
    } else if (i == 8) {   // Neptune
        d.col = vec3f(0.1, 0.25, 0.7);     d.hudCol = vec3f(0.25, 0.40, 0.85);
        d.betaR = vec3f(1.0e-6, 10.0e-6, 30.0e-6);  d.betaM = vec3f(8.0e-6);
        d.hR = 20000.0; d.hM = 2000.0;
    } else if (i == 9) {   // Ceres, carbonaceous dark
        d.col = vec3f(0.100, 0.095, 0.087); d.hudCol = vec3f(0.58, 0.56, 0.53);
    } else if (i == 10) {  // Pluto: tholin tan; the real surface swings 0.1-0.7
                           // (Cthulhu to Sputnik Planitia), this is the
                           // disc-integrated middle
        d.col = vec3f(0.60, 0.52, 0.42);   d.hudCol = vec3f(0.85, 0.74, 0.58);
    } else if (i == 11) {  // Vesta, bright basaltic regolith
        d.col = vec3f(0.40, 0.38, 0.34);   d.hudCol = vec3f(0.72, 0.69, 0.63);
    } else if (i == 12) {  // Pallas, B-type: dark with a faint blue lean
        d.col = vec3f(0.155, 0.160, 0.165); d.hudCol = vec3f(0.55, 0.58, 0.62);
    } else if (i == 13) {  // Eris, methane frost; albedo capped as
                           // Enceladus's is
        d.col = vec3f(0.93, 0.94, 0.95);    d.hudCol = vec3f(0.90, 0.92, 0.95);
    } else if (i == 14) {  // Makemake, methanic red-brown
        d.col = vec3f(0.82, 0.72, 0.60);    d.hudCol = vec3f(0.85, 0.74, 0.60);
    } else if (i == 15) {  // Haumea, crystalline ice
        d.col = vec3f(0.80, 0.80, 0.78);    d.hudCol = vec3f(0.82, 0.83, 0.83);
    } else if (i == 16) {  // Halley's nucleus, the darkest surface visited;
                           // coma and tails belong to the comet pass
        d.col = vec3f(0.045, 0.042, 0.038); d.hudCol = vec3f(0.55, 0.75, 0.85);
    } else if (i >= FIRST_MOON) {   // moons: airless bar Titan, so albedo and
                                    // radius do it
        d.spinAxis = bodyPole(moonPrimary(i));   // tidally locked
        if      (i == 17) { d.col = vec3f(0.115, 0.113, 0.106); } // Moon, warm grey;
                                                              // p_V ~0.12 at full
        else if (i == 18) { d.col = vec3f(0.075, 0.068, 0.060); } // Phobos
        else if (i == 19) { d.col = vec3f(0.078, 0.071, 0.063); } // Deimos
        else if (i == 20) { d.col = vec3f(0.62,  0.53,  0.30); }  // Io, sulphur
        else if (i == 21) { d.col = vec3f(0.62,  0.60,  0.55); }  // Europa, bright ice
        else if (i == 22) { d.col = vec3f(0.40,  0.36,  0.31); }  // Ganymede
        else if (i == 23) { d.col = vec3f(0.21,  0.19,  0.16); }  // Callisto, dark
        else if (i == 24) { d.col = vec3f(0.93,  0.95,  0.97); }  // Enceladus: the
                           // real geometric albedo passes unity, which a
                           // Lambert albedo cannot -- drawn at the ceiling
        else if (i == 25) { d.col = vec3f(0.72,  0.71,  0.68); }  // Rhea, aged ice
        else if (i == 26) { d.col = vec3f(0.45,  0.32,  0.16); }  // Titan, orange haze
        else if (i == 27) { d.col = vec3f(0.25,  0.23,  0.20); }  // Iapetus: the
                           // mean of the two-faced body -- the dichotomy needs
                           // body-fixed longitude shading nothing else pays for
        else if (i == 28) { d.col = vec3f(0.33,  0.33,  0.32); }  // Miranda
        else if (i == 29) { d.col = vec3f(0.36,  0.33,  0.30); }  // Titania
        else if (i == 30) { d.col = vec3f(0.32,  0.29,  0.26); }  // Oberon
        else if (i == 31) { d.col = vec3f(0.78,  0.74,  0.70); }  // Triton, pink ice
        else              { d.col = vec3f(0.38,  0.37,  0.35); }  // Charon
        d.hudCol = d.col;
        if (i == IDX_TITAN) {   // Titan: 1.5 bar of N2, 4.4x Earth's surface
                                // density
            d.betaR = vec3f(25.0e-6, 58.0e-6, 140.0e-6);
            // Tholin haze, optically thick as the real one is. This model
            // scatters but does not absorb, so the reddening that actually makes
            // Titan orange is carried by a wavelength-dependent Mie term.
            d.betaM = vec3f(160.0e-6, 110.0e-6, 45.0e-6);
            d.hR = 21000.0; d.hM = 18000.0;   // low gravity, and haze far above
        }
    } else {               // Sun -- emissive, rendered by its own path
        d.col = vec3f(1.0);                d.hudCol = vec3f(1.0, 0.9, 0.6);
    }
    d.rAtm = select(d.rGround, d.rGround + ATMO_SCALE_HEIGHTS * d.hR, d.hasAtmosphere);
    return d;
}

// Diffuse response less the cosine. Pixel-independent, so Buffer A resolves it
// and bodyShade becomes one multiply; per-pixel it cost 427 instructions.
fn bodySurfTint(i: i32, irr: f32) -> vec3f {
    if (i == 0) { return vec3f(0.0); }    // the sun is drawn by its own path
    return bodyDesc(i).col * irr * EXPOSURE;
}

// Disc-integrated Lambert phase, 1 at opposition, ~5e-4 at a thin crescent.
// Paired with the Lambert shading of the atmospheric bodies in bodyShade;
// a phase law that diverges from its surface law shows as a flux jump when a
// body drops to a sprite.
fn lambertPhase(cosA: f32) -> f32 {
    let a: f32 = acos(clamp(cosA, -1.0, 1.0));
    return (sin(a) + (pi - a) * cosA) / pi;
}

// Opposition surge: shadow-hiding and coherent backscatter brighten regolith
// sharply toward zero phase -- why a full moon is ~10x a quarter, not the
// smooth-sphere 2.6x. Multiplies lsPhase and bodyShade's per-pixel shade
// identically, so the sprite handoff stays matched. Geometric albedos are
// defined at zero phase, so the authored colours include the surge's peak.
const SURGE_K: f32 = 0.4;       // strength at zero phase
const SURGE_A: f32 = 0.0873;    // e-folding in phase angle, ~5 deg
fn oppositionSurge(cosA: f32) -> f32 {
    return 1.0 + SURGE_K * exp(-acos(clamp(cosA, -1.0, 1.0)) * (1.0 / SURGE_A));
}

// Disc-integrated Lommel-Seeliger phase, 1 at opposition before the surge;
// pairs with the regolith law in bodyShade for the airless bodies: sprite
// and resolved disc agree at the handoff because both apply oppositionSurge
// on top.
fn lsPhase(cosA: f32) -> f32 {
    let a: f32 = clamp(acos(clamp(cosA, -1.0, 1.0)), 1e-3, 3.0);
    return max(1.0 - sin(a * 0.5) * tan(a * 0.5) * log(1.0 / tan(a * 0.25)), 0.0);
}

// Zonal cloud bands -- the visible face of the atmosphere the scattering model
// wraps, so in scope where surface detail is not. Axisymmetric like the real
// ones, so latitude is the only input: bright equatorial zone, belts
// alternating outward, darker polar hood. Near-zero-mean about the authored
// albedo, which keeps the sprite handoff flux. Belts lose blue fastest and
// read brown against the cream zones. Per-body parameters come as material
// data (bodyMaterial's bands: pitch, amplitude, hood).
fn giantBands(bp: vec3f, sinLat: f32) -> vec3f {
    let lat: f32 = asin(clamp(sinLat, -1.0, 1.0));
    let s: f32 = cos(lat * bp.x) * bp.y * exp(-lat * lat * 2.0);
    return (1.0 + s * vec3f(0.35, 0.60, 0.85))
         * (1.0 - bp.z * smoothstep(0.80, 1.30, abs(lat)));
}

// The Great Red Spot -- an anticyclone in the same deck the bands draw, and the
// one longitudinal feature, which is what makes Jupiter's spin visible at all.
// The rate is real (System III); the meridian zero is not, because the spot's
// own longitude drifts ~2 deg/month in reality, so an absolute W would be fake
// precision. Sized to the modern, shrunken spot. Flux cost ~0.1%, under the
// sprite handoff's notice.
const GRS_TPD: f32 = 2.4181558;            // Jupiter spin, turns per day
const GRS_LON: f32 = 0.15;                 // spot longitude, turns, pinned
const GRS_LAT: f32 = -0.384;               // 22 S
const GRS_HALF: vec2f = vec2f(0.122, 0.079); // half-extents, rad, lon x lat
const GRS_TINT: vec3f = vec3f(1.06, 0.78, 0.55);

// The spin angle is resolved once in Buffer A and read back from TX_ADAPT.z:
// it was Buffer B's only clock consumer, and deriving it per pixel kept the
// whole calendar live in the renderer.
var<private> gGrsSpin: f32 = 0.0;
fn grsSpot(n: vec3f, axis: vec3f, sinLat: f32) -> vec3f {
    var u: vec3f; var v: vec3f; buildFrame(axis, &u, &v);
    let lon: f32 = atan2(dot(n, v), dot(n, u)) * (0.5 / pi);
    let dLon: f32 = (fract(lon - gGrsSpin - GRS_LON + 0.5) - 0.5) * 2.0 * pi;
    let lat: f32 = asin(clamp(sinLat, -1.0, 1.0));
    let d: vec2f = vec2f(dLon * cos(lat), lat - GRS_LAT) / GRS_HALF;
    return mix(vec3f(1.0), GRS_TINT, smoothstep(1.6, 0.6, dot(d, d)));
}

// Colour of an unresolved body. Pixel-independent, so Buffer A resolves it; per
// pixel it was 324 instructions on the hottest path in the renderer. The floor
// is a visibility hack, not radiometric -- see DOT_MIN_LEVEL.
fn bodyDotTint(i: i32, angR: f32, irr: f32) -> vec3f {
    if (i == 0) { return vec3f(0.0); }    // the sun is drawn by its own path
    let lo: f32 = select(DOT_MIN_MOON, DOT_MIN_LEVEL, (i < FIRST_MOON));
    let d: BodyDesc = bodyDesc(i);
    // What the body SHOWS, not what its ground is made of. col is the surface
    // albedo, and on a body with air that is not what reaches the eye: Earth's
    // ground is dark green (0.04, 0.08, 0.06) while Earth from space is blue.
    // The disc gets this right through the march, so without the same
    // correction here the dot and the halo wear the ground's colour while the
    // disc beside them wears the sky's -- a green ring around a blue planet.
    var col: vec3f = d.col;
    if (d.hasAtmosphere) {
        let tau: vec3f = d.betaR * d.hR;   // vertical optical depth, per channel
        col = col * exp(-2.0 * tau)        // ground, seen down through it and back
            + (1.0 - exp(-tau));           // plus the air's own scattering
    }
    return col * clamp(angR / DOT_FULL_R, lo, 1.0) * 6.0 * irr;
}

// Chapman approximation, spherical optical depth to infinity. The mu < 0 branch
// reflects through the tangent point and stays non-negative. The D form takes
// the local density exp(-h/H) from callers that already have it -- the march
// computes it per sample anyway, and it is the function's costliest term.
fn getOptDepthD(dens: f32, r: f32, mu: f32, rGround: f32, H: f32) -> f32 {
    let ch: f32 = sqrt(mu * mu + (H / (rGround * 1.570796)));
    let od0: f32 = dens * H / ch;
    if (mu >= 0.0) { return od0; }

    let r_min: f32 = r * sqrt(max(1.0 - mu * mu, 0.0));
    let h_min: f32 = max(r_min - rGround, 0.0);
    let ch_min: f32 = sqrt(H / (rGround * 1.570796));
    return 2.0 * (exp(-h_min / H) * H / ch_min) - od0;
}
fn getOptDepth(r: f32, mu: f32, rGround: f32, H: f32) -> f32 {
    return getOptDepthD(exp(-max(r - rGround, 0.0) / H), r, mu, rGround, H);
}

// ASCII, 0-terminated, fixed stride. ENCELADUS set the stride at 9.
const BODY_NAME_STRIDE: i32 = 9;
const BODY_NAMES: array<i32, 297> = array<i32, 297>(
                  83, 85, 78,  0,  0,  0,  0,  0,  0,   // SUN
                  77, 69, 82, 67, 85, 82, 89,  0,  0,   // MERCURY
                  86, 69, 78, 85, 83,  0,  0,  0,  0,   // VENUS
                  69, 65, 82, 84, 72,  0,  0,  0,  0,   // EARTH
                  77, 65, 82, 83,  0,  0,  0,  0,  0,   // MARS
                  74, 85, 80, 73, 84, 69, 82,  0,  0,   // JUPITER
                  83, 65, 84, 85, 82, 78,  0,  0,  0,   // SATURN
                  85, 82, 65, 78, 85, 83,  0,  0,  0,   // URANUS
                  78, 69, 80, 84, 85, 78, 69,  0,  0,   // NEPTUNE
                  67, 69, 82, 69, 83,  0,  0,  0,  0,   // CERES
                  80, 76, 85, 84, 79,  0,  0,  0,  0,   // PLUTO
                  86, 69, 83, 84, 65,  0,  0,  0,  0,   // VESTA
                  80, 65, 76, 76, 65, 83,  0,  0,  0,   // PALLAS
                  69, 82, 73, 83,  0,  0,  0,  0,  0,   // ERIS
                  77, 65, 75, 69, 77, 65, 75, 69,  0,   // MAKEMAKE
                  72, 65, 85, 77, 69, 65,  0,  0,  0,   // HAUMEA
                  72, 65, 76, 76, 69, 89,  0,  0,  0,   // HALLEY
                  77, 79, 79, 78,  0,  0,  0,  0,  0,   // MOON
                  80, 72, 79, 66, 79, 83,  0,  0,  0,   // PHOBOS
                  68, 69, 73, 77, 79, 83,  0,  0,  0,   // DEIMOS
                  73, 79,  0,  0,  0,  0,  0,  0,  0,   // IO
                  69, 85, 82, 79, 80, 65,  0,  0,  0,   // EUROPA
                  71, 65, 78, 89, 77, 69, 68, 69,  0,   // GANYMEDE
                  67, 65, 76, 76, 73, 83, 84, 79,  0,   // CALLISTO
                  69, 78, 67, 69, 76, 65, 68, 85, 83,   // ENCELADUS -- exactly fills the
                                                        // stride, no terminator needed
                  82, 72, 69, 65,  0,  0,  0,  0,  0,   // RHEA
                  84, 73, 84, 65, 78,  0,  0,  0,  0,   // TITAN
                  73, 65, 80, 69, 84, 85, 83,  0,  0,   // IAPETUS
                  77, 73, 82, 65, 78, 68, 65,  0,  0,   // MIRANDA
                  84, 73, 84, 65, 78, 73, 65,  0,  0,   // TITANIA
                  79, 66, 69, 82, 79, 78,  0,  0,  0,   // OBERON
                  84, 82, 73, 84, 79, 78,  0,  0,  0,   // TRITON
                  67, 72, 65, 82, 79, 78,  0,  0,  0    // CHARON
              );
fn bodyNameChar(b: i32, i: i32) -> i32 {
    if (b < 0 || b >= NUM_BODIES || i < 0 || i >= BODY_NAME_STRIDE) { return 0; }
    return BODY_NAMES[b * BODY_NAME_STRIDE + i];
}

// For right-aligning a label, when a marker pinned to the right edge has to put
// its name on the other side of itself.
fn bodyNameLen(b: i32) -> i32 {
    var n: i32 = 0;
    for (var i: i32 = 0; i < BODY_NAME_STRIDE; i++) { if (bodyNameChar(b, i) != 0) { n++; } }
    return n;
}

// Irradiance at dSun relative to 1 AU. Everything sunlit goes through this, or
// bodies light identically at any orbit -- Mercury gets 6.7x Earth, Neptune
// 1/900th. Clamped at the photosphere to stay finite.
fn sunIrradianceRel(dSun: f32) -> f32 {
    let r: f32 = AU_M / max(dSun, bodyRad(0));
    return r * r;
}

// Parameter along the limb curve where the sun sits `bead` of its own radius
// inside the limb. Both terms are smooth in it, so two Newton steps from the
// midpoint land inside a thousandth of a degree. Solved, not tabulated, so a
// retune of AP_R_* or AP_TH_* carries.
fn limbShotParam(sunAngR: f32, bead: f32) -> f32 {
    var u: f32 = 0.5;
    for (var k: i32 = 0; k < 2; k++) {
        let rho: f32 = mix(AP_R_CRUISE, AP_R_LIMB, u);       // in body radii
        let sep: f32 = radians(180.0 - mix(AP_TH_CRUISE, AP_TH_LIMB, u));
        let f: f32 = sep - asin(clamp(1.0 / rho, 0.0, 1.0)) + bead * sunAngR;
        let df: f32 = -radians(AP_TH_LIMB - AP_TH_CRUISE)
                    + (AP_R_LIMB - AP_R_CRUISE)
                      / (rho * rho * sqrt(max(1.0 - 1.0 / (rho * rho), 1e-6)));
        u = clamp(u - f / df, 0.0, 1.0);
    }
    return u;
}

// Inverse of smoothstep(0,1,x), for restarting a phase at a known pose.
fn invSmoothstep(u: f32) -> f32 {
    return 0.5 - sin(asin(clamp(1.0 - 2.0 * u, -1.0, 1.0)) / 3.0);
}

// ---- Wide-range encoding: float32 -> 3 half-float-safe texels ----
fn fo_encode(v: vec3f, t0: ptr<function, vec4f>, t1: ptr<function, vec4f>, t2: ptr<function, vec4f>) {
    let k: vec3f = floor(log2(max(abs(v), vec3f(1.0))));
    var val: vec3f = v * exp2(vec3f(10.0) - k);
    let m1: vec3f = floor(val); val = (val - m1) * 1024.0;
    let m2: vec3f = floor(val); val = (val - m2) * 1024.0;
    let m3: vec3f = floor(val + 0.5);
    *t0 = vec4f(m1, k.x); *t1 = vec4f(m2, k.y); *t2 = vec4f(m3, k.z);
}

fn fo_decode(t0: vec4f, t1: vec4f, t2: vec4f) -> vec3f {
    let k: vec3f = vec3f(t0.w, t1.w, t2.w);
    let m: vec3f = t0.xyz + t1.xyz * (1.0/1024.0) + t2.xyz * (1.0/1048576.0);
    return m * exp2(k - vec3f(10.0));
}

// ---- Orientation ----  (buildFrame lives above, the ephemeris needs it first)
fn dirFromAngles(yaw: f32, pitch: f32, bx: vec3f, up: vec3f, bz: vec3f) -> vec3f {
    let f: vec3f = vec3f(cos(yaw)*cos(pitch), sin(pitch), sin(yaw)*cos(pitch));
    return f.x * bx + f.y * up + f.z * bz;
}

// Rodrigues rotation of v about a unit axis.
fn rotAxis(v: vec3f, axis: vec3f, ang: f32) -> vec3f {
    let c: f32 = cos(ang); let s: f32 = sin(ang);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

// Seeded from buildFrame only when the stored forward is absent; after that the
// alignment carries it. Re-orthogonalised so fp16 drift cannot skew the basis.
fn baseFrame(upTex: vec4f, fwdTex: vec4f, bUp: ptr<function, vec3f>, bFwd: ptr<function, vec3f>, bSide: ptr<function, vec3f>) {
    *bUp = select(normalize(upTex.xyz), vec3f(0.0, 1.0, 0.0), (length(upTex.xyz) < 0.5));
    *bFwd = fwdTex.xyz;
    if (length(*bFwd) < 0.5) { var t: vec3f; var u: vec3f; buildFrame(*bUp, &t, &u); *bFwd = t; }
    *bFwd = normalize(*bFwd - *bUp * dot(*bFwd, *bUp));
    *bSide = cross(*bFwd, *bUp);         // matches buildFrame's bz handedness
}

// ---- Planet buttons (shared by Buffer A clicks + Image drawing) ----
// Slot -> body index, top of the column first: heliocentric order, NOT index
// order, with the comet in the last slot. Also the attract tour's route.
const PBTN_BODY: array<i32, 14> = array<i32, 14>(1, 2, 3, 4, 9, 5, 6, 7, 8, 10, 15, 14, 13, 16);

fn planetBtnCenter(i: i32) -> vec2f { return vec2f(LBTN_X, PBTN_Y0 - f32(i) * PBTN_DY); }

fn planetButtonAt(uvPos: vec2f, aspect: f32) -> i32 {
    let i: i32 = i32(floor((PBTN_Y0 - uvPos.y) / PBTN_DY + 0.5));
    if (i < 0 || i > PBTN_N - 1) { return 0; }
    let d: vec2f = (uvPos - planetBtnCenter(i)) * vec2f(aspect, 1.0);
    return select(0, PBTN_BODY[i], (length(d) < PBTN_R + 0.008));
}

// The body after `b` on the tour route; anything off-route resumes at Earth,
// which is also how a stale attractTour texel recovers.
fn tourNext(b: i32) -> i32 {
    for (var k: i32 = 0; k < PBTN_N; k++)
        { if (PBTN_BODY[k] == b) { return PBTN_BODY[(k + 1) % PBTN_N]; } }
    return 3;
}
fn onTour(b: i32) -> bool {
    for (var k: i32 = 0; k < PBTN_N; k++) { if (PBTN_BODY[k] == b) { return true; } }
    return false;
}

// ---- Bottom-left buttons ----
fn leftBtnCenter(i: i32, aspect: f32) -> vec2f {
    return vec2f(LBTN_X + f32(i) * LBTN_DX / aspect, BTN_ROW_Y);
}

fn leftBtnHit(uvPos: vec2f, i: i32, aspect: f32) -> bool {
    let d: vec2f = (uvPos - leftBtnCenter(i, aspect)) * vec2f(aspect, 1.0);
    return length(d) < HUD_TOGGLE_R + 0.015;   // touch margin
}

// ---- Rail buttons (top right) ----
// Hit-tested ahead of the speed slider, which claims the whole right edge by x
// alone. The radius is aspect-corrected so a button draws round, which makes it
// wide in uv on a portrait frame -- hence pulling it off the edge there.
fn railCenter(c: vec2f, aspect: f32) -> vec2f {
    return vec2f(min(c.x, 1.0 - (HUD_TOGGLE_R + 0.008) / aspect), c.y);
}

fn railHit(uvPos: vec2f, c: vec2f, aspect: f32) -> bool {
    let d: vec2f = (uvPos - railCenter(c, aspect)) * vec2f(aspect, 1.0);
    return length(d) < HUD_TOGGLE_R + 0.015;   // touch margin
}

// ---- Glare ----
// Analytic: a closed-form falloff anchored at each limb, evaluated in Buffer B.
// Not a bloom pyramid -- on a tile-based mobile GPU every level costs a resolve
// out to system memory and back. Source occlusion lives in TX_GLARE* above.