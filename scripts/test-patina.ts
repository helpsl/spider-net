/**
 * Checks the Patina page's graph (src/patina/Graph.ts) against the library itself
 * (src/patina/package/): every built-in material comes back from the graph as it went in,
 * wired as Patina's own graph has it, and what the editor's changes make of it bakes.
 *
 *   node scripts/test-patina.ts
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Patina, type Material } from '@helpsl/patina';
import { ConditionsId, InputsId, MaterialGraph, MaterialId, OutputsId, SurfaceId } from '../src/patina/Graph.ts';

const patina = await Patina.load(await readFile(new URL('../src/patina/package/patina.wasm', import.meta.url)));
const sample = JSON.parse(await readFile(new URL('test-patina-sample.json', import.meta.url), 'utf8')) as Material;
const types = patina.stageTypes();
const { subflows, conditions } = patina.subflows();
const surface = patina.materialGraph('worn_paint').nodes[0].outputs.filter((name) => name !== 'solid');
const open = (material: string | Material) => {
  const graph = new MaterialGraph(types, surface, subflows, conditions);
  graph.load(patina.materialStages(material));
  return graph;
};
/** The graph as the editor would give it back, changed. */
const edit = (graph: MaterialGraph, change: (g: ReturnType<MaterialGraph['graph']>) => void) => {
  const shown = structuredClone(graph.graph());
  change(shown);
  graph.edit(shown);
  return graph;
};
const node = (graph: MaterialGraph, name: string, layer = false) => {
  const makes = new Set(graph.graph().edges.filter((e) => e.from.pin === 'look').map((e) => e.from.node));
  return graph.graph().nodes.find((n) => n.params.name === name && makes.has(n.id) === layer)!;
};
const stage = (graph: MaterialGraph, name: string) => patina.materialStages(graph.toMaterial()).stages.find((s) => s.name === name)!;

for (const name of patina.builtins()) {
  const material = patina.materialStages(name);
  const graph = open(name);
  const theirFlows = material.library ? patina.subflows(material).subflows : subflows;
  // (but for what is what it would be anyway)
  const standard = (type: string) => new Map((theirFlows.find((s) => s.type === type) ?? types.find((t) => t.type === type))!.properties.map((p) => [p.name, JSON.stringify(p.default)]));
  const told = { ...material, stages: material.stages.map((s) => Object.fromEntries(Object.entries(s).filter(([key, value]) => standard(s.type).get(key) !== JSON.stringify(value)))) };
  assert.deepEqual(patina.materialStages(graph.toMaterial()), told, `${name} comes back`);
  // The wires: Patina's, but for what every map reads (the solid), a wire a property (here a pin a name) and the layers' own ids.
  const theirs = patina.materialGraph(name);
  const stageOf = new Map(theirs.nodes.map((n) => [n.id, n.stage < 0 ? n.id : String(n.stage)]));
  // (a sub-flow's outputs: there as they are read, NAME and NAME_output; here a pin has the output's own name)
  const pin = (from: string, output: string) => {
    const { type, name } = material.stages[Number(stageOf.get(from))] ?? {};
    const outputs = theirFlows.find((s) => s.type === type)?.outputs;
    return !outputs || output === 'look' ? output : output === name ? outputs[0] : output.slice(String(name).length + 1);
  };
  const wanted = new Set(theirs.edges.filter((e) => e.output !== 'solid').map((e) => `${stageOf.get(e.from)}.${pin(e.from, e.output)}>${stageOf.get(e.to)}`));
  const { nodes, edges } = graph.graph();
  const specs = new Map(graph.specs().map((s) => [s.type, s]));
  const index = new Map(nodes.filter((n) => n.id !== SurfaceId && n.id !== MaterialId).map((n, i) => [n.id, String(i)]));
  const ours = new Set(edges.map((e) => `${index.get(e.from.node) ?? e.from.node}.${specs.get(e.from.node)!.outputs.find((p) => p.name === e.from.pin)!.label}>${index.get(e.to.node) ?? e.to.node}`));
  assert.deepEqual([...ours].sort(), [...wanted].sort(), `${name}'s wires`);
  for (const e of edges)
    assert(specs.get(e.to.node)!.inputs.some((p) => p.name === e.to.pin), `${name}: ${e.id} has its pin`);
}

