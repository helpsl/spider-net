/**
 * Checks the CsgGraph page's graph (src/csggraph/Graph.ts) against the library itself
 * (src/csggraph/package/): every example comes back from the diagram as it went in, the
 * editor's changes do what they say, and what comes of it is a graph CsgGraph takes.
 *
 *   node scripts/test-csggraph.ts
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { CsgGraph } from '@helpsl/csggraph';
import { Examples } from '../src/csggraph/Examples.ts';
import { Calculate, Finish } from '../src/csggraph/Formulas.ts';
import { CsgFlow, PartId, type CsgFile } from '../src/csggraph/Graph.ts';

const csg = await CsgGraph.load(gunzipSync(await readFile(new URL('../src/csggraph/package/csggraph.wasm.gz', import.meta.url))));
const schema = csg.operations();
const open = (file: CsgFile) => {
  const flow = new CsgFlow(schema);
  flow.load(file);
  return flow;
};
type Shown = ReturnType<CsgFlow['graph']>;
/** The graph as the editor would give it back, changed. */
const edit = (flow: CsgFlow, change: (g: Shown) => void, commit: 'now' | 'none' = 'now') => {
  const graph = structuredClone(flow.graph());
  change(graph);
  flow.accept(graph, commit);
};
const id = (flow: CsgFlow, title: string, at = 0) => {
  const specs = new Map(flow.specs().map((s) => [s.type, s.title]));
  return flow.graph().nodes.filter((n) => specs.get(n.type) === title)[at].id;
};
const wire = (from: string, to: string, pin: string) => ({ id: `${from}-${to}-${pin}`, from: { node: from, pin: 'out' }, to: { node: to, pin } });
const finished = (file: CsgFile | undefined): CsgFile => {
  const { graph, messages } = Finish(file!);
  assert.deepEqual(messages, []);
  return graph!;
};
/** That its formulas come out and CsgGraph finds nothing wrong with how the graph is written (it names the place). */
const taken = (file: CsgFile | undefined) => {
  const { messages } = csg.evaluate(finished(file), { linear: 1, angular: 1 });
  assert.deepEqual(messages.filter((m) => /^graph: \/\S+: /.test(m)), []);
};

/** That a diagram is a tree, wire for wire what its file says. */
const tree = (flow: CsgFlow) => {
  const { nodes, edges } = flow.graph(), shapes = nodes.filter((n) => n.id !== PartId), file = flow.toFile();
  for (const n of shapes) {
    const out = edges.filter((e) => e.from.node === n.id), direct = out.filter((e) => e.to.pin !== 'ref').length;
    assert(flow.node(n.id)!.name ? direct === 0 : out.length === direct && direct <= 1, `${n.id}: one use, or Instances`);
    for (let at: string | undefined = n.id, steps = 0; at; at = edges.find((e) => e.from.node === at)?.to.node)
      assert(++steps <= nodes.length, 'no loop');
  }
  if (!file)
    return;
  const text = JSON.stringify(file), again = open(file);
  assert.equal(JSON.stringify(again.toFile()), text, 'the file comes back');
  // As many nodes as the tree has shapes, but for those that are loose, with what hangs from them.
  const inTree = (id: string): boolean => {
    const out = edges.filter((e) => e.from.node === id);
    return !!flow.node(id)!.name || out.some((e) => e.to.node === PartId || inTree(e.to.node));
  };
  assert.equal(again.size(), shapes.filter((n) => inTree(n.id)).length, 'every node is in the file');
};

// Every example comes back, with a wire to each shape, no two nodes in one place, and a node type for every operation.
for (const [name, file] of Object.entries(Examples)) {
  const flow = open(file);
  assert.deepEqual(flow.toFile(), file, `${name} comes back`);
  tree(flow);
  const again = open(file);
  again.restore(flow.snapshot());
  assert.deepEqual(again.toFile(), file, `${name} comes back from a snapshot`);
  const { nodes, edges } = flow.graph(), specs = new Map(flow.specs().map((s) => [s.type, s]));
  assert.equal(new Set(nodes.map((n) => `${n.x},${n.y}`)).size, nodes.length, `${name}: a place each`);
  for (const e of edges) {
    assert(specs.get(nodes.find((n) => n.id === e.to.node)!.type)!.inputs.some((p) => p.name === e.to.pin), `${name}: the pin ${e.to.pin}`);
    assert(nodes.find((n) => n.id === e.from.node)!.x < nodes.find((n) => n.id === e.to.node)!.x, `${name}: left to right`);
  }
  const { mesh, messages } = csg.evaluate(finished(file), { linear: 0.3, angular: 0.5 });
  assert(mesh && mesh.indices.length > 0, `${name} is a solid`);
  assert.deepEqual(messages, [], `${name}: nothing to warn of`);
  // Each node on its own is a graph too.
  for (const n of nodes)
    if (n.id !== PartId)
      taken(flow.toFile(n.id));
}

