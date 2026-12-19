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
// \0@oxc-project+runtime@0.163.0/helpers/esm/typeof.js
function _typeof(o) {
	"@babel/helpers - typeof";
	return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o) {
		return typeof o;
	} : function(o) {
		return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
	}, _typeof(o);
}
// \0@oxc-project+runtime@0.163.0/helpers/esm/toPrimitive.js
function toPrimitive(t, e) {
	if ("object" != _typeof(t) || !t) return t;
	var r;
	if ("undefined" != typeof Symbol && void 0 !== (r = t[Symbol.toPrimitive])) {
		var i = r.call(t, e || "default");
		if ("object" != _typeof(i)) return i;
		throw new TypeError("@@toPrimitive must return a primitive value.");
	}
	return ("string" === e ? String : Number)(t);
}
// \0@oxc-project+runtime@0.163.0/helpers/esm/toPropertyKey.js
function toPropertyKey(t) {
	var i = toPrimitive(t, "string");
	return "symbol" == _typeof(i) ? i : i + "";
}
// \0@oxc-project+runtime@0.163.0/helpers/esm/defineProperty.js
function _defineProperty(e, r, t) {
	return (r = toPropertyKey(r)) in e ? Object.defineProperty(e, r, {
		value: t,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[r] = t, e;
}
export { specMap as a, findPin as i, EXEC as n, toSpec as o, defaultParams as r, _defineProperty as t };
