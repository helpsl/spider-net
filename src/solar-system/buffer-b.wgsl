// BUFFER B — visibility: the depth prepass. iChannel0 = Buffer A.
// Rasterisation's product, produced the ray-test way: per pixel, the nearest
// opaque thing and how far away it is — .xyz the depth via visPackDepth,
// .w the body id and VIS_* kind packed (see Common). Buffer C skips its sky work behind
// covered pixels and Buffer D shades exactly what this pass names; at the
// engine port this IS the depth/visibility prepass the rasteriser fills, and
// everything in it is scheduling.
//
// The record survives half-float storage by construction: see visPackDepth.

fn mainImage(fragColor: ptr<function, vec4f>, fragCoord: vec2f) {
    let camLocal: vec3f = fetchHP(iChannel0, TX_CAM_INT).xyz
                        + fetchHP(iChannel0, TX_CAM_FRAC).xyz;
    let upTex: vec4f = fetchHP(iChannel0, TX_UP);
    var up: vec3f; var baseFwd: vec3f; var baseSide: vec3f;
    baseFrame(upTex, fetchHP(iChannel0, TX_BASEFWD), &up, &baseFwd, &baseSide);
    let p7: vec4f = fetchHP(iChannel0, TX_ORIENT);
    let fwd: vec3f = dirFromAngles(orientYaw(p7), orientPitch(p7), baseFwd, up, baseSide);
    let right: vec3f = normalize(cross(fwd, up));
    let upv: vec3f = cross(right, fwd);
    let uv: vec2f = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
    let rd: vec3f = normalize(uv.x * right + uv.y * upv + fwd);

    // The sun's drawn size, moon illusion included -- identical arithmetic to
    // the renderer's, so coverage and shading agree exactly. sunDir stays the
    // raw texel, NOT normalized, for the same reason: the renderer's mask
    // uses it raw, and coverage must share its boundary bit for bit.
    let sunDir: vec3f = fetchHP(iChannel0, TX_BDIR0).xyz;
    let sunAngR: f32 = fetchHP(iChannel0, TX_BODY0).z;
    let sunDist: f32 = bodyRad(0) / max(sin(sunAngR), 1e-9);
    let hud: vec4f = fetchHP(iChannel0, TX_HUD);
    let illB: i32 = i32(hud.y + 0.5);
    let illK: f32 = hud.z * (1.0 - hud.w) * MOON_ILLUSION;
    let illUp: vec3f = -fetchHP(iChannel0, TX_BDIR0 + illB).xyz;
    var sinSunR: f32 = sin(sunAngR);
    sinSunR *= 1.0 + illK
             * exp(-max(dot(sunDir, illUp), 0.0) * (1.0 / MOON_ILLUSION_ALT));

    var depth: f32 = 1e20;
    var id: f32 = -1.0;
    var kind: f32 = VIS_SKY;

    // The sun's disc: depth only, claimed over exactly the support of the
    // renderer's limb-darkened mask.
    if (dot(rd, sunDir) > 0.0
        && length(cross(rd, sunDir)) < max(sinSunR, SUN_MIN_R) + STAR_PSF) {
        depth = sunDist; id = 0.0; kind = VIS_SUN;
    }

    // Scheduling: walked as SYSTEM CLUSTERS (see TX_CLUST0) -- one texel and
    // a dot dismiss a whole planet system; members behind a passing cone
    // still carry their own reject. Dots carry no depth and stay with the
    // sprites in Buffer D. The illusion factor scales drawn size only, and
    // the intersect takes it exactly as the renderer draws it.
#if PERF_MUTE != 1
    for (var c: i32 = 1; c < FIRST_MOON; c++) {
        if (!coneHas(fetchHP(iChannel0, TX_CLUST0 + (c - 1)), rd)) { continue; }
        let mf: i32 = moonFirst(c); let ml: i32 = moonLast(c);
        for (var k: i32 = 0; k <= ml - mf + 1; k++) {
            let i: i32 = select(mf + k - 1, c, (k == 0));
            if (!coneHas(fetchHP(iChannel0, TX_BDIR0 + i), rd)) { continue; }
            if (fetchHP(iChannel0, TX_BODY0 + i).x < DOT_PX) { continue; }
            let rel: vec3f = fo_decode(fetchHP(iChannel0, BODY_TEX0 + i * 3    ),
                                       fetchHP(iChannel0, BODY_TEX0 + i * 3 + 1),
                                       fetchHP(iChannel0, BODY_TEX0 + i * 3 + 2)) - camLocal;
            // k folds to 1 off the giants and the intersect reduces to the
            // sphere exactly.
            let pk: vec4f = fetchHP(iChannel0, TX_POLE0 + i);
            let hit: vec2f = rayOblateIntersect(vec3f(0.0), rd, rel,
                                                bodyRad(i) * fetchHP(iChannel0, TX_TINT0 + i).w,
                                                pk.xyz, pk.w);
            if (hit.x > 0.0 && hit.x < depth) {
                depth = hit.x; id = f32(i); kind = VIS_BODY;
            }
        }
    }
#endif

    // Safety net for grazing rays: fp32 ray-sphere roots jitter ~0.2 m at
    // planet-limb magnitudes, so a ray skimming just under the nearest body's
    // horizon can falsely miss and leak the sky behind it. The angular test
    // has no cancellation; a dropped ray resolves to the body's grazing limb,
    // unlit-dark (VIS_NET). Run in the OBLATE frame, where the body genuinely
    // is its bounding sphere. The silhouette arrives as a scaled versine (see
    // CONE_VERS_SCALE); the whole net dies with rasterisation.
    if (illB != 0) {
        let nr: vec4f = fetchHP(iChannel0, TX_NEAR);
        let pk: vec4f = fetchHP(iChannel0, TX_POLE0 + illB);
        let rs: vec3f = normalize(oblScale(rd, pk.xyz, pk.w));
        let nv: f32 = nr.w * (1.0 / CONE_VERS_SCALE);
        // normalize is load-bearing: the fp16-stored axis carries a length
        // error comparable to the versine itself, and an occluder that
        // inherits it paints sky black past the limb (see CONE_LEN_PAD --
        // cull cones pad instead, occluders normalize).
        let rdotb: f32 = dot(rs, normalize(nr.xyz));
        if (rdotb > 1.0 - nv) {
            // Fire on the CENTRE distance, hand over the CLOSEST APPROACH:
            // every real hit is nearer than the centre, so the centre
            // separates "missed" from "landed" -- while the depth handed on
            // must be what a grazing ray actually meets, or the atmosphere
            // march integrates sea-level density to the core and extinguishes
            // the ground this net exists to veil.
            let gDist: f32 = bodyRad(illB) * upTex.w
                           / max(sqrt(max(nv * (2.0 - nv), 0.0)), 1e-4);
            if (depth > gDist) {
                depth = gDist * max(rdotb, 0.0);
                id = f32(illB); kind = VIS_NET;
            }
        }
    }

    *fragColor = vec4f(visPackDepth(depth), visPackTag(id, kind));
}
