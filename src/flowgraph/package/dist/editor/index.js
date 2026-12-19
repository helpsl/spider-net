import { i as specMap, n as defaultParams, r as findPin } from "../spec.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
// src/editor/FlowEditor.tsx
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
var newId = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
function wirePath(a, b) {
	const k = Math.max(50, Math.min(160, Math.abs(b.x - a.x) * .5 + (b.x < a.x ? 80 : 0)));
	return `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}`;
}
function isTextField(t) {
	return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
}
function FlowEditor({ graph, specs, issues, onChange, tracer, pinColors = DEFAULT_PIN_COLORS, entities = NO_ENTITIES, pinValues }) {
	const NODE_DEF_MAP = useMemo(() => specMap(specs), [specs]);
	const WIRE_COLORS = pinColors;
	const color = (t) => WIRE_COLORS[t] ?? FALLBACK_COLOR;
	const rootRef = useRef(null);
	const worldRef = useRef(null);
	const graphRef = useRef(graph);
	graphRef.current = graph;
	const [view, setView] = useState({
		x: 40,
		y: 40,
		zoom: 1
	});
	const viewRef = useRef(view);
	viewRef.current = view;
	const [selected, setSelected] = useState([]);
	const [selectedEdge, setSelectedEdge] = useState(null);
	const [pending, setPending] = useState(null);
	const [menu, setMenu] = useState(null);
	const issuesByNode = useMemo(() => {
		const m = /* @__PURE__ */ new Map();
		for (const i of issues) if (i.node) m.set(i.node, [...m.get(i.node) ?? [], i]);
		return m;
	}, [issues]);
	const badEdges = useMemo(() => new Set(issues.filter((i) => i.edge).map((i) => i.edge)), [issues]);
	const toWorld = (clientX, clientY) => {
		const r = rootRef.current.getBoundingClientRect();
		const v = viewRef.current;
		return {
			x: (clientX - r.left - v.x) / v.zoom,
			y: (clientY - r.top - v.y) / v.zoom
		};
	};
	const pinEl = (a) => worldRef.current?.querySelector(`[data-pin-node="${a.node}"][data-pin="${a.pin}"][data-dir="${a.dir}"]`);
	const anchorPos = (el) => {
		const w = worldRef.current.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		const z = viewRef.current.zoom;
		return {
			x: (r.left + r.width / 2 - w.left) / z,
			y: (r.top + r.height / 2 - w.top) / z
		};
	};
	useLayoutEffect(() => {
		const world = worldRef.current;
		if (!world) return;
		for (const e of graph.edges) {
			const a = pinEl({
				...e.from,
				dir: "out"
			}), b = pinEl({
				...e.to,
				dir: "in"
			});
			const d = a && b ? wirePath(anchorPos(a), anchorPos(b)) : "";
			world.querySelectorAll(`[data-edge="${e.id}"]`).forEach((p) => p.setAttribute("d", d));
		}
		const tmp = world.querySelector(".flow-wire-pending");
		if (tmp && pending) {
			const el = pinEl(pending.anchor);
			if (el) {
				const p = anchorPos(el);
				tmp.setAttribute("d", pending.anchor.dir === "out" ? wirePath(p, pending.mouse) : wirePath(pending.mouse, p));
			}
		}
	});
	useEffect(() => tracer.subscribe((ev) => {
		const world = worldRef.current;
		if (!world) return;
		if (ev.kind === "edge") world.querySelector(`.flow-wire[data-edge="${ev.edge}"]`)?.animate([{
			strokeWidth: 7,
			stroke: "#fde047"
		}, { strokeWidth: 2 }], {
			duration: 700,
			easing: "ease-out"
		});
		else if (ev.node) {
			const color = ev.kind === "error" ? "#ef4444" : "#fde047";
			world.querySelector(`[data-node-id="${ev.node}"]`)?.animate([{ boxShadow: `0 0 0 4px ${color}, 2px 2px 15px #000` }, { boxShadow: "0 0 0 0 transparent, 2px 2px 15px #000" }], {
				duration: ev.kind === "error" ? 1500 : 700,
				easing: "ease-out"
			});
		}
	}), [tracer]);
	useEffect(() => {
		const root = rootRef.current;
		const onWheel = (e) => {
			if (e.target.closest(".flow-menu")) return;
			e.preventDefault();
			const r = root.getBoundingClientRect();
			const v = viewRef.current;
			const zoom = Math.max(.3, Math.min(2, v.zoom * Math.exp(-e.deltaY * .0015)));
			const mx = e.clientX - r.left, my = e.clientY - r.top;
			setView({
				zoom,
				x: mx - (mx - v.x) / v.zoom * zoom,
				y: my - (my - v.y) / v.zoom * zoom
			});
		};
		root.addEventListener("wheel", onWheel, { passive: false });
		return () => root.removeEventListener("wheel", onWheel);
	}, []);
	const update = (fn, commit) => onChange(fn(graphRef.current), commit);
	const setParam = (nodeId, name, value, commit) => update((g) => ({
		...g,
		nodes: g.nodes.map((n) => n.id === nodeId ? {
			...n,
			params: {
				...n.params,
				[name]: value
			}
		} : n)
	}), commit);
	const deleteSelection = () => {
		if (selected.length) {
			const del = new Set(selected);
			update((g) => ({
				nodes: g.nodes.filter((n) => !del.has(n.id)),
				edges: g.edges.filter((e) => !del.has(e.from.node) && !del.has(e.to.node))
			}), "now");
			setSelected([]);
		} else if (selectedEdge) {
			update((g) => ({
				...g,
				edges: g.edges.filter((e) => e.id !== selectedEdge)
			}), "now");
			setSelectedEdge(null);
		}
	};
	const connect = (g, a, b) => {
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
	};
	const addNode = (def, at, connectTo) => {
		const node = {
			id: newId("n"),
			type: def.type,
			x: Math.round(at.x),
			y: Math.round(at.y),
			params: defaultParams(def)
		};
		let g = {
			...graphRef.current,
			nodes: [...graphRef.current.nodes, node]
		};
		if (connectTo) {
			const pin = (connectTo.dir === "out" ? def.inputs : def.outputs).find((p) => p.type === connectTo.type);
			if (pin) g = connect(g, connectTo, {
				node: node.id,
				pin: pin.name,
				dir: connectTo.dir === "out" ? "in" : "out",
				type: pin.type
			}) ?? g;
		}
		onChange(g, "now");
		setSelected([node.id]);
		setMenu(null);
	};
	const startPan = (e) => {
		const start = {
			x: e.clientX,
			y: e.clientY
		}, v0 = viewRef.current;
		let moved = false;
		const move = (ev) => {
			const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
			if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
			setView({
				...v0,
				x: v0.x + dx,
				y: v0.y + dy
			});
		};
		const up = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			if (!moved) {
				setSelected([]);
				setSelectedEdge(null);
			}
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
	};
	const startNodeDrag = (e, id) => {
		e.stopPropagation();
		const sel = e.shiftKey ? selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id] : selected.includes(id) ? selected : [id];
		setSelected(sel);
		setSelectedEdge(null);
		const startPos = new Map(graphRef.current.nodes.filter((n) => sel.includes(n.id)).map((n) => [n.id, {
			x: n.x,
			y: n.y
		}]));
		const start = {
			x: e.clientX,
			y: e.clientY
		};
		let moved = false;
		const move = (ev) => {
			const z = viewRef.current.zoom;
			const dx = (ev.clientX - start.x) / z, dy = (ev.clientY - start.y) / z;
			if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
			if (!moved) return;
			update((g) => ({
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
		};
		const up = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			if (moved) update((g) => g, "now");
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
	};
	const startWire = (e, anchor) => {
		e.stopPropagation();
		e.preventDefault();
		let from = anchor;
		let changed = false;
		if (anchor.dir === "in") {
			const existing = [...graphRef.current.edges].reverse().find((ed) => ed.to.node === anchor.node && ed.to.pin === anchor.pin);
			if (existing) {
				update((g) => ({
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
		setPending({
			anchor: from,
			mouse: toWorld(e.clientX, e.clientY),
			changed
		});
		const move = (ev) => setPending((p) => p && {
			...p,
			mouse: toWorld(ev.clientX, ev.clientY)
		});
		const up = (ev) => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			setPending(null);
			const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-pin]");
			if (target) {
				const t = {
					node: target.dataset.pinNode,
					pin: target.dataset.pin,
					dir: target.dataset.dir,
					type: target.dataset.type
				};
				const g = connect(graphRef.current, from, t);
				if (g) {
					onChange(g, "now");
					return;
				}
			} else if (!document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".flow-node")) {
				const r = rootRef.current.getBoundingClientRect();
				setMenu({
					screen: {
						x: ev.clientX - r.left,
						y: ev.clientY - r.top
					},
					world: toWorld(ev.clientX, ev.clientY),
					connect: from
				});
			}
			if (changed) update((g) => g, "now");
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
	};
	const openMenuAt = (clientX, clientY) => {
		const r = rootRef.current.getBoundingClientRect();
		setMenu({
			screen: {
				x: clientX - r.left,
				y: clientY - r.top
			},
			world: toWorld(clientX, clientY)
		});
	};
	const centerOn = (nodes) => {
		if (!nodes.length || !rootRef.current) return;
		const r = rootRef.current.getBoundingClientRect();
		const minX = Math.min(...nodes.map((n) => n.x)), minY = Math.min(...nodes.map((n) => n.y));
		const maxX = Math.max(...nodes.map((n) => n.x + 220)), maxY = Math.max(...nodes.map((n) => n.y + 120));
		const zoom = Math.max(.3, Math.min(1, Math.min(r.width / (maxX - minX + 80), r.height / (maxY - minY + 80))));
		setView({
			zoom,
			x: r.width / 2 - (minX + maxX) / 2 * zoom,
			y: r.height / 2 - (minY + maxY) / 2 * zoom
		});
	};
	const [issueCursor, setIssueCursor] = useState(0);
	const gotoNextIssue = () => {
		const withNode = issues.filter((i) => i.node || i.edge);
		if (!withNode.length) return;
		const i = withNode[issueCursor % withNode.length];
		setIssueCursor((c) => c + 1);
		const nodeId = i.node ?? graph.edges.find((e) => e.id === i.edge)?.to.node;
		const n = graph.nodes.find((n) => n.id === nodeId);
		if (n) {
			centerOn([n]);
			setSelected([n.id]);
		}
	};
	const errors = issues.filter((i) => i.level === "error").length;
	const warnings = issues.length - errors;
	const wiredInputs = useMemo(() => new Set(graph.edges.map((e) => `${e.to.node}:${e.to.pin}`)), [graph.edges]);
	const entityOptions = (kinds) => entities.groups(kinds).map((g) => /* @__PURE__ */ jsx("optgroup", {
		label: g.label,
		children: g.items.map((e) => /* @__PURE__ */ jsx("option", {
			value: e.value,
			children: e.name
		}, e.value))
	}, g.kind));
	const paramEditor = (node, p) => {
		const v = node.params[p.name];
		const stop = (e) => e.stopPropagation();
		switch (p.kind) {
			case "entity": {
				const known = typeof v === "string" && v !== "" && entities.known(v);
				return /* @__PURE__ */ jsxs("select", {
					value: String(v ?? ""),
					className: v && !known ? "missing" : "",
					onPointerDown: stop,
					onChange: (e) => setParam(node.id, p.name, e.target.value, "now"),
					children: [
						/* @__PURE__ */ jsx("option", {
							value: "",
							children: "— choose —"
						}),
						v && !known && /* @__PURE__ */ jsx("option", {
							value: String(v),
							children: "(deleted)"
						}),
						entityOptions(p.entities)
					]
				});
			}
			case "enum": return /* @__PURE__ */ jsx("select", {
				value: String(v),
				onPointerDown: stop,
				onChange: (e) => setParam(node.id, p.name, e.target.value, "now"),
				children: p.options.map((o) => /* @__PURE__ */ jsx("option", {
					value: o,
					children: o
				}, o))
			});
			case "bool": return /* @__PURE__ */ jsx("input", {
				type: "checkbox",
				checked: !!v,
				onPointerDown: stop,
				onChange: (e) => setParam(node.id, p.name, e.target.checked, "now")
			});
			case "number": return /* @__PURE__ */ jsx("input", {
				type: "number",
				value: Number(v),
				step: p.step ?? 1,
				min: p.min,
				onPointerDown: stop,
				onChange: (e) => setParam(node.id, p.name, Number(e.target.value), "later")
			});
			case "string": return /* @__PURE__ */ jsx("input", {
				type: "text",
				value: String(v),
				placeholder: p.placeholder,
				onPointerDown: stop,
				onChange: (e) => setParam(node.id, p.name, e.target.value, "later")
			});
		}
	};
	const pinDot = (node, pin, dir) => /* @__PURE__ */ jsx("span", {
		className: `pin-dot pin-${pin.type} pin-${dir}`,
		style: { "--pin-color": color(pin.type) },
		"data-pin-node": node.id,
		"data-pin": pin.name,
		"data-dir": dir,
		"data-type": pin.type,
		title: `${pin.name} (${pin.type})`,
		onPointerDown: (e) => startWire(e, {
			node: node.id,
			pin: pin.name,
			dir,
			type: pin.type
		})
	});
	const renderNode = (node) => {
		const def = NODE_DEF_MAP[node.type];
		const nodeIssues = issuesByNode.get(node.id) ?? [];
		const cls = [
			"flow-node",
			`cat-${def?.category ?? "unknown"}`,
			selected.includes(node.id) ? "selected" : "",
			nodeIssues.some((i) => i.level === "error") ? "has-error" : nodeIssues.length ? "has-warning" : ""
		].join(" ");
		if (!def) return /* @__PURE__ */ jsx("div", {
			className: cls,
			"data-node-id": node.id,
			style: {
				left: node.x,
				top: node.y
			},
			children: /* @__PURE__ */ jsxs("div", {
				className: "flow-node-title",
				onPointerDown: (e) => startNodeDrag(e, node.id),
				children: ["Unknown: ", node.type]
			})
		}, node.id);
		const rows = Math.max(def.inputs.length, def.outputs.length);
		const paramOnly = def.params.filter((p) => !def.inputs.some((i) => i.name === p.name));
		return /* @__PURE__ */ jsxs("div", {
			className: cls,
			"data-node-id": node.id,
			style: {
				left: node.x,
				top: node.y
			},
			children: [/* @__PURE__ */ jsx("div", {
				className: "flow-node-title",
				onPointerDown: (e) => startNodeDrag(e, node.id),
				title: [def.description, ...nodeIssues.map((i) => `⚠ ${i.message}`)].join("\n"),
				children: def.title
			}), /* @__PURE__ */ jsxs("div", {
				className: "flow-node-body",
				children: [
					Array.from({ length: rows }, (_, i) => {
						const inp = def.inputs[i], out = def.outputs[i];
						const inParam = inp && inp.type !== "exec" && !wiredInputs.has(`${node.id}:${inp.name}`) ? def.params.find((p) => p.name === inp.name) : void 0;
						return /* @__PURE__ */ jsxs("div", {
							className: "flow-row",
							children: [/* @__PURE__ */ jsx("div", {
								className: "flow-in",
								children: inp && /* @__PURE__ */ jsxs(Fragment, { children: [
									pinDot(node, inp, "in"),
									/* @__PURE__ */ jsx("span", {
										className: "pin-label",
										children: inp.label ?? (inp.type === "exec" && inp.name === "in" ? "" : inp.name)
									}),
									inParam && paramEditor(node, inParam)
								] })
							}), /* @__PURE__ */ jsx("div", {
								className: "flow-out",
								children: out && /* @__PURE__ */ jsxs(Fragment, { children: [
									pinValues && out.type !== "exec" && `${node.id}:${out.name}` in pinValues && /* @__PURE__ */ jsx("span", {
										className: "pin-value",
										children: formatPinValue(pinValues[`${node.id}:${out.name}`])
									}),
									/* @__PURE__ */ jsx("span", {
										className: "pin-label",
										children: out.label ?? (out.type === "exec" && out.name === "out" ? "" : out.name)
									}),
									pinDot(node, out, "out")
								] })
							})]
						}, i);
					}),
					paramOnly.map((p) => /* @__PURE__ */ jsxs("label", {
						className: "flow-param",
						children: [/* @__PURE__ */ jsx("span", { children: p.label ?? p.name }), paramEditor(node, p)]
					}, p.name)),
					nodeIssues.map((i, k) => /* @__PURE__ */ jsx("div", {
						className: `flow-issue ${i.level}`,
						children: i.message
					}, k))
				]
			})]
		}, node.id);
	};
	const edgeType = (e) => {
		const n = graph.nodes.find((n) => n.id === e.from.node);
		return n && NODE_DEF_MAP[n.type] && findPin(NODE_DEF_MAP[n.type], e.from.pin, "out")?.type || "exec";
	};
	const typesUsed = /* @__PURE__ */ new Set([...graph.edges.map(edgeType), ...pending ? [pending.anchor.type] : []]);
	return /* @__PURE__ */ jsxs("div", {
		className: "flow-editor",
		ref: rootRef,
		tabIndex: 0,
		style: {
			backgroundPosition: `${view.x}px ${view.y}px`,
			backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`
		},
		onPointerDown: (e) => {
			rootRef.current?.focus({ preventScroll: true });
			if (e.button === 2) return;
			if (!e.target.closest(".flow-node, .flow-menu, .flow-toolbar, .flow-wire-hit")) {
				setMenu(null);
				startPan(e);
			}
		},
		onContextMenu: (e) => {
			if (e.target.closest(".flow-node, .flow-menu")) return;
			e.preventDefault();
			openMenuAt(e.clientX, e.clientY);
		},
		onKeyDown: (e) => {
			if (isTextField(e.target)) return;
			if (e.key === "Delete" || e.key === "Backspace") {
				e.preventDefault();
				e.stopPropagation();
				deleteSelection();
			}
			if (e.key === "Escape") {
				setMenu(null);
				setSelected([]);
				setSelectedEdge(null);
			}
		},
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "flow-world",
				ref: worldRef,
				style: { transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` },
				children: [/* @__PURE__ */ jsxs("svg", {
					className: "flow-wires",
					children: [
						/* @__PURE__ */ jsxs("defs", { children: [[.../* @__PURE__ */ new Set([...Object.keys(WIRE_COLORS), ...typesUsed])].map((t) => [t, color(t)]).map(([t, c]) => /* @__PURE__ */ jsxs("g", { children: [/* @__PURE__ */ jsx("marker", {
							id: `flow-arrow-${t}`,
							viewBox: "0 0 10 10",
							refX: "8",
							refY: "5",
							markerWidth: "5",
							markerHeight: "5",
							orient: "auto",
							fill: c,
							children: /* @__PURE__ */ jsx("path", { d: "M 0 0 L 10 5 L 0 10 z" })
						}), /* @__PURE__ */ jsx("marker", {
							id: `flow-dot-${t}`,
							viewBox: "0 0 10 10",
							refX: "5",
							refY: "5",
							markerWidth: "4",
							markerHeight: "4",
							fill: c,
							children: /* @__PURE__ */ jsx("circle", {
								cx: "5",
								cy: "5",
								r: "5"
							})
						})] }, t)), /* @__PURE__ */ jsx("marker", {
							id: "flow-arrow-bad",
							viewBox: "0 0 10 10",
							refX: "8",
							refY: "5",
							markerWidth: "5",
							markerHeight: "5",
							orient: "auto",
							fill: "#ef4444",
							children: /* @__PURE__ */ jsx("path", { d: "M 0 0 L 10 5 L 0 10 z" })
						})] }),
						graph.edges.map((e) => {
							const t = edgeType(e);
							const bad = badEdges.has(e.id);
							const stroke = bad ? "#ef4444" : color(t);
							return /* @__PURE__ */ jsxs("g", { children: [/* @__PURE__ */ jsx("path", {
								className: "flow-wire-hit",
								"data-edge": e.id,
								onPointerDown: (ev) => {
									ev.stopPropagation();
									setSelectedEdge(e.id);
									setSelected([]);
									rootRef.current?.focus();
								}
							}), /* @__PURE__ */ jsx("path", {
								className: `flow-wire${selectedEdge === e.id ? " selected" : ""}${bad ? " bad" : ""}`,
								"data-edge": e.id,
								stroke,
								markerStart: `url(#flow-dot-${t})`,
								markerEnd: bad ? "url(#flow-arrow-bad)" : `url(#flow-arrow-${t})`
							})] }, e.id);
						}),
						pending && /* @__PURE__ */ jsx("path", {
							className: "flow-wire flow-wire-pending",
							stroke: color(pending.anchor.type),
							markerEnd: `url(#flow-arrow-${pending.anchor.type})`
						})
					]
				}), graph.nodes.map(renderNode)]
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "flow-toolbar",
				children: [
					/* @__PURE__ */ jsx("button", {
						onClick: (e) => {
							const r = e.target.getBoundingClientRect();
							openMenuAt(r.left, r.bottom + 4);
						},
						children: "+ Node"
					}),
					/* @__PURE__ */ jsx("button", {
						onClick: () => centerOn(graph.nodes),
						disabled: !graph.nodes.length,
						children: "Fit"
					}),
					/* @__PURE__ */ jsx("button", {
						className: `flow-issues${errors ? " has-error" : warnings ? " has-warning" : ""}`,
						onClick: gotoNextIssue,
						disabled: !issues.length,
						title: issues.map((i) => `${i.level}: ${i.message}`).join("\n"),
						children: errors || warnings ? `${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}` : "No issues"
					}),
					/* @__PURE__ */ jsx("span", {
						className: "flow-legend",
						children: [...Object.keys(WIRE_COLORS), ...[...typesUsed].filter((t) => !(t in WIRE_COLORS))].filter((t) => typesUsed.has(t)).map((t) => /* @__PURE__ */ jsxs("span", { children: [/* @__PURE__ */ jsx("i", { style: { background: color(t) } }), t] }, t))
					})
				]
			}),
			graph.nodes.length === 0 && !menu && /* @__PURE__ */ jsx("div", {
				className: "flow-empty",
				children: "Right-click (or “+ Node”) to add a node. Drag from a pin to wire it up."
			}),
			menu && /* @__PURE__ */ jsx(AddMenu, {
				specs,
				menu,
				onPick: (def) => addNode(def, menu.world, menu.connect),
				onClose: () => setMenu(null)
			})
		]
	});
}
function AddMenu({ specs, menu, onPick, onClose }) {
	const [q, setQ] = useState("");
	const c = menu.connect;
	const fits = (d) => !c || (c.dir === "out" ? d.inputs : d.outputs).some((p) => p.type === c.type);
	const list = specs.filter((d) => fits(d) && `${d.title} ${d.category}`.toLowerCase().includes(q.toLowerCase()));
	const groups = Object.keys(CATEGORY_LABEL).map((cat) => [cat, list.filter((d) => d.category === cat)]).filter(([, ds]) => ds.length);
	return /* @__PURE__ */ jsxs("div", {
		className: "flow-menu",
		style: {
			left: menu.screen.x,
			top: menu.screen.y
		},
		onPointerDown: (e) => e.stopPropagation(),
		children: [/* @__PURE__ */ jsx("input", {
			autoFocus: true,
			placeholder: c ? `Connect ${c.type}…` : "Search nodes…",
			value: q,
			onChange: (e) => setQ(e.target.value),
			onKeyDown: (e) => {
				if (e.key === "Escape") onClose();
				if (e.key === "Enter" && list[0]) onPick(list[0]);
			}
		}), /* @__PURE__ */ jsxs("div", {
			className: "flow-menu-list",
			children: [groups.map(([cat, ds]) => /* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("div", {
				className: `flow-menu-cat cat-${cat}`,
				children: CATEGORY_LABEL[cat]
			}), ds.map((d) => /* @__PURE__ */ jsx("button", {
				title: d.description,
				onClick: () => onPick(d),
				children: d.title
			}, d.type))] }, cat)), !groups.length && /* @__PURE__ */ jsx("div", {
				className: "flow-menu-none",
				children: "No matching nodes"
			})]
		})]
	});
}
export { DEFAULT_PIN_COLORS, FlowEditor, formatPinValue };
