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
import { MaterialGraph, MaterialId, SurfaceId } from '../src/patina/Graph.ts';

const patina = await Patina.load(await readFile(new URL('../src/patina/package/patina.wasm', import.meta.url)));
const types = patina.stageTypes();
const surface = patina.materialGraph('worn_paint').nodes[0].outputs.filter((name) => name !== 'solid');
const open = (material: string | Material) => {
  const graph = new MaterialGraph(types, surface);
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
  assert.deepEqual(patina.materialStages(graph.toMaterial()), material, `${name} comes back`);
  // The wires: Patina's, but for what every map reads (the solid), a wire a property (here a pin a name) and the layers' own ids.
  const theirs = patina.materialGraph(name);
  const stageOf = new Map(theirs.nodes.map((n) => [n.id, n.stage < 0 ? n.id : String(n.stage)]));
  const wanted = new Set(theirs.edges.filter((e) => e.output !== 'solid').map((e) => `${stageOf.get(e.from)}.${e.output}>${stageOf.get(e.to)}`));
  const { nodes, edges } = graph.graph();
  const specs = new Map(graph.specs().map((s) => [s.type, s]));
  const index = new Map(nodes.filter((n) => n.id !== SurfaceId && n.id !== MaterialId).map((n, i) => [n.id, String(i)]));
  const ours = new Set(edges.map((e) => `${index.get(e.from.node) ?? e.from.node}.${specs.get(e.from.node)!.outputs.find((p) => p.name === e.from.pin)!.label}>${index.get(e.to.node) ?? e.to.node}`));
  assert.deepEqual([...ours].sort(), [...wanted].sort(), `${name}'s wires`);
  for (const e of edges)
    assert(specs.get(e.to.node)!.inputs.some((p) => p.name === e.to.pin), `${name}: ${e.id} has its pin`);
}

// A pin wired to another stage: its name in the expressions.
let graph = open('worn_paint');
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
console.log(`patina OK: ${patina.builtins().length} materials there and back, their wires, and changes to them`);
