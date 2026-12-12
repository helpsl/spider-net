// node Gltf.js <preset> <out.glb> [age] [season]: a plant as a glTF 2.0 binary, as the page's
// Export .glb button writes it (src/VerdantMesh.js plantGlb). Not part of the API.
'use strict';
const fs = require('fs');
require('./VerdantNode.js').load().then((V) => {
const { plantGlb } = require('../VerdantMesh.js');

const [preset, out, ageS, seasonS] = process.argv.slice(2);
if (!preset || !out || !V.presets.includes(preset)) { console.error('node Gltf.js <preset> <out.glb> [age] [season]; presets: ' + V.presets.join(' ')); process.exit(1); }
const flat = V.flat(preset, { organsAsMesh: true });
if (ageS) flat.ontogenyAge = +ageS;
if (seasonS) flat.season = +seasonS;
const { plant, templates } = V.build(flat);
const glb = plantGlb(plant, templates, preset);
fs.writeFileSync(out, glb);
console.log(`${out}: ${(glb.length / 1048576).toFixed(1)} MB`);
});