// Everything in the menu makes a node CsgGraph takes, once its shapes are wired.
for (const { name, properties } of schema.operations) {
  const flow = open({ operation: { type: 'MakeBox', dx: 1, dy: 2, dz: 3 } });
  assert(flow.specs().some((s) => s.type === name), `${name} is in the menu`);
  const box = id(flow, 'box');
  edit(flow, (g) => { g.nodes.push({ id: 'new', type: name, x: 0, y: 0, params: {} }); });
  const pins = flow.specs().find((s) => s.type === 'new')!.inputs;
  edit(flow, (g) => {
    g.edges = [wire('new', PartId, 'shape'), ...pins.map((p) => wire(box, 'new', p.name))];
  });
  if (properties.some((p) => p.kind === 'shapes'))   // (a free pin after the ones that are wired)
    assert.equal(flow.specs().find((s) => s.type === 'new')!.inputs.length, 2 * pins.length);
  const file = flow.toFile()!;
  const section = (z: number) => ({ type: 'Profile', profile: [[0, 0], [9, 0], [0, 9]], transform: { translation: [0, 0, z] } });
  if (name === 'Loft')   // (it takes outlines only, and they are no shape on their own)
    file.operation.shapes = [section(0), section(9)];
  if (name === 'Profile')
    file.operation = { type: 'Loft', shapes: [file.operation, section(9)] };
  taken(file);
}

// Wires: another order, one let go in the middle, one shape used twice, and a loop.
{
  const flow = open({ operation: { type: 'Fuse', shapes: [1, 2, 3].map((radius) => ({ type: 'MakeSphere', radius })) } });
  const fuse = id(flow, 'fuse'), radii = () => (flow.toFile()!.operation.shapes as { radius: number }[]).map((s) => s.radius);
  edit(flow, (g) => { g.edges = g.edges.filter((e) => e.to.pin !== 'shapes.1'); }, 'none');
  assert.equal(flow.specs().find((s) => s.type === fuse)!.inputs.length, 4, 'pins stay while a wire is held');
  edit(flow, () => {});
  assert.deepEqual(radii(), [1, 3]);
  assert.equal(flow.specs().find((s) => s.type === fuse)!.inputs.length, 3, 'and close up after');
  const one = id(flow, 'sphere', 0);
  edit(flow, (g) => { g.edges.push(wire(one, fuse, 'shapes.2')); });
  const file = flow.toFile()!, used = { type: 'Instance', ref: 'sphere' };
  assert.deepEqual(file.library, { sphere: { type: 'MakeSphere', radius: 1 } });
  assert.deepEqual(file.operation.shapes, [used, { type: 'MakeSphere', radius: 3 }, used]);
  tree(flow);
  const before = flow.snapshot(), loop = structuredClone(flow.graph());
  loop.edges.push(wire(fuse, id(flow, 'instance'), 'ref'));
  loop.edges = loop.edges.filter((e) => e.id !== `${one}>${id(flow, 'instance')}:ref`);
  assert.match(flow.accept(loop, 'now'), /into itself/);
  assert.equal(flow.snapshot(), before, 'nothing has changed');
  assert.throws(() => flow.load({ library: { a: { type: 'Instance', ref: 'b' }, b: { type: 'Instance', ref: 'a' } }, operation: { type: 'Instance', ref: 'a' } }), /itself/);
}

// Whatever is wired to whatever, it stays a tree.
{
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (const file of Object.values(Examples)) {
    const flow = open(file);
    for (let step = 0; step < 150; ++step) {
      edit(flow, (g) => {
        const kinds = ['MakeBox', 'Cut', 'Fuse', 'Instance', 'Mirror'];
        if (g.nodes.length < 25 && random(4) === 0)
          g.nodes.push({ id: `r${step}`, type: kinds[random(kinds.length)], x: random(900), y: random(900), params: {} });
        else if (random(8) === 0) {
          const gone = g.nodes[random(g.nodes.length)].id;
          if (gone !== PartId) {
            g.nodes = g.nodes.filter((n) => n.id !== gone);
            g.edges = g.edges.filter((e) => e.from.node !== gone && e.to.node !== gone);
          }
        } else {
          const from = g.nodes[random(g.nodes.length)].id, to = g.nodes[random(g.nodes.length)].id;
          const pins = flow.specs().find((s) => s.type === to)!.inputs;
          if (from !== PartId && pins.length) {
            const pin = pins[random(pins.length)].name;
            g.edges = [...g.edges.filter((e) => e.to.node !== to || e.to.pin !== pin), wire(from, to, pin)];
          }
        }
      });
      tree(flow);
    }
  }
}

