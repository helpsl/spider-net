import { a as toSpec, i as specMap, n as defaultParams, r as findPin, t as EXEC } from "./spec.js";
// src/graph.ts
var emptyGraph = () => ({
	nodes: [],
	edges: []
});
// \0@oxc-project+runtime@0.156.0/helpers/esm/typeof.js
function _typeof(o) {
	"@babel/helpers - typeof";
	return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o) {
		return typeof o;
	} : function(o) {
		return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
	}, _typeof(o);
}
// \0@oxc-project+runtime@0.156.0/helpers/esm/toPrimitive.js
function toPrimitive(t, r) {
	if ("object" != _typeof(t) || !t) return t;
	var e = t[Symbol.toPrimitive];
	if (void 0 !== e) {
		var i = e.call(t, r || "default");
		if ("object" != _typeof(i)) return i;
		throw new TypeError("@@toPrimitive must return a primitive value.");
	}
	return ("string" === r ? String : Number)(t);
}
// \0@oxc-project+runtime@0.156.0/helpers/esm/toPropertyKey.js
function toPropertyKey(t) {
	var i = toPrimitive(t, "string");
	return "symbol" == _typeof(i) ? i : i + "";
}
// \0@oxc-project+runtime@0.156.0/helpers/esm/defineProperty.js
function _defineProperty(e, r, t) {
	return (r = toPropertyKey(r)) in e ? Object.defineProperty(e, r, {
		value: t,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[r] = t, e;
}
// src/engine.ts
var MAX_STEPS = 500;
var MAX_DATA_DEPTH = 32;
var key = (node, pin) => `${node}\u0000${pin}`;
var FlowEngine = class {
	constructor(graph, defs, opts = {}) {
		_defineProperty(this, "nodes", /* @__PURE__ */ new Map());
		_defineProperty(this, "outgoing", /* @__PURE__ */ new Map());
		_defineProperty(this, "incoming", /* @__PURE__ */ new Map());
		_defineProperty(this, "state", void 0);
		_defineProperty(this, "defs", void 0);
		_defineProperty(this, "opts", void 0);
		_defineProperty(this, "trace", void 0);
		this.defs = defs;
		this.opts = opts;
		this.state = opts.state ?? {
			vars: {},
			nodes: {}
		};
		this.trace = opts.trace ?? (() => {});
		for (const n of graph.nodes) this.nodes.set(n.id, n);
		for (const e of graph.edges) {
			const k = key(e.from.node, e.from.pin);
			const list = this.outgoing.get(k) ?? [];
			list.push(e);
			this.outgoing.set(k, list);
			if (!this.incoming.has(key(e.to.node, e.to.pin))) this.incoming.set(key(e.to.node, e.to.pin), e);
		}
	}
	dispatch(ev) {
		for (const node of this.nodes.values()) {
			const m = this.defs[node.type]?.match?.(node, ev);
			if (!m) continue;
			this.start(node.id, [m.pin], m.values);
		}
	}
	start(nodeId, pins, values = {}) {
		const frame = { outputs: /* @__PURE__ */ new Map([[nodeId, values]]) };
		this.trace({
			kind: "node",
			node: nodeId
		});
		this.execute(this.targets(nodeId, pins), frame);
	}
	read(nodeId, pin) {
		return this.pull(nodeId, pin, { outputs: /* @__PURE__ */ new Map() }, 0);
	}
	targets(nodeId, pins) {
		return pins.flatMap((p) => (this.outgoing.get(key(nodeId, p)) ?? []).map((e) => ({
			node: e.to.node,
			pin: e.to.pin,
			edge: e.id
		})));
	}
	execute(initial, frame) {
		const stack = [...initial].reverse();
		let steps = 0;
		while (stack.length) {
			const w = stack.pop();
			if (++steps > 500) {
				this.trace({
					kind: "error",
					node: w.node,
					message: `Stopped after 500 steps — is there a loop?`
				});
				return;
			}
			if (w.edge) this.trace({
				kind: "edge",
				edge: w.edge
			});
			const node = this.nodes.get(w.node);
			const def = node && this.defs[node.type];
			if (!node || !def?.run) continue;
			this.trace({
				kind: "node",
				node: node.id
			});
			let result;
			try {
				result = def.run(this.ctx(node, w.pin, frame, 0));
			} catch (err) {
				this.trace({
					kind: "error",
					node: node.id,
					message: String(err)
				});
				continue;
			}
			if (result === null) continue;
			if (typeof result === "object" && !Array.isArray(result)) {
				const { delayMs, pin } = result;
				if (!this.opts.schedule) {
					this.trace({
						kind: "error",
						node: node.id,
						message: "This host cannot delay"
					});
					continue;
				}
				this.opts.schedule(() => this.execute(this.targets(node.id, [pin]), frame), delayMs);
				continue;
			}
			const next = this.targets(node.id, Array.isArray(result) ? result : [result]);
			for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
		}
	}
	pull(nodeId, pin, frame, depth) {
		const node = this.nodes.get(nodeId);
		const def = node && this.defs[node.type];
		if (!node || !def) return null;
		if (def.evaluate) {
			if (depth > 32) {
				this.trace({
					kind: "error",
					node: nodeId,
					message: "Data wires form a loop"
				});
				return null;
			}
			this.trace({
				kind: "node",
				node: nodeId
			});
			try {
				return def.evaluate(this.ctx(node, "", frame, depth + 1))[pin] ?? null;
			} catch (err) {
				this.trace({
					kind: "error",
					node: nodeId,
					message: String(err)
				});
				return null;
			}
		}
		return frame.outputs.get(nodeId)?.[pin] ?? null;
	}
	ctx(node, entry, frame, depth) {
		var _this$state$nodes, _node$id;
		const base = {
			node,
			entry,
			state: (_this$state$nodes = this.state.nodes)[_node$id = node.id] ?? (_this$state$nodes[_node$id] = {}),
			vars: this.state.vars,
			param: (name) => node.params[name],
			input: (name) => {
				const e = this.incoming.get(key(node.id, name));
				if (e) {
					this.trace({
						kind: "edge",
						edge: e.id
					});
					return this.pull(e.from.node, e.from.pin, frame, depth);
				}
				return node.params[name] ?? null;
			},
			setOutput: (name, value) => {
				frame.outputs.set(node.id, {
					...frame.outputs.get(node.id),
					[name]: value
				});
			},
			error: (message) => this.trace({
				kind: "error",
				node: node.id,
				message
			}),
			now: () => this.opts.now ? this.opts.now() : Date.now(),
			random: () => this.opts.random ? this.opts.random() : Math.random()
		};
		return this.opts.extend ? this.opts.extend(base) : base;
	}
};
// src/validate.ts
function validateGraph(graph, specs, opts = {}) {
	const issues = [];
	const { nodes, edges } = graph;
	const byId = new Map(nodes.map((n) => [n.id, n]));
	for (const n of nodes) {
		const def = specs[n.type];
		if (!def) {
			issues.push({
				level: "error",
				node: n.id,
				message: `Unknown node type "${n.type}"`
			});
			continue;
		}
		for (const p of def.params) {
			if (p.kind !== "entity") continue;
			const v = n.params[p.name];
			const label = p.label ?? p.name;
			if (!v) issues.push({
				level: "error",
				node: n.id,
				message: `${def.title}: "${label}" is not set`
			});
			else {
				const msg = opts.entityIssue?.(String(v), p, def);
				if (msg) issues.push({
					level: "error",
					node: n.id,
					message: msg
				});
			}
		}
		const extra = def.check?.(n);
		if (extra) issues.push({
			level: "warning",
			node: n.id,
			message: extra
		});
		if (def.category === "event" && !edges.some((e) => e.from.node === n.id)) issues.push({
			level: "warning",
			node: n.id,
			message: `${def.title} is not connected to anything`
		});
	}
	const dataInputs = /* @__PURE__ */ new Set();
	for (const e of edges) {
		const a = byId.get(e.from.node), b = byId.get(e.to.node);
		const pa = a && specs[a.type] && findPin(specs[a.type], e.from.pin, "out");
		const pb = b && specs[b.type] && findPin(specs[b.type], e.to.pin, "in");
		if (!pa || !pb) {
			issues.push({
				level: "error",
				edge: e.id,
				message: "Wire points at a pin that does not exist"
			});
			continue;
		}
		if (!(pa.type === pb.type || pa.type === "any" && pb.type !== "exec" || pb.type === "any" && pa.type !== "exec")) issues.push({
			level: "error",
			edge: e.id,
			message: `Wire connects ${pa.type} to ${pb.type}`
		});
		if (pb.type !== "exec") {
			const k = `${e.to.node}:${e.to.pin}`;
			if (dataInputs.has(k)) issues.push({
				level: "error",
				edge: e.id,
				node: e.to.node,
				message: `Input "${pb.name}" has more than one wire`
			});
			dataInputs.add(k);
		}
	}
	return issues;
}
// src/tracer.ts
function createTracer() {
	const subs = /* @__PURE__ */ new Set();
	return {
		emit: (e) => subs.forEach((fn) => fn(e)),
		subscribe: (fn) => {
			subs.add(fn);
			return () => {
				subs.delete(fn);
			};
		}
	};
}
// src/nodes/core.ts
var EXEC_IN = {
	name: "in",
	type: "exec"
};
var EXEC_OUT = {
	name: "out",
	type: "exec"
};
var num = (v) => typeof v === "number" ? v : Number(v) || 0;
var Branch = {
	type: "Branch",
	title: "Branch",
	category: "flow",
	description: "Continues on \"true\" or \"false\" depending on the condition.",
	inputs: [EXEC_IN, {
		name: "cond",
		type: "bool",
		label: "condition"
	}],
	outputs: [{
		name: "true",
		type: "exec"
	}, {
		name: "false",
		type: "exec"
	}],
	params: [{
		name: "cond",
		kind: "bool",
		default: false
	}],
	run: (ctx) => ctx.input("cond") ? "true" : "false"
};
var Once = {
	type: "Once",
	title: "Once",
	category: "flow",
	description: "Lets execution through the first time only, until \"reset\" fires.",
	inputs: [EXEC_IN, {
		name: "reset",
		type: "exec"
	}],
	outputs: [EXEC_OUT],
	params: [],
	run: (ctx) => {
		if (ctx.entry === "reset") {
			ctx.state.done = false;
			return null;
		}
		if (ctx.state.done) return null;
		ctx.state.done = true;
		return "out";
	}
};
var Cooldown = {
	type: "Cooldown",
	title: "Cooldown",
	category: "flow",
	description: "Passes through at most once per cooldown period; otherwise continues on \"blocked\".",
	inputs: [EXEC_IN],
	outputs: [EXEC_OUT, {
		name: "blocked",
		type: "exec"
	}],
	params: [{
		name: "seconds",
		kind: "number",
		default: 6,
		min: 0,
		step: 1
	}],
	run: (ctx) => {
		const now = ctx.now();
		if (now - (typeof ctx.state.last === "number" ? ctx.state.last : -Infinity) < num(ctx.param("seconds")) * 1e3) return "blocked";
		ctx.state.last = now;
		return "out";
	}
};
var Gate = {
	type: "Gate",
	title: "Gate",
	category: "flow",
	description: "Passes \"in\" through only while open. Open, close or toggle it from other paths.",
	inputs: [
		EXEC_IN,
		{
			name: "open",
			type: "exec"
		},
		{
			name: "close",
			type: "exec"
		},
		{
			name: "toggle",
			type: "exec"
		}
	],
	outputs: [EXEC_OUT],
	params: [{
		name: "startOpen",
		label: "start open",
		kind: "bool",
		default: true
	}],
	run: (ctx) => {
		const open = typeof ctx.state.open === "boolean" ? ctx.state.open : !!ctx.param("startOpen");
		if (ctx.entry === "open") {
			ctx.state.open = true;
			return null;
		}
		if (ctx.entry === "close") {
			ctx.state.open = false;
			return null;
		}
		if (ctx.entry === "toggle") {
			ctx.state.open = !open;
			return null;
		}
		return open ? "out" : null;
	}
};
var Sequence = {
	type: "Sequence",
	title: "Sequence",
	category: "flow",
	description: "Runs each output in order; each branch finishes before the next starts.",
	inputs: [EXEC_IN],
	outputs: [
		{
			name: "then1",
			type: "exec"
		},
		{
			name: "then2",
			type: "exec"
		},
		{
			name: "then3",
			type: "exec"
		}
	],
	params: [],
	run: () => [
		"then1",
		"then2",
		"then3"
	]
};
var Delay = {
	type: "Delay",
	title: "Delay",
	category: "flow",
	description: "Waits, then continues.",
	inputs: [EXEC_IN],
	outputs: [EXEC_OUT],
	params: [{
		name: "seconds",
		kind: "number",
		default: 1,
		min: 0,
		step: .5
	}],
	run: (ctx) => ({
		delayMs: num(ctx.param("seconds")) * 1e3,
		pin: "out"
	})
};
var Chance = {
	type: "Chance",
	title: "Chance",
	category: "flow",
	description: "Continues on \"pass\" with the given percent chance, otherwise \"fail\".",
	inputs: [EXEC_IN],
	outputs: [{
		name: "pass",
		type: "exec"
	}, {
		name: "fail",
		type: "exec"
	}],
	params: [{
		name: "percent",
		kind: "number",
		default: 50,
		min: 0,
		step: 5
	}],
	run: (ctx) => ctx.random() * 100 < num(ctx.param("percent")) ? "pass" : "fail"
};
var GetVar = {
	type: "GetVar",
	title: "Get Variable",
	category: "data",
	description: "Reads a variable (numbers; unset variables are 0).",
	inputs: [],
	outputs: [{
		name: "value",
		type: "number"
	}],
	params: [{
		name: "name",
		kind: "string",
		default: "counter"
	}],
	evaluate: (ctx) => ({ value: ctx.vars[String(ctx.param("name"))] ?? 0 })
};
var Compare = {
	type: "Compare",
	title: "Compare",
	category: "data",
	description: "Compares two numbers.",
	inputs: [{
		name: "a",
		type: "number"
	}, {
		name: "b",
		type: "number"
	}],
	outputs: [{
		name: "result",
		type: "bool"
	}],
	params: [
		{
			name: "a",
			kind: "number",
			default: 0
		},
		{
			name: "op",
			kind: "enum",
			options: [
				"==",
				"!=",
				"<",
				"<=",
				">",
				">="
			],
			default: ">="
		},
		{
			name: "b",
			kind: "number",
			default: 0
		}
	],
	evaluate: (ctx) => {
		const a = num(ctx.input("a")), b = num(ctx.input("b"));
		return { result: {
			"==": a === b,
			"!=": a !== b,
			"<": a < b,
			"<=": a <= b,
			">": a > b,
			">=": a >= b
		}[String(ctx.param("op"))] ?? false };
	}
};
var Not = {
	type: "Not",
	title: "Not",
	category: "data",
	description: "Inverts a condition.",
	inputs: [{
		name: "value",
		type: "bool"
	}],
	outputs: [{
		name: "result",
		type: "bool"
	}],
	params: [{
		name: "value",
		kind: "bool",
		default: false
	}],
	evaluate: (ctx) => ({ result: !ctx.input("value") })
};
var gate = (type, title, description, op) => ({
	type,
	title,
	category: "data",
	description,
	inputs: [{
		name: "a",
		type: "bool"
	}, {
		name: "b",
		type: "bool"
	}],
	outputs: [{
		name: "result",
		type: "bool"
	}],
	params: [{
		name: "a",
		kind: "bool",
		default: false
	}, {
		name: "b",
		kind: "bool",
		default: false
	}],
	evaluate: (ctx) => ({ result: op(!!ctx.input("a"), !!ctx.input("b")) })
});
var And = gate("And", "And", "True when both conditions are true. Chain several for more.", (a, b) => a && b);
var Or = gate("Or", "Or", "True when either condition is true. Chain several for more.", (a, b) => a || b);
var SetVar = {
	type: "SetVar",
	title: "Set Variable",
	category: "action",
	description: "Sets or adds to a variable.",
	inputs: [EXEC_IN, {
		name: "value",
		type: "number"
	}],
	outputs: [EXEC_OUT],
	params: [
		{
			name: "name",
			kind: "string",
			default: "counter"
		},
		{
			name: "mode",
			kind: "enum",
			options: ["set", "add"],
			default: "add"
		},
		{
			name: "value",
			kind: "number",
			default: 1
		}
	],
	run: (ctx) => {
		const name = String(ctx.param("name"));
		const v = num(ctx.input("value"));
		ctx.vars[name] = ctx.param("mode") === "set" ? v : (ctx.vars[name] ?? 0) + v;
		return "out";
	}
};
var CORE_NODES = [
	Branch,
	Once,
	Cooldown,
	Gate,
	Sequence,
	Delay,
	Chance,
	GetVar,
	Compare,
	Not,
	And,
	Or,
	SetVar
];
export { And, Branch, CORE_NODES, Chance, Compare, Cooldown, Delay, EXEC, EXEC_IN, EXEC_OUT, FlowEngine, Gate, GetVar, MAX_DATA_DEPTH, MAX_STEPS, Not, Once, Or, Sequence, SetVar, createTracer, defaultParams, emptyGraph, findPin, num, specMap, toSpec, validateGraph };