// A pin wired to another stage: its name in the expressions.
let graph = open(sample);
edit(graph, (g) => {
  const wire = g.edges.find((e) => e.to.node === node(graph, 'grime').id && e.to.pin === 'in:smudge')!;
  wire.from = { node: node(graph, 'fine').id, pin: 'out:0' };
  wire.id = 'e-new';
});
assert.match(String(stage(graph, 'grime').expression), /0\.3 \* fine/);
// Unwired: 0.
edit(graph, (g) => { g.edges = g.edges.filter((e) => !(e.to.node === node(graph, 'grime').id && e.to.pin === 'in:fine')); });
assert.match(String(stage(graph, 'grime').expression), /0\.3 \* 0 /);
// Renamed, a letter at a time: what reads it follows, the runtime detail layer too.
for (const name of ['m', 'mi', 'mid'])
  edit(graph, (g) => { g.nodes.find((n) => n.params.name === 'medium' || /^m(i|id)?$/.test(String(n.params.name)))!.params.name = name; });
assert.match(String(stage(graph, 'rub').expression), /0\.4 \* mid\)/);
edit(graph, (g) => { g.nodes.find((n) => n.params.name === 'cutCoarse')!.params.name = 'coarse'; });
assert.match(String(stage(graph, 'cut').expression), /^coarse \+/);
patina.materialGraph(graph.toMaterial());
// A new value from the menu, wired as it is made; then into a layer's masks.
edit(graph, (g) => {
  const { params } = graph.specs().find((s) => s.type === 'value')!;
  g.nodes.push({ id: 'n-1', type: 'value', x: 0, y: 0, params: Object.fromEntries(params.map((p) => [p.name, 'default' in p ? p.default : ''])) });
  g.edges.push({ id: 'e-1', from: { node: node(graph, 'broad').id, pin: 'out:0' }, to: { node: 'n-1', pin: 'add' } });
});
assert.equal(stage(graph, 'value1').expression, 'broad');
edit(graph, (g) => { g.edges.push({ id: 'e-2', from: { node: 'n-1', pin: 'out:0' }, to: { node: node(graph, 'dirt', true).id, pin: 'add' } }); });
assert.deepEqual(stage(graph, 'dirt').roughness, { to: 0.88, mask: '(clamp01(grime * 0.8)) * value1' });
// A layer painted after another one, and a new one, under the mask that is drawn last.
edit(graph, (g) => {
  const metal = node(graph, 'metal', true).id, dirt = node(graph, 'dirt', true).id;
  g.edges = g.edges.filter((e) => !(e.to.node === dirt && e.to.pin === 'below'));
  g.edges.push({ id: 'e-3', from: { node: metal, pin: 'look' }, to: { node: dirt, pin: 'below' } });
  g.nodes.push({ id: 'n-2', type: 'layer', x: 0, y: 0, params: {} });
});
const layers = patina.materialStages(graph.toMaterial()).stages.filter((s) => s.type === 'layer' || s.type === 'mask').map((s) => s.name);
assert.deepEqual(layers, ['paint', 'polished', 'grease', 'scratched', 'primer', 'metal', 'dirt', 'scratched metal', 'layer1', 'dust']);
// A stage used before it is made is put in its place; undone, all is as it was.
const before = graph.snapshot();
edit(graph, (g) => { g.nodes.find((n) => n.params.name === 'broad')!.params.expression = 'grain'; });
patina.materialGraph(graph.toMaterial());
graph.restore(before);
assert.equal(graph.snapshot(), before);
// An error is shown at its node.
edit(graph, (g) => { g.nodes.find((n) => n.params.name === 'grease')!.params['albedo.mask'] = 'nothing'; });
assert.throws(() => patina.materialGraph(graph.toMaterial()), (error: Error) => {
  const issue = graph.issue(error.message);
  assert.equal(issue.node, node(graph, 'grease', true).id);
  assert.match(issue.message, /no map or let named nothing/);
  return true;
});

// ---- sub-flows and growths

