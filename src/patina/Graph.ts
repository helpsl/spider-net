import type { Material, Stage, StageProperty, StageType } from '@helpsl/patina';
import type { Category, FlowEdge, FlowGraph, FlowNode, Issue, NodeSpec, ParamDef, ParamValue, PinDef, SpecMap } from 'flowgraph';

/**
 * A material's stages as a flow graph that can be edited, and back.
 *
 * Patina's stages refer to each other by name, in their expressions ("grime * 0.8"), and are
 * painted in the order they are listed. Here each is a node: its properties are the node's
 * fields as they are typed; an input pin for each name its expressions read, wired to the
 * stage that makes it; and the layers in a chain, each over the one `below`. To wire another
 * stage to a pin puts that one's name in the expressions, and to wire `below` moves the layer.
 */

/** The nodes that aren't stages: what is measured on the part, and the finished material. */
export const SurfaceId = 'surface', MaterialId = 'material';
/** The kinds of wire: values at each texel, and the look so far. ("value" would give pins the class of the editor's own .pin-value.) */
export const PinColors = { values: '#22d3ee', look: '#fbbf24' };

const Name = /^[A-Za-z_]\w*$/;
/** Names in an expression: not a $parameter, a .member or a function( . */
const Names = /(?<![\w$.])[A-Za-z_]\w*\b(?!\s*\()/g;
/** Most masks shown at once (the masks image's red, green and blue). */
const DebugPins = 3;

interface StageNode extends FlowNode {
  /** The stage's type (a node's `type` is its spec's, one of its own: its pins are what it reads). */
  kind: string;
  /** What others know its outputs by: its name as typed, once it is one. */
  names: string[];
  /** What the node has no field for (its description). */
  more: Record<string, unknown>;
}

/** One field of a node: a property, or a part of one ("albedo.mask", "weight.1"). */
interface Field { path: string; property: StageProperty; label: string; }

/** A material but for its stages. (Omit would lose its known members, as it takes others too.) */
type MaterialHead = { [K in keyof Material as K extends 'stages' ? never : K]: Material[K] };

export interface Snapshot { material: MaterialHead; nodes: StageNode[]; ends: FlowNode[]; }

/** The nodes' specs aren't for the menu, which lists its categories only: theirs is another. */
const Hidden = (makes: string) => `is-${makes}` as Category;
/** The menu's: what makes a map, a value, a layer (patina.scss names them). */
const MenuCategory: Record<string, Category> = { map: 'flow', value: 'data', layer: 'action' };

export class MaterialGraph {
  private types: Map<string, StageType>;
  /** The names of what is measured on the part. */
  private surface: string[];
  /** The material but for its stages. */
  material: MaterialHead = {};
  /** In the order they are painted. */
  private nodes: StageNode[] = [];
  private ends: FlowNode[] = [];
  private next = 1;
  /** As the editor was last given it: what it gives back is compared to it. */
  private shown: FlowGraph = { nodes: [], edges: [] };
  constructor(types: StageType[], surface: string[]) {
    this.surface = surface;
    this.types = new Map(types.map((t) => [t.type, t]));
  }

  // ---- a material in and out

  load({ stages, ...material }: Material) {
    this.material = material;
    this.nodes = stages.map((stage) => this.nodeOf(stage));
    this.ends = [{ id: SurfaceId, type: SurfaceId, x: 0, y: 0, params: {} }, { id: MaterialId, type: MaterialId, x: 0, y: 0, params: {} }];
    this.sort();
    this.arrange();
  }

  toMaterial(): Material { return { ...this.material, stages: this.nodes.map((n) => this.stageOf(n)) }; }

  snapshot(): string { return JSON.stringify({ material: this.material, nodes: this.nodes, ends: this.ends } satisfies Snapshot); }
  restore(text: string) {
    const { material, nodes, ends } = JSON.parse(text) as Snapshot;
    this.material = material;
    this.nodes = nodes;
    this.ends = ends;
  }

  /** The names of the values that stages make, for a list to choose from. */
  values() { return this.nodes.filter((n) => this.makes(n) === 'value').flatMap((n) => n.names); }

  private makes(node: StageNode) { return this.types.get(node.kind)!.makes; }

  private fields(kind: string): Field[] {
    return this.types.get(kind)!.properties.flatMap((property): Field[] => {
      const { name } = property;
      if (property.kind === 'channel')
        return [{ path: name, property, label: name }, { path: `${name}.mask`, property, label: '· where' }];
      if (property.kind === 'expressions')
        return ['albedo', 'roughness', 'metalness'].map((of, i) => ({ path: `${name}.${i}`, property, label: `${name}: ${of}` }));
      return [{ path: name, property, label: name }];
    });
  }

  private nodeOf(stage: Stage): StageNode {
    const { type, name = '', ...rest } = stage;
    const params: Record<string, ParamValue> = { name };
    for (const { path, property } of this.fields(type)) {
      const value = rest[property.name];
      const [, part] = path.split('.');
      const own = property.kind === 'channel'
        ? isObject(value) ? value[part ?? 'to'] : part ? undefined : value
        : property.kind === 'expressions' ? (value as unknown[] | undefined)?.[Number(part)] : value;
      params[path] = asField(property, own);
    }
    const known = new Set(this.types.get(type)!.properties.map((p) => p.name));
    const id = `stage${this.next++}`;
    return { id, type: id, x: 0, y: 0, kind: type, params, names: this.namesOf(type, name), more: Object.fromEntries(Object.entries(rest).filter(([k]) => !known.has(k))) };
  }

  private stageOf(node: StageNode): Stage {
    const stage: Stage = { type: node.kind, name: String(node.params.name).trim(), ...node.more };
    for (const property of this.types.get(node.kind)!.properties) {
      const at = (part?: string) => fromField(property, node.params[part === undefined ? property.name : `${property.name}.${part}`]);
      let value: unknown;
      if (property.kind === 'channel') {
        const to = at(), mask = at('mask');
        value = mask === undefined ? to : { to: to ?? 'below', mask };
      } else if (property.kind === 'expressions') {
        const all = ['0', '1', '2'].map((part) => at(part));
        value = all.every((v) => v === undefined) ? undefined : all.map((v) => v ?? 0);
      } else
        value = at();
      // (what it would be anyway isn't written)
      if (value !== undefined && (property.needed || JSON.stringify(value) !== JSON.stringify(property.default)))
        stage[property.name] = value;
    }
    return stage;
  }

  /** What a stage of this type and name makes for others to read. */
  private namesOf(kind: string, name: string): string[] {
    const { makes } = this.types.get(kind)!;
    if (makes === 'layer')
      return [];
    const names = name.split(',').map((n) => n.trim());
    return kind === 'flow' ? [names[0], `${names[0]}Deposit`] : names;
  }

  // ---- the graph

  /** Each node's fields that hold expressions. */
  private expressions(kind: string) {
    return this.fields(kind).filter(({ property }) => ['expression', 'expressions', 'channel', 'value'].includes(property.kind));
  }

  /** The names a stage reads that something makes. */
  private reads(node: StageNode, known: Set<string>): string[] {
    const found = new Set<string>();
    for (const { path } of this.expressions(node.kind))
      for (const [name] of String(node.params[path] ?? '').matchAll(Names))
        if (known.has(name))
          found.add(name);
    return [...found];
  }

  private known() { return new Set([...this.surface, ...this.nodes.flatMap((n) => n.names)]); }

  graph(): FlowGraph {
    const edges: FlowEdge[] = [];
    const wire = (from: string, out: string, to: string, pin: string) =>
      edges.push({ id: `${from}.${out}>${to}.${pin}`, from: { node: from, pin: out }, to: { node: to, pin } });
    const makers = new Map<string, [string, string]>();
    this.surface.forEach((name, i) => makers.set(name, [SurfaceId, `out:${i}`]));
    for (const node of this.nodes)
      node.names.forEach((name, i) => { if (!makers.has(name)) makers.set(name, [node.id, `out:${i}`]); });
    const known = this.known();
    let below: string | undefined;
    for (const node of this.nodes) {
      for (const name of this.reads(node, known)) {
        const [from, out] = makers.get(name)!;
        if (from !== node.id)
          wire(from, out, node.id, `in:${name}`);
      }
      if (this.makes(node) === 'layer') {
        if (below)
          wire(below, 'look', node.id, 'below');
        below = node.id;
      }
    }
    if (below)
      wire(below, 'look', MaterialId, 'below');
    this.material.debug?.forEach((name, i) => {
      const maker = makers.get(name);
      if (maker)
        wire(...maker, MaterialId, `debug:${i}`);
    });
    this.shown = { nodes: [...this.ends, ...this.nodes].map(({ id, type, x, y, params }) => ({ id, type, x, y, params })), edges };
    return this.shown;
  }

  /** The menu's stages, then each node's own spec. */
  specs(): NodeSpec[] {
    const known = this.known();
    const value = (name: string, label: string): PinDef => ({ name, type: 'values', label });
    const spec = (kind: string, names: string[], reads: string[]): Pick<NodeSpec, 'inputs' | 'outputs' | 'params'> => {
      const { makes } = this.types.get(kind)!;
      const into = this.multiplied(kind);
      return {
        inputs: [
          ...makes === 'layer' ? [{ name: 'below', type: 'look', label: 'below' }] : [],
          ...reads.map((name) => value(`in:${name}`, name)),
          ...into.length ? [value('add', makes === 'layer' ? '× where' : `× ${into[0]}`)] : [],
        ],
        outputs: makes === 'layer' ? [{ name: 'look', type: 'look', label: 'look' }] : names.map((name, i) => value(`out:${i}`, name || 'value')),
        params: [{ name: 'name', kind: 'string', default: '' }, ...this.fields(kind).map(asParam)],
      };
    };
    const hasMask = this.nodes.some((n) => n.kind === 'mask');
    return [
      ...[...this.types.values()].filter((t) => t.type !== 'mask' || !hasMask).map((t): NodeSpec =>
        ({ type: t.type, title: capital(t.type), category: MenuCategory[t.makes], description: t.description, ...spec(t.type, [''], []) })),
      { type: SurfaceId, title: 'The part', category: Hidden('end'), description: 'Measured on the part itself: how convex it is, its creases, how shut in, where hands rest', inputs: [], outputs: this.surface.map((name, i) => value(`out:${i}`, name)), params: [] },
      { type: MaterialId, title: 'Material', category: Hidden('end'), description: 'The finished look, and up to three values for the masks image', inputs: [{ name: 'below', type: 'look', label: 'look' }, ...['red', 'green', 'blue'].map((c, i) => value(`debug:${i}`, `masks: ${c}`))], outputs: [], params: [] },
      ...this.nodes.map((node): NodeSpec => {
        const type = this.types.get(node.kind)!;
        const { description } = node.more;
        return { type: node.id, title: `${capital(node.kind)}: ${node.names.join(', ') || String(node.params.name)}`, category: Hidden(type.makes), description: typeof description === 'string' ? `${type.description}: ${description}` : type.description, ...spec(node.kind, node.names, this.reads(node, known)) };
      }),
    ];
  }

  /** The fields a value wired to the node's last pin multiplies. */
  private multiplied(kind: string): string[] {
    const { makes, properties } = this.types.get(kind)!;
    if (kind === 'mask')
      return [];
    if (makes === 'layer')
      return properties.filter((p) => p.kind === 'channel').map((p) => `${p.name}.mask`);
    return properties.filter((p) => p.kind === 'expression' && p.name !== 'amount').map((p) => p.name).slice(0, 1);
  }

  /** What the editor made of the graph it was shown. */
  edit(graph: FlowGraph) {
    const before = this.shown;
    const kept = new Set(graph.nodes.map((n) => n.id));
    const were = new Set(before.nodes.map((n) => n.id));
    for (const node of graph.nodes) {
      const own = this.nodes.find((n) => n.id === node.id) ?? this.ends.find((n) => n.id === node.id);
      if (own)
        Object.assign(own, { x: node.x, y: node.y, params: { ...node.params } });
      else if (!were.has(node.id))
        this.add(node);
    }
    this.nodes = this.nodes.filter((n) => kept.has(n.id));
    this.nodes.forEach((n) => this.rename(n));

    const same = (a: FlowEdge, b: FlowEdge) => a.from.node === b.from.node && a.from.pin === b.from.pin && a.to.node === b.to.node && a.to.pin === b.to.pin;
    const added = graph.edges.filter((e) => !before.edges.some((b) => same(b, e)));
    const gone = before.edges.filter((b) => !graph.edges.some((e) => same(b, e)) && kept.has(b.from.node) && kept.has(b.to.node));
    for (const { to } of gone)
      if (!added.some((e) => e.to.node === to.node && e.to.pin === to.pin))
        this.wire(to.node, to.pin, undefined, undefined);
    for (const { from, to } of added)
      this.wire(to.node, to.pin, from.node, from.pin);

    this.nodes.filter((n) => !were.has(n.id)).forEach((n) => this.complete(n));

    const known = this.known();
    if (this.material.debug)
      this.material.debug = this.material.debug.filter((name) => known.has(name));
    this.sort();
  }

  /** A pin given another's output, or (no `from`) none. */
  private wire(to: string, pin: string, from: string | undefined, out: string | undefined) {
    const target = this.nodes.find((n) => n.id === to), source = this.nodes.find((n) => n.id === from);
    if (pin === 'below') {   // a layer painted right after another; a chain has no gaps, so to unwire one does nothing
      const over = source && this.nodes.filter((n) => n !== (target ?? source));
      if (!over || (target && source === target))
        return;
      if (target)
        over.splice(over.indexOf(source) + 1, 0, target);
      else
        over.push(source);
      this.nodes = over;
      return;
    }
    const at = Number(out?.split(':')[1]);
    const name = from === SurfaceId ? this.surface[at] : source?.names[at];
    if (to === MaterialId) {
      const debug = [...this.material.debug ?? []], i = Number(pin.split(':')[1]);
      if (name)
        debug[Math.min(i, debug.length)] = name;
      else
        debug.splice(i, 1);
      this.material.debug = [...new Set(debug)].slice(0, DebugPins);
      return;
    }
    if (!target)
      return;
    if (pin === 'add') {
      const masks = this.multiplied(target.kind);
      const all = this.makes(target) === 'layer' ? masks.filter((path) => target.params[path.split('.')[0]] !== '') : masks;
      for (const path of all)
        if (name)
          target.params[path] = times(String(target.params[path]).trim(), name);
    } else
      this.replace(target, pin.slice('in:'.length), name);
  }

  /** Another name in a stage's expressions; 0 for one that is gone. */
  private replace(node: StageNode, old: string, name: string | undefined) {
    for (const { path, property } of this.expressions(node.kind))
      node.params[path] = replaceName(String(node.params[path]), old, name ?? (property.kind === 'value' ? '' : '0'));
  }

  private add(node: FlowNode) {
    // (a type of its own: another node's spec, from the menu's search)
    const kind = this.types.has(node.type) ? node.type : this.nodes.find((n) => n.id === node.type)?.kind;
    if (!kind)
      return;
    const taken = new Set([...this.known(), ...this.nodes.map((n) => n.params.name)]);
    let i = 1;
    while (taken.has(`${kind}${i}`))
      ++i;
    const name = `${kind}${i}`;
    const params: Record<string, ParamValue> = { ...node.params, name };
    if (this.types.get(kind)!.makes === 'layer' && kind !== 'mask')
      params.roughness ||= '0.5';
    const made: StageNode = { ...node, type: node.id, kind, params, names: this.namesOf(kind, name), more: {} };
    // Over the layers there are, under the mask.
    const last = this.nodes.findIndex((n) => n.kind === 'mask');
    this.nodes.splice(last >= 0 && kind !== 'mask' ? last : this.nodes.length, 0, made);
  }

  /** Gives a new node what it must have and hasn't been given, once the wire it came with is in. */
  private complete(node: StageNode) {
    for (const { path, property } of this.expressions(node.kind))
      if (property.needed && property.kind === 'expression' && node.params[path] === '')
        node.params[path] = '0.5';
  }

  /** A stage renamed: those that read it follow, once its name is one that nothing else has. */
  private rename(node: StageNode) {
    const names = this.namesOf(node.kind, String(node.params.name).trim());
    if (names.length !== node.names.length || names.every((n, i) => n === node.names[i]))
      return;
    const others = new Set([...this.surface, ...this.nodes.filter((n) => n !== node).flatMap((n) => n.names)]);
    if (!names.every((n) => Name.test(n) && !others.has(n)) || new Set(names).size !== names.length)
      return;
    node.names.forEach((old, i) => {
      if (old === names[i])
        return;
      this.nodes.forEach((n) => { if (n !== node) this.replace(n, old, names[i]); });
      this.material.debug = this.material.debug?.map((d) => d === old ? names[i] : d);
      if (!this.material.debug)
        delete this.material.debug;
      this.material.detail = renamedIn(this.material.detail, old, names[i]);
      if (!this.material.detail)
        delete this.material.detail;
    });
    node.names = names;
  }

  /** What is read before what reads it, then the layers as they are chained; otherwise in the order they were. */
  private sort() {
    const known = this.known();
    const makers = new Map(this.nodes.flatMap((n) => n.names.map((name) => [name, n] as const)));
    const done = new Set<StageNode>(), sorted: StageNode[] = [];
    const visit = (node: StageNode) => {
      if (done.has(node))
        return;
      done.add(node);   // (in a ring of stages one comes too early: Patina says which)
      for (const name of this.reads(node, known)) {
        const maker = makers.get(name);
        if (maker)
          visit(maker);
      }
      sorted.push(node);
    };
    const isLayer = (n: StageNode) => this.makes(n) === 'layer';
    this.nodes.filter((n) => !isLayer(n)).forEach(visit);
    this.nodes = [...sorted, ...this.nodes.filter((n) => isLayer(n))];
  }

  // ---- where the nodes are

  /** Lays the nodes out: what is read left of what reads it, the layers down the right side. */
  arrange() {
    const graph = this.graph();
    const specs = Object.fromEntries(this.specs().map((s) => [s.type, s])) as SpecMap;
    const height = (id: string) => {
      const spec = specs[id];
      return 62 + 24 * (Math.max(spec.inputs.length, spec.outputs.length) + spec.params.length);
    };
    const layers = this.nodes.filter((n) => this.makes(n) === 'layer').map((n) => n.id);
    const column = new Map<string, number>([[SurfaceId, 0]]);
    const values = this.nodes.filter((n) => this.makes(n) !== 'layer').map((n) => n.id);
    for (const id of values)
      column.set(id, 1 + Math.max(0, ...graph.edges.filter((e) => e.to.node === id).map((e) => column.get(e.from.node) ?? 0)));
    // What nothing feeds stands just before what first reads it.
    for (const id of [...values].reverse()) {
      if (graph.edges.some((e) => e.to.node === id))
        continue;
      const readers = graph.edges.filter((e) => e.from.node === id && column.has(e.to.node)).map((e) => column.get(e.to.node)!);
      if (readers.length)
        column.set(id, Math.max(1, Math.min(...readers) - 1));
    }
    const last = 1 + Math.max(0, ...column.values());
    const columns: string[][] = Array.from({ length: last }, () => []);
    for (const [id, c] of column)
      columns[c].push(id);
    // The layers in one column, or two when there are many.
    const half = layers.length > 6 ? Math.ceil(layers.length / 2) : layers.length;
    columns.push(layers.slice(0, half));
    if (half < layers.length)
      columns.push(layers.slice(half));
    columns.push([MaterialId]);

    const place = new Map<string, { x: number, y: number }>();
    columns.forEach((ids, c) => {
      const middle = (id: string) => {
        const from = graph.edges.filter((e) => e.to.node === id && place.has(e.from.node)).map((e) => place.get(e.from.node)!.y);
        return from.length ? from.reduce((a, b) => a + b) / from.length : 0;
      };
      if (c < last)
        ids.sort((a, b) => middle(a) - middle(b));
      const total = ids.reduce((sum, id) => sum + height(id), 0);
      let y = -total / 2;
      for (const id of ids) {
        place.set(id, { x: c * 440, y: Math.round(y) });
        y += height(id);
      }
    });
    for (const node of [...this.nodes, ...this.ends])
      Object.assign(node, place.get(node.id));
  }

  // ---- what Patina says of it

  /** An error of Patina's ("worn_paint: grime.expression: ..."), at the node it is about. */
  issue(message: string): Issue {
    const text = this.material.name && message.startsWith(`${this.material.name}: `) ? message.slice(this.material.name.length + 2) : message;
    const [, where = '', rest = text] = /^([^:"]+): ([^]*)$/.exec(text) ?? [];
    const index = /^stages\[(\d+)\]/.exec(where);
    const named = (list: StageNode[], name: string) => list.find((n) => n.params.name === name || n.names.includes(name));
    const isValue = where.startsWith('let.');
    const path = where.replace(/^let\./, '');
    const inOrder = [...this.nodes].reverse().sort((a, b) => Number(this.makes(a) === 'value') - Number(this.makes(b) === 'value'));
    const among = isValue ? this.nodes.filter((n) => this.makes(n) === 'value') : inOrder;
    const node = index ? this.nodes[Number(index[1])] : named(among, path) ?? named(among, path.split('.')[0]);
    return { level: 'error', node: node?.id ?? MaterialId, message: node ? rest : text };
  }
}

// ---- fields

function isObject(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function capital(text: string) { return text[0].toUpperCase() + text.slice(1); }

function asParam({ path, property, label }: Field): ParamDef {
  const { kind, choices } = property;
  const shown = property.default === undefined ? undefined : String(asField(property, property.default));
  if (kind === 'number' || kind === 'integer') {
    const usual = Number(property.default ?? property.least ?? 0);
    return { name: path, label, kind: 'number', default: usual, min: property.least, step: kind === 'integer' ? 1 : 10 ** (Math.floor(Math.log10(Math.abs(usual) || 1)) - 1) };
  }
  if (kind === 'toggle')
    return { name: path, label, kind: 'bool', default: property.default === true };
  if (kind === 'choice')
    return { name: path, label, kind: 'enum', options: choices ?? [], default: shown ?? choices?.[0] ?? '' };
  if (kind === 'direction')
    return { name: path, label, kind: 'string', default: property.needed ? 'up' : '', placeholder: [...choices ?? [], 'x, y, z'].join(' | ') };
  return { name: path, label, kind: 'string', default: '', placeholder: shown };
}

function asField(property: StageProperty, value: unknown): ParamValue {
  switch (property.kind) {
    case 'number': case 'integer': return Number(value ?? property.default ?? property.least ?? 0);
    case 'toggle': return Boolean(value ?? property.default);
    case 'choice': return String(value ?? property.default ?? property.choices?.[0]);
    default: return Array.isArray(value) ? value.join(', ') : value === undefined ? '' : String(value);
  }
}

/** A field as Patina takes it; undefined: not given. */
function fromField(property: StageProperty, value: ParamValue | undefined): unknown {
  if (typeof value !== 'string')
    return value;
  const text = value.trim();
  if (!text)
    return undefined;
  if (property.kind === 'range' || property.kind === 'direction') {
    const list = text.replace(/^\[|\]$/g, '').split(',').map(Number);
    return list.length > 1 && list.every((n) => Number.isFinite(n)) ? list : text;
  }
  return property.kind !== 'choice' && /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(text) ? Number(text) : text;
}

function times(text: string, name: string) { return !text || text === '1' ? name : /^[\w$.]+$/.test(text) ? `${text} * ${name}` : `(${text}) * ${name}`; }

export function replaceName(text: string, old: string, name: string) { return text.replace(Names, (found) => found === old ? name : found); }

/** A name replaced in every text of a value (the material's "detail" block). */
function renamedIn(value: unknown, old: string, name: string): unknown {
  if (typeof value === 'string')
    return replaceName(value, old, name);
  if (Array.isArray(value))
    return value.map((v) => renamedIn(v, old, name));
  return isObject(value) ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === 'description' || k === 'layer' ? v : renamedIn(v, old, name)])) : value;
}
