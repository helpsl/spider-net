import { a as specMap, i as findPin, r as defaultParams, t as _defineProperty } from "../defineProperty.js";
// src/editor/FlowEditor.ts
function formatPinValue(v) {
	if (v === null || v === void 0) return "—";
	if (typeof v === "boolean") return v ? "true" : "false";
	if (typeof v === "number") return Number.isInteger(v) ? String(v) : Number(v.toPrecision(3)).toString();
	const s = String(v);
	return s.length > 12 ? s.slice(0, 11) + "…" : s;
}
var DEFAULT_PIN_COLORS = {
	exec: "#e5e7eb",
	number: "#22d3ee",
	bool: "#f87171",
	string: "#f472b6"
};
var FALLBACK_COLOR = "#a3a3a3";
var CATEGORY_LABEL = {
	event: "Events",
	flow: "Flow",
	data: "Data",
	action: "Actions"
};
var NO_ENTITIES = {
	groups: () => [],
	known: () => false
};
var SVG = "http://www.w3.org/2000/svg";
var newId = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
function wirePath(a, b) {
	const k = Math.max(50, Math.min(160, Math.abs(b.x - a.x) * .5 + (b.x < a.x ? 80 : 0)));
	return `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}`;
}
function isTextField(t) {
	return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
}
function h(tag, props = {}, ...children) {
	const el = document.createElement(tag);
	for (const [k, v] of Object.entries(props)) if (v !== void 0) el.setAttribute(k, v);
	el.append(...children);
	return el;
}
function s(tag, attrs = {}, ...children) {
	const el = document.createElementNS(SVG, tag);
	for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
	el.append(...children);
	return el;
}
var stop = (e) => e.stopPropagation();
var specJsons = /* @__PURE__ */ new WeakMap();
function specJson(def) {
	let s = specJsons.get(def);
	if (s === void 0) specJsons.set(def, s = JSON.stringify(def));
	return s;
}
var lastValue = /* @__PURE__ */ new WeakMap();
var changed = (el) => {
	if (lastValue.get(el) === el.value) return false;
	lastValue.set(el, el.value);
	return true;
};
var show = (el, value) => {
	el.value = value;
	lastValue.set(el, el.value);
};
function place(parent, el, prev) {
	if ((prev ? prev.nextSibling : parent.firstChild) === el) return;
	if (prev) prev.after(el);
	else parent.prepend(el);
}
var FlowEditor = class {
	constructor(parent, options) {
		_defineProperty(
			this,
			/** The editor's own element (.flow-editor), appended to the parent it was made in. */
			"element",
			void 0
		);
		_defineProperty(this, "o", void 0);
		_defineProperty(this, "defs", {});
		_defineProperty(this, "issuesByNode", /* @__PURE__ */ new Map());
		_defineProperty(this, "badEdges", /* @__PURE__ */ new Set());
		_defineProperty(this, "view", {
			x: 40,
			y: 40,
			zoom: 1
		});
		_defineProperty(this, "selected", []);
		_defineProperty(this, "selectedEdge", null);
		_defineProperty(this, "pending", null);
		_defineProperty(this, "menu", null);
		_defineProperty(this, "menuEl", null);
		_defineProperty(this, "issueCursor", 0);
		_defineProperty(this, "world", void 0);
		_defineProperty(this, "svg", void 0);
		_defineProperty(this, "svgDefs", void 0);
		_defineProperty(this, "defsKey", "");
		_defineProperty(this, "pendingPath", null);
		_defineProperty(this, "toolbar", void 0);
		_defineProperty(this, "fitButton", void 0);
		_defineProperty(this, "issuesButton", void 0);
		_defineProperty(this, "legend", void 0);
		_defineProperty(this, "legendKey", "");
		_defineProperty(this, "menuShown", null);
		_defineProperty(this, "empty", void 0);
		_defineProperty(this, "nodes", /* @__PURE__ */ new Map());
		_defineProperty(this, "edges", /* @__PURE__ */ new Map());
		_defineProperty(this, "unsubscribe", () => {});
		_defineProperty(this, "drags", /* @__PURE__ */ new Set());
		_defineProperty(this, "color", (t) => this.o.pinColors[t] ?? FALLBACK_COLOR);
		this.o = {
			...options,
			pinColors: options.pinColors ?? DEFAULT_PIN_COLORS,
			entities: options.entities ?? NO_ENTITIES
		};
		this.element = h("div", {
			class: "flow-editor",
			tabindex: "0"
		});
		this.svgDefs = s("defs");
		this.svg = s("svg", { class: "flow-wires" }, this.svgDefs);
		this.world = h("div", { class: "flow-world" }, this.svg);
		const add = h("button", {}, "+ Node");
		add.addEventListener("click", () => {
			const r = add.getBoundingClientRect();
			this.openMenuAt(r.left, r.bottom + 4);
		});
		this.fitButton = h("button", {}, "Fit");
		this.fitButton.addEventListener("click", () => this.centerOn(this.o.graph.nodes));
		this.issuesButton = h("button", {});
		this.issuesButton.addEventListener("click", () => this.gotoNextIssue());
		this.legend = h("span", { class: "flow-legend" });
		this.toolbar = h("div", { class: "flow-toolbar" }, add, this.fitButton, this.issuesButton, this.legend);
		this.empty = h("div", { class: "flow-empty" }, "Right-click (or “+ Node”) to add a node. Drag from a pin to wire it up.");
		this.element.append(this.world, this.toolbar);
		const root = this.element;
		root.addEventListener("pointerdown", (e) => {
			root.focus({ preventScroll: true });
			if (e.button === 2) return;
			if (!e.target.closest(".flow-node, .flow-menu, .flow-toolbar, .flow-wire-hit")) {
				this.setMenu(null);
				this.startPan(e);
			}
		});
		root.addEventListener("contextmenu", (e) => {
			if (e.target.closest(".flow-node, .flow-menu")) return;
			e.preventDefault();
			this.openMenuAt(e.clientX, e.clientY);
		});
		root.addEventListener("keydown", (e) => {
			if (isTextField(e.target)) return;
			if (e.key === "Delete" || e.key === "Backspace") {
				e.preventDefault();
				e.stopPropagation();
				this.deleteSelection();
			}
			if (e.key === "Escape") {
				this.menu = null;
				this.selected = [];
				this.selectedEdge = null;
				this.render();
			}
		});
		root.addEventListener("wheel", (e) => {
			if (e.target.closest(".flow-menu")) return;
			e.preventDefault();
			const r = root.getBoundingClientRect();
			const v = this.view;
			const zoom = Math.max(.3, Math.min(2, v.zoom * Math.exp(-e.deltaY * .0015)));
			const mx = e.clientX - r.left, my = e.clientY - r.top;
			this.setView({
				zoom,
				x: mx - (mx - v.x) / v.zoom * zoom,
				y: my - (my - v.y) / v.zoom * zoom
			});
		}, { passive: false });
		this.subscribe();
		this.derive(true, true);
		parent.append(root);
		this.render();
	}
	/** Changes what the editor shows (e.g. the graph the host got from onChange), and redraws. */
	update(options) {
		const { tracer, specs, issues } = this.o;
		this.o = {
			...this.o,
			...options
		};
		if (options.pinColors === void 0 && "pinColors" in options) this.o.pinColors = DEFAULT_PIN_COLORS;
		if (options.entities === void 0 && "entities" in options) this.o.entities = NO_ENTITIES;
		if (this.o.tracer !== tracer) {
			this.unsubscribe();
			this.subscribe();
		}
		this.derive(this.o.specs !== specs, this.o.issues !== issues);
		this.render();
	}
	/** Stops the editor (its listeners, a drag under way, the tracer) and removes its element. */
	destroy() {
		this.unsubscribe();
		for (const d of this.drags) d.abort();
		this.drags.clear();
		this.element.remove();
	}
	subscribe() {
		this.unsubscribe = this.o.tracer.subscribe((ev) => {
			if (ev.kind === "edge") this.world.querySelector(`.flow-wire[data-edge="${CSS.escape(ev.edge)}"]`)?.animate([{
				strokeWidth: 7,
				stroke: "#fde047"
			}, { strokeWidth: 2 }], {
				duration: 700,
				easing: "ease-out"
			});
			else if (ev.node) {
				const color = ev.kind === "error" ? "#ef4444" : "#fde047";
				this.world.querySelector(`[data-node-id="${CSS.escape(ev.node)}"]`)?.animate([{ boxShadow: `0 0 0 4px ${color}, 2px 2px 15px #000` }, { boxShadow: "0 0 0 0 transparent, 2px 2px 15px #000" }], {
					duration: ev.kind === "error" ? 1500 : 700,
					easing: "ease-out"
				});
			}
		});
	}
	derive(specs, issues) {
		if (specs) this.defs = specMap(this.o.specs);
		if (issues) {
			this.issuesByNode = /* @__PURE__ */ new Map();
			for (const i of this.o.issues) if (i.node) this.issuesByNode.set(i.node, [...this.issuesByNode.get(i.node) ?? [], i]);
			this.badEdges = new Set(this.o.issues.filter((i) => i.edge).map((i) => i.edge));
		}
	}
	toWorld(clientX, clientY) {
		const r = this.element.getBoundingClientRect();
		const v = this.view;
		return {
			x: (clientX - r.left - v.x) / v.zoom,
			y: (clientY - r.top - v.y) / v.zoom
		};
	}
	pinEl(a) {
		return this.world.querySelector(`[data-pin-node="${CSS.escape(a.node)}"][data-pin="${CSS.escape(a.pin)}"][data-dir="${a.dir}"]`);
	}
	anchorPos(el) {
		const w = this.world.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		const z = this.view.zoom;
		return {
			x: (r.left + r.width / 2 - w.left) / z,
			y: (r.top + r.height / 2 - w.top) / z
		};
	}
	setView(v) {
		this.view = v;
		this.render();
	}
	setMenu(m) {
		if (m !== this.menu) {
			this.menu = m;
			this.render();
		}
	}
	edit(fn, commit) {
		this.o.onChange(fn(this.o.graph), commit);
	}
	setParam(nodeId, name, value, commit) {
		this.edit((g) => ({
			...g,
			nodes: g.nodes.map((n) => n.id === nodeId ? {
				...n,
				params: {
					...n.params,
					[name]: value
				}
			} : n)
		}), commit);
	}
	deleteSelection() {
		if (this.selected.length) {
			const del = new Set(this.selected);
			this.edit((g) => ({
				nodes: g.nodes.filter((n) => !del.has(n.id)),
				edges: g.edges.filter((e) => !del.has(e.from.node) && !del.has(e.to.node))
			}), "now");
			this.selected = [];
			this.render();
		} else if (this.selectedEdge) {
			const id = this.selectedEdge;
			this.edit((g) => ({
				...g,
				edges: g.edges.filter((e) => e.id !== id)
			}), "now");
			this.selectedEdge = null;
			this.render();
		}
	}
	connect(g, a, b) {
		if (a.dir === b.dir || a.type !== b.type || a.node === b.node) return null;
		const [out, inp] = a.dir === "out" ? [a, b] : [b, a];
		const same = (e) => e.from.node === out.node && e.from.pin === out.pin && e.to.node === inp.node && e.to.pin === inp.pin;
		if (g.edges.some(same)) return g;
		const edges = inp.type === "exec" ? g.edges : g.edges.filter((e) => !(e.to.node === inp.node && e.to.pin === inp.pin));
		return {
			...g,
			edges: [...edges, {
				id: newId("e"),
				from: {
					node: out.node,
					pin: out.pin
				},
				to: {
					node: inp.node,
					pin: inp.pin
				}
			}]
		};
	}
	addNode(def, at, connectTo) {
		const node = {
			id: newId("n"),
			type: def.type,
			x: Math.round(at.x),
			y: Math.round(at.y),
			params: defaultParams(def)
		};
		let g = {
			...this.o.graph,
			nodes: [...this.o.graph.nodes, node]
		};
		if (connectTo) {
			const pin = (connectTo.dir === "out" ? def.inputs : def.outputs).find((p) => p.type === connectTo.type);
			if (pin) g = this.connect(g, connectTo, {
				node: node.id,
				pin: pin.name,
				dir: connectTo.dir === "out" ? "in" : "out",
				type: pin.type
			}) ?? g;
		}
		this.o.onChange(g, "now");
		this.selected = [node.id];
		this.menu = null;
		this.render();
	}
	drag(move, up) {
		const d = new AbortController();
		this.drags.add(d);
		window.addEventListener("pointermove", move, { signal: d.signal });
		window.addEventListener("pointerup", (e) => {
			d.abort();
			this.drags.delete(d);
			up(e);
		}, { signal: d.signal });
	}
	startPan(e) {
		const start = {
			x: e.clientX,
			y: e.clientY
		}, v0 = this.view;
		let moved = false;
		this.drag((ev) => {
			const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
			if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
			this.setView({
				...v0,
				x: v0.x + dx,
				y: v0.y + dy
			});
		}, () => {
			if (!moved) {
				this.selected = [];
				this.selectedEdge = null;
				this.render();
			}
		});
	}
	startNodeDrag(e, id) {
		e.stopPropagation();
		const selected = this.selected;
		const sel = e.shiftKey ? selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id] : selected.includes(id) ? selected : [id];
		this.selected = sel;
		this.selectedEdge = null;
		this.render();
		const startPos = new Map(this.o.graph.nodes.filter((n) => sel.includes(n.id)).map((n) => [n.id, {
			x: n.x,
			y: n.y
		}]));
		const start = {
			x: e.clientX,
			y: e.clientY
		};
		let moved = false;
		this.drag((ev) => {
			const z = this.view.zoom;
			const dx = (ev.clientX - start.x) / z, dy = (ev.clientY - start.y) / z;
			if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
			if (!moved) return;
			this.edit((g) => ({
				...g,
				nodes: g.nodes.map((n) => {
					const p = startPos.get(n.id);
					return p ? {
						...n,
						x: Math.round(p.x + dx),
						y: Math.round(p.y + dy)
					} : n;
				})
			}), "none");
		}, () => {
			if (moved) this.edit((g) => g, "now");
		});
	}
	startWire(e, anchor) {
		e.stopPropagation();
		e.preventDefault();
		let from = anchor;
		let changed = false;
		if (anchor.dir === "in") {
			const existing = [...this.o.graph.edges].reverse().find((ed) => ed.to.node === anchor.node && ed.to.pin === anchor.pin);
			if (existing) {
				this.edit((g) => ({
					...g,
					edges: g.edges.filter((ed) => ed.id !== existing.id)
				}), "none");
				from = {
					node: existing.from.node,
					pin: existing.from.pin,
					dir: "out",
					type: anchor.type
				};
				changed = true;
			}
		}
		this.pending = {
			anchor: from,
			mouse: this.toWorld(e.clientX, e.clientY),
			changed
		};
		this.render();
		this.drag((ev) => {
			if (this.pending) {
				this.pending = {
					...this.pending,
					mouse: this.toWorld(ev.clientX, ev.clientY)
				};
				this.render();
			}
		}, (ev) => {
			this.pending = null;
			this.render();
			const hit = document.elementFromPoint(ev.clientX, ev.clientY);
			const target = hit?.closest("[data-pin]");
			if (target) {
				const t = {
					node: target.dataset.pinNode,
					pin: target.dataset.pin,
					dir: target.dataset.dir,
					type: target.dataset.type
				};
				const g = this.connect(this.o.graph, from, t);
				if (g) {
					this.o.onChange(g, "now");
					return;
				}
			} else if (!hit?.closest(".flow-node")) {
				const r = this.element.getBoundingClientRect();
				this.setMenu({
					screen: {
						x: ev.clientX - r.left,
						y: ev.clientY - r.top
					},
					world: this.toWorld(ev.clientX, ev.clientY),
					connect: from
				});
			}
			if (changed) this.edit((g) => g, "now");
		});
	}
	openMenuAt(clientX, clientY) {
		const r = this.element.getBoundingClientRect();
		this.setMenu({
			screen: {
				x: clientX - r.left,
				y: clientY - r.top
			},
			world: this.toWorld(clientX, clientY)
		});
	}
	centerOn(nodes) {
		if (!nodes.length) return;
		const r = this.element.getBoundingClientRect();
		const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y));
		const maxX = Math.max(...nodes.map((n) => n.x + 220)), maxY = Math.max(...nodes.map((n) => n.y + 120));
		const zoom = Math.max(.3, Math.min(1, Math.min(r.width / (maxX - minX + 80), r.height / (maxY - minY + 80))));
		this.setView({
			zoom,
			x: r.width / 2 - (minX + maxX) / 2 * zoom,
			y: r.height / 2 - (minY + maxY) / 2 * zoom
		});
	}
	gotoNextIssue() {
		const withNode = this.o.issues.filter((i) => i.node || i.edge);
		if (!withNode.length) return;
		const i = withNode[this.issueCursor % withNode.length];
		this.issueCursor++;
		const graph = this.o.graph;
		const nodeId = i.node ?? graph.edges.find((e) => e.id === i.edge)?.to.node;
		const n = graph.nodes.find((n) => n.id === nodeId);
		if (n) {
			this.selected = [n.id];
			this.centerOn([n]);
		}
	}
	render() {
		const { graph, pinColors } = this.o;
		const root = this.element, view = this.view;
		root.style.backgroundPosition = `${view.x}px ${view.y}px`;
		root.style.backgroundSize = `${24 * view.zoom}px ${24 * view.zoom}px`;
		this.world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
		const typesUsed = /* @__PURE__ */ new Set([...graph.edges.map((e) => this.edgeType(e)), ...this.pending ? [this.pending.anchor.type] : []]);
		this.renderDefs([.../* @__PURE__ */ new Set([...Object.keys(pinColors), ...typesUsed])]);
		this.renderEdges();
		this.renderNodes();
		this.renderToolbar(typesUsed);
		const showEmpty = graph.nodes.length === 0 && !this.menu;
		if (showEmpty !== this.empty.isConnected) {
			if (showEmpty) this.toolbar.after(this.empty);
			else this.empty.remove();
		}
		this.renderMenu();
		this.layoutWires();
	}
	edgeType(e) {
		const n = this.o.graph.nodes.find((n) => n.id === e.from.node);
		return n && this.defs[n.type] && findPin(this.defs[n.type], e.from.pin, "out")?.type || "exec";
	}
	renderDefs(types) {
		const key = JSON.stringify(types.map((t) => [t, this.color(t)]));
		if (key === this.defsKey) return;
		this.defsKey = key;
		const arrow = (id, fill) => s("marker", {
			id,
			viewBox: "0 0 10 10",
			refX: "8",
			refY: "5",
			markerWidth: "5",
			markerHeight: "5",
			orient: "auto",
			fill
		}, s("path", { d: "M 0 0 L 10 5 L 0 10 z" }));
		this.svgDefs.replaceChildren(...types.map((t) => s("g", {}, arrow(`flow-arrow-${t}`, this.color(t)), s("marker", {
			id: `flow-dot-${t}`,
			viewBox: "0 0 10 10",
			refX: "5",
			refY: "5",
			markerWidth: "4",
			markerHeight: "4",
			fill: this.color(t)
		}, s("circle", {
			cx: "5",
			cy: "5",
			r: "5"
		})))), arrow("flow-arrow-bad", "#ef4444"));
	}
	renderEdges() {
		const seen = /* @__PURE__ */ new Set();
		let prev = this.svgDefs;
		for (const e of this.o.graph.edges) {
			seen.add(e.id);
			let v = this.edges.get(e.id);
			if (!v) {
				const hit = s("path", {
					class: "flow-wire-hit",
					"data-edge": e.id
				});
				hit.addEventListener("pointerdown", (ev) => {
					ev.stopPropagation();
					this.selectedEdge = e.id;
					this.selected = [];
					this.render();
					this.element.focus();
				});
				const wire = s("path", { "data-edge": e.id });
				v = {
					g: s("g", {}, hit, wire),
					hit,
					wire
				};
				this.edges.set(e.id, v);
			}
			const t = this.edgeType(e);
			const bad = this.badEdges.has(e.id);
			v.wire.setAttribute("class", `flow-wire${this.selectedEdge === e.id ? " selected" : ""}${bad ? " bad" : ""}`);
			v.wire.setAttribute("stroke", bad ? "#ef4444" : this.color(t));
			v.wire.setAttribute("marker-start", `url(#flow-dot-${t})`);
			v.wire.setAttribute("marker-end", bad ? "url(#flow-arrow-bad)" : `url(#flow-arrow-${t})`);
			place(this.svg, v.g, prev);
			prev = v.g;
		}
		for (const [id, v] of this.edges) if (!seen.has(id)) {
			v.g.remove();
			this.edges.delete(id);
		}
		const p = this.pending;
		if (p) {
			this.pendingPath ?? (this.pendingPath = s("path"));
			this.pendingPath.setAttribute("class", "flow-wire flow-wire-pending");
			this.pendingPath.setAttribute("stroke", this.color(p.anchor.type));
			this.pendingPath.setAttribute("marker-end", `url(#flow-arrow-${p.anchor.type})`);
			place(this.svg, this.pendingPath, prev);
		} else {
			this.pendingPath?.remove();
			this.pendingPath = null;
		}
	}
	layoutWires() {
		for (const e of this.o.graph.edges) {
			const a = this.pinEl({
				...e.from,
				dir: "out"
			}), b = this.pinEl({
				...e.to,
				dir: "in"
			});
			const d = a && b ? wirePath(this.anchorPos(a), this.anchorPos(b)) : "";
			const v = this.edges.get(e.id);
			v.hit.setAttribute("d", d);
			v.wire.setAttribute("d", d);
		}
		const p = this.pending;
		if (p && this.pendingPath) {
			const el = this.pinEl(p.anchor);
			if (el) {
				const at = this.anchorPos(el);
				this.pendingPath.setAttribute("d", p.anchor.dir === "out" ? wirePath(at, p.mouse) : wirePath(p.mouse, at));
			}
		}
	}
	renderNodes() {
		const { graph } = this.o;
		const wired = new Set(graph.edges.map((e) => `${e.to.node}:${e.to.pin}`));
		const seen = /* @__PURE__ */ new Set();
		let prev = this.svg;
		for (const node of graph.nodes) {
			seen.add(node.id);
			const def = this.defs[node.type];
			const shape = def ? JSON.stringify([
				specJson(def),
				[...def.inputs, ...def.outputs].map((p) => this.color(p.type)),
				def.inputs.map((i) => wired.has(`${node.id}:${i.name}`))
			]) : JSON.stringify(["?", node.type]);
			let v = this.nodes.get(node.id);
			if (!v || v.shape !== shape) {
				const old = v?.el;
				v = this.buildNode(node, def, wired, shape);
				if (old) old.replaceWith(v.el);
				this.nodes.set(node.id, v);
			}
			this.patchNode(v, node, def);
			place(this.world, v.el, prev);
			prev = v.el;
		}
		for (const [id, v] of this.nodes) if (!seen.has(id)) {
			v.el.remove();
			this.nodes.delete(id);
		}
	}
	buildNode(node, def, wired, shape) {
		const el = h("div", { "data-node-id": node.id });
		const title = h("div", { class: "flow-node-title" });
		title.addEventListener("pointerdown", (e) => this.startNodeDrag(e, node.id));
		el.append(title);
		const v = {
			el,
			shape,
			title,
			params: /* @__PURE__ */ new Map(),
			outs: /* @__PURE__ */ new Map(),
			entityKeys: /* @__PURE__ */ new Map(),
			issueKey: ""
		};
		if (!def) {
			title.textContent = `Unknown: ${node.type}`;
			return v;
		}
		title.textContent = def.title;
		const body = h("div", { class: "flow-node-body" });
		const rows = Math.max(def.inputs.length, def.outputs.length);
		for (let i = 0; i < rows; i++) {
			const inp = def.inputs[i], out = def.outputs[i];
			const inCell = h("div", { class: "flow-in" }), outCell = h("div", { class: "flow-out" });
			if (inp) {
				inCell.append(this.pinDot(node.id, inp, "in"), h("span", { class: "pin-label" }, inp.label ?? (inp.type === "exec" && inp.name === "in" ? "" : inp.name)));
				const inParam = inp.type !== "exec" && !wired.has(`${node.id}:${inp.name}`) ? def.params.find((p) => p.name === inp.name) : void 0;
				if (inParam) inCell.append(this.paramEditor(v, node.id, inParam));
			}
			if (out) {
				outCell.append(h("span", { class: "pin-label" }, out.label ?? (out.type === "exec" && out.name === "out" ? "" : out.name)), this.pinDot(node.id, out, "out"));
				v.outs.set(out.name, outCell);
			}
			body.append(h("div", { class: "flow-row" }, inCell, outCell));
		}
		for (const p of def.params.filter((p) => !def.inputs.some((i) => i.name === p.name))) body.append(h("label", { class: "flow-param" }, h("span", {}, p.label ?? p.name), this.paramEditor(v, node.id, p)));
		el.append(body);
		v.body = body;
		return v;
	}
	pinDot(nodeId, pin, dir) {
		const dot = h("span", {
			class: `pin-dot pin-${pin.type} pin-${dir}`,
			"data-pin-node": nodeId,
			"data-pin": pin.name,
			"data-dir": dir,
			"data-type": pin.type,
			title: `${pin.name} (${pin.type})`
		});
		dot.style.setProperty("--pin-color", this.color(pin.type));
		dot.addEventListener("pointerdown", (e) => this.startWire(e, {
			node: nodeId,
			pin: pin.name,
			dir,
			type: pin.type
		}));
		return dot;
	}
	paramEditor(v, nodeId, p) {
		let el;
		switch (p.kind) {
			case "entity":
			case "enum": {
				const select = h("select");
				if (p.kind === "enum") select.append(...p.options.map((o) => h("option", { value: o }, o)));
				select.addEventListener("change", () => this.setParam(nodeId, p.name, select.value, "now"));
				el = select;
				break;
			}
			case "bool": {
				const box = h("input", { type: "checkbox" });
				box.addEventListener("change", () => this.setParam(nodeId, p.name, box.checked, "now"));
				el = box;
				break;
			}
			case "number": {
				const num = h("input", {
					type: "number",
					step: String(p.step ?? 1),
					min: p.min === void 0 ? void 0 : String(p.min)
				});
				num.addEventListener("input", () => {
					if (changed(num)) this.setParam(nodeId, p.name, Number(num.value), "later");
				});
				el = num;
				break;
			}
			case "string": {
				const text = h("input", {
					type: "text",
					placeholder: p.placeholder
				});
				text.addEventListener("input", () => {
					if (changed(text)) this.setParam(nodeId, p.name, text.value, "later");
				});
				el = text;
				break;
			}
		}
		el.addEventListener("pointerdown", stop);
		v.params.set(p.name, el);
		return el;
	}
	patchNode(v, node, def) {
		const nodeIssues = this.issuesByNode.get(node.id) ?? [];
		v.el.className = [
			"flow-node",
			`cat-${def?.category ?? "unknown"}`,
			this.selected.includes(node.id) ? "selected" : "",
			nodeIssues.some((i) => i.level === "error") ? "has-error" : nodeIssues.length ? "has-warning" : ""
		].join(" ");
		v.el.style.left = `${node.x}px`;
		v.el.style.top = `${node.y}px`;
		if (!def || !v.body) return;
		v.title.title = [def.description, ...nodeIssues.map((i) => `⚠ ${i.message}`)].join("\n");
		for (const p of def.params) {
			const el = v.params.get(p.name);
			if (!el) continue;
			const value = node.params[p.name];
			if (p.kind === "entity") this.patchEntitySelect(v, el, p, value);
			else if (p.kind === "bool") el.checked = !!value;
			else if (p.kind === "number") {
				const input = el;
				if (Number(input.value) !== Number(value) || input.value === "" && input !== document.activeElement) show(input, String(Number(value)));
			} else if (p.kind === "string") {
				if (el.value !== String(value)) show(el, String(value));
			} else if (el.value !== String(value)) el.value = String(value);
		}
		const values = this.o.pinValues;
		for (const out of def.outputs) {
			const cell = v.outs.get(out.name);
			if (!cell) continue;
			const key = `${node.id}:${out.name}`;
			const shown = values && out.type !== "exec" && key in values;
			let span = cell.querySelector(":scope > .pin-value");
			if (shown) {
				if (!span) {
					span = h("span", { class: "pin-value" });
					cell.prepend(span);
				}
				const text = formatPinValue(values[key]);
				if (span.textContent !== text) span.textContent = text;
			} else span?.remove();
		}
		const issueText = nodeIssues.map((i) => `${i.level}\n${i.message}`).join("\n\n");
		if (v.issueKey !== issueText) {
			v.issueKey = issueText;
			v.body.querySelectorAll(":scope > .flow-issue").forEach((el) => el.remove());
			v.body.append(...nodeIssues.map((i) => h("div", { class: `flow-issue ${i.level}` }, i.message)));
		}
	}
	patchEntitySelect(v, select, p, value) {
		const entities = this.o.entities;
		const known = typeof value === "string" && value !== "" && entities.known(value);
		const missing = !!value && !known;
		const groups = entities.groups(p.entities);
		const key = JSON.stringify([missing ? String(value) : null, groups]);
		if (v.entityKeys.get(p.name) !== key) {
			v.entityKeys.set(p.name, key);
			select.replaceChildren(h("option", { value: "" }, "— choose —"), ...missing ? [h("option", { value: String(value) }, "(deleted)")] : [], ...groups.map((g) => h("optgroup", { label: g.label }, ...g.items.map((e) => h("option", { value: e.value }, e.name)))));
		}
		select.className = missing ? "missing" : "";
		if (select.value !== String(value ?? "")) select.value = String(value ?? "");
	}
	renderToolbar(typesUsed) {
		const { graph, issues, pinColors } = this.o;
		this.fitButton.disabled = !graph.nodes.length;
		const errors = issues.filter((i) => i.level === "error").length;
		const warnings = issues.length - errors;
		const b = this.issuesButton;
		b.className = `flow-issues${errors ? " has-error" : warnings ? " has-warning" : ""}`;
		b.disabled = !issues.length;
		b.title = issues.map((i) => `${i.level}: ${i.message}`).join("\n");
		b.textContent = errors || warnings ? `${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}` : "No issues";
		const shown = [...Object.keys(pinColors), ...[...typesUsed].filter((t) => !(t in pinColors))].filter((t) => typesUsed.has(t));
		const key = JSON.stringify(shown.map((t) => [t, this.color(t)]));
		if (this.legendKey !== key) {
			this.legendKey = key;
			this.legend.replaceChildren(...shown.map((t) => {
				const swatch = h("i");
				swatch.style.background = this.color(t);
				return h("span", {}, swatch, t);
			}));
		}
	}
	renderMenu() {
		const menu = this.menu;
		if (!menu) {
			this.menuEl?.remove();
			this.menuEl = null;
			this.menuShown = null;
			return;
		}
		if (this.menuShown === menu) return;
		this.menuEl?.remove();
		this.menuShown = menu;
		const c = menu.connect;
		const el = h("div", { class: "flow-menu" });
		el.style.left = `${menu.screen.x}px`;
		el.style.top = `${menu.screen.y}px`;
		el.addEventListener("pointerdown", stop);
		const input = h("input", { placeholder: c ? `Connect ${c.type}…` : "Search nodes…" });
		const list = h("div", { class: "flow-menu-list" });
		const fits = (d) => !c || (c.dir === "out" ? d.inputs : d.outputs).some((p) => p.type === c.type);
		const matches = () => this.o.specs.filter((d) => fits(d) && `${d.title} ${d.category}`.toLowerCase().includes(input.value.toLowerCase()));
		const fill = () => {
			const found = matches();
			const groups = Object.keys(CATEGORY_LABEL).map((cat) => [cat, found.filter((d) => d.category === cat)]).filter(([, ds]) => ds.length);
			list.replaceChildren(...groups.map(([cat, ds]) => h("div", {}, h("div", { class: `flow-menu-cat cat-${cat}` }, CATEGORY_LABEL[cat]), ...ds.map((d) => {
				const b = h("button", { title: d.description }, d.title);
				b.addEventListener("click", () => this.addNode(d, menu.world, menu.connect));
				return b;
			}))));
			if (!groups.length) list.append(h("div", { class: "flow-menu-none" }, "No matching nodes"));
		};
		input.addEventListener("input", fill);
		input.addEventListener("keydown", (e) => {
			if (e.key === "Escape") this.setMenu(null);
			if (e.key === "Enter") {
				const first = matches()[0];
				if (first) this.addNode(first, menu.world, menu.connect);
			}
		});
		fill();
		el.append(input, list);
		this.element.append(el);
		this.menuEl = el;
		input.focus();
	}
};
export { DEFAULT_PIN_COLORS, FlowEditor, formatPinValue };