const plain = (material: Material) => patina.materialGraph(material);
const pinsOf = (graph: MaterialGraph, id: string) => graph.specs().find((s) => s.type === id)!;
// Every built-in one opened, laid out, and unchanged by that; each has its inputs' wires.
for (const f of subflows.filter((s) => !s.material)) {
  graph = open({ stages: [{ type: 'layer', name: 'base', albedo: 'vec(0.5, 0.5, 0.5)', roughness: 0.5 }, { type: f.type, name: 'it' }] });
  assert.equal(pinsOf(graph, node(graph, 'it', f.makes === 'layer').id).outputs.length, f.outputs.length + (f.makes === 'layer' ? 1 : 0));
  assert(graph.enter(node(graph, 'it', f.makes === 'layer').id));
  const { nodes, edges } = graph.graph(), specs = new Map(graph.specs().map((s) => [s.type, s]));
  assert(nodes.some((n) => n.id === InputsId) && nodes.some((n) => n.id === OutputsId));
  assert.equal(edges.some((e) => e.from.node === ConditionsId) || f.growth, f.growth, `${f.type} and the conditions`);
  for (const e of edges)
    assert(specs.get(e.to.node)!.inputs.some((x) => x.name === e.to.pin) && specs.get(e.from.node)!.outputs.some((x) => x.name === e.from.pin), `${f.type}: ${e.id} has its pins`);
  for (const { name } of f.definition.inputs ? graph.about()!.inputs : [])
    assert(edges.some((e) => e.from.node === InputsId && specs.get(InputsId)!.outputs.find((x) => x.name === e.from.pin)!.label === name) || graph.about()!.inputs.some((i) => String(i.default).includes(name)), `${f.type}: its ${name} is wired`);
  assert(!graph.toMaterial().library, `${f.type} opened isn't changed`);
  // Moved about: still the built-in's.
  edit(graph, (g) => { g.nodes[0].x += 50; });
  assert(!graph.toMaterial().library && !graph.about()!.own);
  // Written out as the material's own: it bakes the same stages.
  graph.describeSubflow('mine');
  assert.deepEqual(Object.keys(graph.toMaterial().library!), [f.type]);
  plain(graph.toMaterial());
}

// Two growths, each told where; a wire is all of an input, and without one it is the default.
graph = open({ stages: [{ type: 'layer', name: 'base', albedo: 'vec(0.5, 0.5, 0.5)', roughness: 0.5 }, { type: 'tops', name: 'up' }] });
const moss = graph.put('moss', { amount: 0.6, colour: [0.1, 0.2, 0.3] }), other = graph.put('moss');
edit(graph, (g) => { g.edges.push({ id: 'w', from: { node: node(graph, 'up').id, pin: 'out:0' }, to: { node: moss, pin: 'set:where' } }); });
assert.deepEqual(stage(graph, 'moss1'), { type: 'moss', name: 'moss1', where: 'up', amount: 0.6, colour: [0.1, 0.2, 0.3] });
assert.deepEqual(stage(graph, 'moss2'), { type: 'moss', name: 'moss2', seed: 1 });
assert(graph.grows() && graph.settings().length === 3 && graph.settings().find((x) => x.id === moss)!.conditions.some((c) => c.name === 'wetness'));
edit(graph, (g) => { g.edges.push({ id: 'c', from: { node: ConditionsId, pin: `out:${conditions.findIndex((c) => c.name === 'light')}` }, to: { node: other, pin: 'set:where' } }); });
assert.equal(stage(graph, 'moss2').where, 'light');
edit(graph, (g) => { g.edges = g.edges.filter((e) => !(e.to.node === other && e.to.pin === 'set:where')); });
assert.equal(stage(graph, 'moss2').where, undefined);
graph.set(other, 'wetness', 0.9);
assert.equal(stage(graph, 'moss2').wetness, 0.9);
// A copy of its own for one of them.
assert.equal(graph.separate(other), 'moss2');
assert.deepEqual([stage(graph, 'moss1').type, stage(graph, 'moss2').type], ['moss', 'moss2']);
plain(graph.toMaterial());