// Fields: numbers, formulas, lists and places as they are typed.
{
  const flow = open({ operation: { type: 'MakeBox', dx: 1, dy: 2, dz: 3 }, parameters: { W: 4 } });
  const box = id(flow, 'box');
  edit(flow, (g) => { Object.assign(g.nodes.find((n) => n.id === box)!.params, { dx: '=max(W, 2)', dy: ' 2.5 ' }); });
  flow.setField(box, '@at', '1, =max(W, 9), 3');
  flow.setField(box, '@turn', '45');
  assert.deepEqual(flow.toFile()!.operation, { type: 'MakeBox', dx: '=max(W, 2)', dy: 2.5, dz: 3, transform: { translation: [1, '=max(W, 9)', 3], rotation: { axis: [0, 0, 1], angleDegrees: 45 } } });
}

// Formulas: what they come to, what is wrong with one, and that none is left for CsgGraph.
{
  const names: Record<string, number | number[]> = { W: 4, bore_2: 50, list: [1, 2] };
  const calculate = (text: string) => Calculate(text, (name) => names[name]);
  for (const [text, value] of Object.entries({
    '1 + 2 * 3': 7, '(1 + 2) * 3': 9, '10 - 4 - 3': 3, '12 / 2 / 3': 2, '-W': -4, '2 - -3': 5, '-2 ^ 2': -4, '2 ^ 3 ^ 2': 512, '2 ^ -1': 0.5,
    '7 % 4': 3, '-1 % 4': 3, '1.5e2 + .5': 150.5, 'max(W, 2, 9) - min(1, W)': 8, 'bore_2 / 2 + 8': 33, 'sqrt(W)': 2, 'atan2(1, 1)': 45, 'round(sin(30) * 10)': 5,
  }))
    assert(Math.abs(calculate(text) as number - value) < 1e-9, `${text} is ${value}, not ${String(calculate(text))}`);
  assert.deepEqual(calculate('list'), [1, 2]);
  for (const text of ['', '1 +', '(1', '1 2', '* 2', 'list + 1', 'print(1)', 'constructor(1)', 'sqrt(1, 2)', 'atan2(1)', '1 / 0', '1..2', 'W W', '1; 2'])
    assert.throws(() => calculate(text), Error, `"${text}" is wrong`);
  const sphere = (radius: string, parameters: CsgFile['parameters']) => Finish({ parameters, operation: { type: 'MakeSphere', radius } });
  assert.deepEqual(sphere('=R * 2', { R: '=W + 1', W: 2 }), { graph: { operation: { type: 'MakeSphere', radius: 6 } }, messages: [] });
  assert.match(sphere('=A', { A: '=B', B: '=A' }).messages[0], /needs itself/);
  assert.match(sphere('=A / 2', { A: '=B', B: '=boar' }).messages[0], /: in the parameter "B", there is no parameter "boar"$/);
  for (const name of ['nothing', 'toString', '__proto__'])
    assert.match(sphere(`=${name}`, {}).messages[0], /^graph: \/operation\/radius: .*there is no parameter/);
  assert.match(csg.evaluate({ operation: { type: 'MakeSphere', radius: '=R' } }).messages[0], /formula/);
}

// A message lands on the node it is about, in a library too; what can't be read leaves the graph as it was.
{
  const flow = open({ library: { ball: { type: 'MakeSphere', radius: '=missing' } }, operation: { type: 'Fuse', shapes: [{ type: 'Instance', ref: 'ball' }] } });
  const { graph, messages } = Finish(flow.toFile()!);
  assert.equal(graph, null);
  assert(messages.length, 'a name nothing has is an error');
  assert.equal(flow.issues(messages)[0].node, id(flow, 'sphere: ball'));
  const before = flow.snapshot();
  assert.throws(() => flow.load({ operation: { type: 'MakeTeapot' } }), /MakeTeapot/);
  assert.throws(() => flow.load({ operation: { type: 'Instance', ref: 'nothing' } }), /nothing/);
  assert.equal(flow.snapshot(), before);
}
console.log(`The CsgGraph page's graph: ${Object.keys(Examples).length} examples and ${schema.operations.length} operations check out`);
