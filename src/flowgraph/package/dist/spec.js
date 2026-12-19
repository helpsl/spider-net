// src/spec.ts
var EXEC = "exec";
var specMap = (list) => Object.fromEntries(list.map((d) => [d.type, d]));
function defaultParams(def) {
	const out = {};
	for (const p of def.params) out[p.name] = p.kind === "entity" ? "" : p.default;
	return out;
}
function findPin(def, name, dir) {
	return (dir === "in" ? def.inputs : def.outputs).find((p) => p.name === name);
}
function toSpec(def) {
	const { type, title, category, description, inputs, outputs, params } = def;
	return {
		type,
		title,
		category,
		description,
		inputs,
		outputs,
		params
	};
}
export { toSpec as a, specMap as i, defaultParams as n, findPin as r, EXEC as t };