// Stages made a sub-flow: the same bake; what the others read of them its outputs, what they read its inputs.
const mesh = { positions: [0, 0, 0, 0.1, 0, 0, 0.1, 0.1, 0, 0, 0.1, 0, 0, 0, 0.05, 0, 0.1, 0.05], uvs: [0, 0, 0.1, 0, 0.1, 0.1, 0, 0.1, 0, 0, 0, 0.1], indices: [0, 1, 2, 0, 2, 3], faces: [0, 6] };
const look = (material: Material) => { const { albedo, pbr } = patina.bake(mesh, { material, texel: 0.002 }, { name: 'one' }).images; return Buffer.concat([albedo.rgba, pbr.rgba]); };
graph = open(sample);
const first = look(graph.toMaterial()), beforeWrap = graph.snapshot();
const made = graph.wrap(['grime', 'medium', 'fine'].map((n) => node(graph, n).id));
assert(look(graph.toMaterial()).equals(first), 'the same with a part of it in a sub-flow');
const pattern = graph.toMaterial().library!.pattern;
assert(pattern.stages.length === 3 && 'grimeAmount' in pattern.inputs! && 'medium' in pattern.outputs!);
// With layers in it.
graph.wrap(['primer', 'metal'].map((n) => node(graph, n, true).id));
assert(look(graph.toMaterial()).equals(first), 'the same with two of its layers in one');
// Inside it: an input and an output renamed, what uses it follows; its own name too; and a value of it shown.
assert(graph.enter(node(graph, made).id));
assert.equal(graph.about()!.uses, 1);
const { inputs, outputs } = graph.about()!;
assert.equal(graph.setInput(inputs.findIndex((i) => i.name === 'grimeAmount'), { ...inputs.find((i) => i.name === 'grimeAmount')!, name: 'dirt' }), '');
outputs.forEach((o, i) => assert.equal(graph.setOutput(i, { ...o, name: `${o.name}Out` }), ''));
assert.equal(graph.renameSubflow('soiling'), '');
assert.match(graph.renameSubflow('moss'), /already/);
assert.deepEqual(graph.path, [{ name: made, type: 'soiling' }]);
assert(look(graph.toMaterial()).equals(first), 'the same with its names changed');
assert(patina.bake(mesh, { material: { ...graph.toMaterial(), debug: [graph.valueName('grime')] }, texel: 0.004 }).images.masks);
// A new output wired from inside, there for the others.
edit(graph, (g) => { g.edges.push({ id: 'o', from: { node: SurfaceId, pin: 'out:0' }, to: { node: OutputsId, pin: 'add' } }); });
graph.show([]);
assert.equal(pinsOf(graph, node(graph, made).id).outputs.length, outputs.length + 1);
assert(look(graph.toMaterial()).equals(first));
// An output taken away: 0 where it was read. Undone, all is as it was.
graph.enter(node(graph, made).id);
graph.setOutput(0, undefined);
graph.show([]);
plain(graph.toMaterial());
graph.restore(beforeWrap);
assert.equal(graph.snapshot(), beforeWrap);
// What can't be one says why; one kept is there for another material, and goes with it.
assert.throws(() => graph.wrap([]), /Select/);
assert.throws(() => graph.wrap(['paint', 'metal'].map((n) => node(graph, n, true).id)), /another layer between/);
// Every material as a node over another: opened, its own graph; and nothing is changed by that.
const base: Material['stages'] = [{ type: 'layer', name: 'base', albedo: 'vec(0.5, 0.5, 0.5)', roughness: 0.5 }];
for (const name of patina.builtins()) {
  graph = open({ name: 'host', params: {}, stages: [...base, { type: name, name: 'it' }] });
  const before = graph.toMaterial();
  assert(graph.enter(node(graph, 'it', true).id) && graph.nested && !graph.about());
  const { nodes, edges } = graph.graph(), specs = new Map(graph.specs().map((s) => [s.type, s]));
  assert(nodes.some((n) => n.id === MaterialId) && nodes.length > 2);
  for (const e of edges)
    assert(specs.get(e.to.node)!.inputs.some((x) => x.name === e.to.pin) && specs.get(e.from.node)!.outputs.some((x) => x.name === e.from.pin), `${name}: ${e.id} has its pins`);
  assert.deepEqual(graph.toMaterial(), before, `${name} opened isn't changed`);
  // Changed: the host's own, and it still bakes.
  graph.material = { ...graph.material, description: 'mine' };
  assert.deepEqual(Object.keys(graph.toMaterial().library!), [name]);
  plain(graph.toMaterial());
  graph.show([]);
  assert.equal(graph.toMaterial().library![name].description, 'mine');
}
// Two over one another, each where it is told; one opened, and a sub-flow in it changed, in that material alone.
graph = open({ name: 'host', params: {}, stages: [...base, { type: 'tops', name: 'up' }] });
const painted = graph.put('worn_paint', { where: 'up', paint: [0.5, 0.1, 0.1] }), pane = graph.put('used_glass');
edit(graph, (g) => { g.edges.push({ id: 'm', from: { node: painted, pin: 'out:0' }, to: { node: pane, pin: 'set:where' } }); });
assert.equal(stage(graph, 'used_glass1').where, 'worn_paint1');
const whole = look(graph.toMaterial()), outside = graph.snapshot();
assert(graph.enter(painted));
const inside = graph.toMaterial();
graph.wrap(['uneven', 'hand'].map((n) => node(graph, n).id));
assert(look(graph.toMaterial()).equals(whole), 'the same with a part of the one inside in a sub-flow');
assert.deepEqual(Object.keys(graph.toMaterial().library!), ['worn_paint']);
assert.deepEqual(Object.keys(graph.toMaterial().library!.worn_paint.library!), ['pattern']);
const wrapped = graph.toMaterial(), deep = graph.snapshot();
assert(graph.enter(node(graph, 'pattern_1').id));
assert.deepEqual(graph.path.map((p) => p.type), ['worn_paint', 'pattern']);
graph.describeSubflow('soiled');
assert.equal((graph.toMaterial().library!.worn_paint.library!.pattern).description, 'soiled');
assert(patina.bake(mesh, { material: { ...graph.toMaterial(), debug: [graph.valueName('hand')] }, texel: 0.004 }).images.masks);
graph.show([]);
assert(!graph.nested && !graph.subflows().some((f) => f.type === 'pattern') && look(graph.toMaterial()).equals(whole));
graph.restore(deep);
assert.deepEqual(graph.toMaterial(), wrapped);
graph.restore(outside);
assert.deepEqual(graph.toMaterial(), inside);
assert.equal(graph.snapshot(), outside);
// One of its own for one node.
assert.equal(graph.separate(painted), 'worn_paint2');
assert(look(graph.toMaterial()).equals(whole));

graph = open('granite');
graph.kept = { half: { inputs: { x: 1 }, stages: [], outputs: { half: '0.5 * x' } } };
graph.put('half', { x: 'convex' });
assert.deepEqual(Object.keys(graph.toMaterial().library!), ['half']);
plain(graph.toMaterial());

// The library as a host gives it: the same as with what is used of it in the material. A whole material kept is a node of others.
graph.kept = { ...graph.kept, quarter: { inputs: {}, stages: [{ type: 'half', name: 'a', x: '0.5' }], outputs: { quarter: 'a' } } };
graph.load({ name: 'mine', params: { grey: 0.4 }, stages: [{ type: 'quarter', name: 'q' }, { type: 'layer', name: 'all', albedo: 'vec($grey, q, q)', roughness: 0.5 }] });
const mine = graph.toMaterial(), { library: used, ...alone } = mine;
assert.deepEqual(Object.keys(used!), ['quarter', 'half']);
assert(look(mine).equals(Buffer.concat(Object.values(patina.bake(mesh, { material: alone, library: graph.kept, texel: 0.002 }, { name: 'one' }).images).slice(0, 2).map((i) => i!.rgba))));
assert.equal(graph.keepMaterial(), 'mine');
assert.throws(() => graph.dropKept('half'), /uses half/);
graph.load({ name: 'other', params: {}, stages: [...base] });
const mineIn = graph.put('mine', { where: 0.5 });
assert.deepEqual(Object.keys(graph.toMaterial().library!), ['mine']);
plain(graph.toMaterial());
assert(graph.enter(mineIn) && graph.subflow('quarter'));
graph.show([]);
graph.dropKept('half');
assert.throws(() => graph.dropKept('mine'), /uses mine/);
assert.throws(() => graph.takeLibrary({ bad: 3 }), /"bad"/);
graph.takeLibrary({ half: { stages: [], outputs: { h: 0.5 } } });
assert(graph.subflow('half') && graph.subflow('mine')!.material);

console.log(`patina OK: ${patina.builtins().length} materials there and back, their wires, and changes to them; ${subflows.length} sub-flows and materials opened as nodes, and stages made into one`);
