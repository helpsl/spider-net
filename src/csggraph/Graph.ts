import type { Operation, Property } from '@helpsl/csggraph';
import type { Category, Commit, FlowEdge, FlowGraph, FlowNode, Issue, NodeSpec, ParamDef, ParamValue, PinDef } from 'flowgraph';

/**
 * A CSG graph as a flow graph that can be edited, and back.
 *
 * In the file an operation holds the shapes it works on; here each operation is a node and
 * its shapes are wired to it, one pin for each and a free one after the last of a list. The
 * nodes come from CsgGraph's own description of its operations, so there is nothing here to
 * change when it gets another.
 *
 * The diagram is always a tree, as the file is: a shape is wired to the one node that uses it,
 * or it is in the library (it has a name) and wired only to the Instances that place it. A wire
 * to a second node makes it so by itself, and one that would close a loop isn't taken (`keep`).
 *
 * A node's plain properties are its fields, as they are typed: a number or a formula
 * ("=R * 2", which Formulas.ts works out). What takes more room (outlines, tags) is in `more`, for the page to edit.
 */

/** The node that isn't an operation: the finished part. */
export const PartId = 'part';
export const PinColors = { shape: '#fbbf24' };

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
/** A graph as CsgGraph takes it, but for its formulas and the parameters they read (Formulas.ts). */
export interface CsgFile { operation: JsonObject; library?: Record<string, JsonObject>; parameters?: Record<string, Json>; deflection?: Json; }

export interface CsgNode {
  id: string;
  kind: string;
  x: number;
  y: number;
  fields: Record<string, ParamValue>;
  more: JsonObject;
  /** By the property they are for: the nodes wired to it, in order (null: a wire that is being moved). */
  inputs: Record<string, (string | null)[]>;
  /** What the library calls it. */
  name?: string;
}
interface Snapshot { nodes: CsgNode[]; part: { x: number, y: number, from: string | null }; head: Omit<CsgFile, 'operation' | 'library'>; }

/** Where the transform is typed: at x, y, z; turned by so many degrees; about an axis. */
export const Placing = { at: '@at', turn: '@turn', axis: '@axis' } as const;
const PlacingFields: ParamDef[] = [
  { name: Placing.at, label: 'at', kind: 'string', default: '', placeholder: '0, 0, 0' },
  { name: Placing.turn, label: 'turned by', kind: 'string', default: '', placeholder: 'degrees' },
  { name: Placing.axis, label: 'about', kind: 'string', default: '', placeholder: '0, 0, 1' },
];

/** The menu's groups (csggraph.scss names them), by what an operation works on. */
function CategoryOf(o: Operation): Category {
  const has = (kind: Property['kind']) => o.properties.some((p) => p.kind === kind);
  return has('shapes') ? 'action' : has('shape') || o.name === 'Instance' ? 'flow' : has('rows') ? 'event' : 'data';
}

/** What a new node starts with, so that it makes something at once; other properties that are needed by their kind. */
const Starters: Record<string, JsonObject> = {
  MakeBox: { dx: 40, dy: 30, dz: 20 },
  MakeCylinder: { radius: 10, height: 40 },
  MakeSphere: { radius: 15 },
  MakeCone: { bottomRadius: 15, topRadius: 5, height: 30 },
  MakeWedge: { dx: 40, dy: 20, dz: 30, xmin: 10, xmax: 30, zmin: 5, zmax: 25 },
  MakeTorus: { majorRadius: 20, minorRadius: 5 },
  MakePipe: { pathPoints: [[0, 0, 0], [0, 0, 40], [40, 0, 40]], radius: 4 },
  MakePolygonPrism: { points: [[-20, -15], [20, -15], [0, 20]], height: 10 },
  Extrude: { profile: [[-20, -15, 4], [20, -15, 4], [20, 15, 4], [-20, 15, 4]], height: 10 },
  Revolve: { profile: [[0, 0, 0], [20, 0, 3], [12, 40, 3], [0, 40, 0]] },
  Sweep: { pathPoints: [[0, 0, 0], [0, 0, 40], [40, 0, 40]], radius: 4, bendRadius: 12 },
  Profile: { profile: [[-15, -15, 3], [15, -15, 3], [15, 15, 3], [-15, 15, 3]] },
  Fillet: { radius: 2, allEdges: true },
  Chamfer: { distance: 2, allEdges: true },
  MakeShell: { thickness: 2, facesToRemove: ['Top'] },
  MakeOffset: { offsetDistance: 2 },
  Mirror: { planeOrigin: [0, 0, 0], planeNormal: [1, 0, 0] },
  LinearPattern: { count: 3, stepOffset: [30, 0, 0] },
  CircularPattern: { count: 6, axisOrigin: [0, 0, 0], axisDirection: [0, 0, 1], angleDegrees: 360 },
  ClearTags: { mode: 'keep', targetFaceTags: [] },
};

const Plain = ['number', 'integer', 'bool', 'text', 'numbers', 'texts'];
const IsWired = (o: Operation, p: Property) => p.kind === 'shape' || p.kind === 'shapes' || (o.name === 'Instance' && p.name === 'ref');

/** Split at the commas that aren't in brackets. */
function Parts(text: string): string[] {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0;
    if (c === ',' && depth <= 0)
      out.push('');
    else
      out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
}
const AsNumber = (text: string): Json => text !== '' && Number.isFinite(Number(text)) ? Number(text) : text;
export const AsNumbers = (text: string): Json => {
  const parts = Parts(text.trim());
  return parts.length === 1 && parts[0].startsWith('=') ? parts[0] : (parts.length === 1 ? text.trim().split(/\s+/) : parts).map(AsNumber);
};
export const AsText = (value: Json | undefined): string =>
  value === undefined ? '' : Array.isArray(value) ? value.map((v) => typeof v === 'object' ? JSON.stringify(v) : String(v)).join(', ') : typeof value === 'object' ? JSON.stringify(value) : String(value);

export class CsgFlow {
  readonly operations: Map<string, Operation>;
  private common: Property[];
  private menu: NodeSpec[];
  private nodes = new Map<string, CsgNode>();
  private part = { x: 0, y: 0, from: null as string | null };
  /** The file but for its shapes: its parameters. */
  head: Snapshot['head'] = {};
  private next = 1;
  /** Which node made what, by its place in the file that was last written. */
  private places = new Map<string, string>();

  constructor({ operations, common }: { operations: Operation[], common: Property[] }) {
    this.operations = new Map(operations.map((o) => [o.name, o]));
    this.common = common;
    this.menu = operations.map((o) => this.spec(this.blank(o.name, '', 0, 0), o.name));
  }

  node(id: string) { return this.nodes.get(id); }
  size() { return this.nodes.size; }

  // ---- a file in and out

  /** Throws what is wrong with it; then the graph is as it was. */
  load({ operation, library = {}, ...head }: CsgFile) {
    const before = this.snapshot();
    try {
      this.nodes.clear();
      this.head = head;
      const shapes = new Map<string, string>();
      const instances: { node: CsgNode, ref: string }[] = [];
      const add = (json: JsonObject): string => {
        const { type, ...given } = json ?? {};
        const operation = this.operations.get(String(type));
        if (!operation)
          throw new Error(type === undefined ? 'a shape without a type' : `there is no operation "${String(type)}"`);
        const node = this.blank(operation.name, this.freeId(), 0, 0);
        this.nodes.set(node.id, node);
        for (const p of operation.properties) {
          if (!(p.name in given))
            continue;
          const value = given[p.name];
          delete given[p.name];
          if (p.kind === 'shape')
            node.inputs[p.name] = [add(value as JsonObject)];
          else if (p.kind === 'shapes')
            node.inputs[p.name] = (value as JsonObject[]).map(add);
          else if (IsWired(operation, p))
            instances.push({ node, ref: String(value) });
          else
            this.put(node, p, value);
        }
        this.place(node, given.transform as JsonObject | undefined);
        delete given.transform;
        Object.assign(node.more, given);
        return node.id;
      };
      if (!operation)
        throw new Error('it has no "operation"');
      this.part.from = add(operation);
      for (const [name, shape] of Object.entries(library)) {
        const id = add(shape);
        this.nodes.get(id)!.name = name;
        shapes.set(name, id);
      }
      for (const { node, ref } of instances) {
        if (!shapes.has(ref))
          throw new Error(`the library has no "${ref}"`);
        if (this.holds(shapes.get(ref)!, node.id))
          throw new Error(`"${ref}" has itself inside`);
        node.inputs.ref = [shapes.get(ref)!];
      }
      this.arrange();
    } catch (error) {
      this.restore(before);
      throw error;
    }
  }

  /** The file, with the part (or the shape one node makes, placed as in the part). */
  toFile(only?: string): CsgFile | undefined {
    const root = only ?? this.part.from;
    if (!root || !this.nodes.has(root))
      return undefined;
    const names = new Map<string, string>();
    for (const { id, name } of this.nodes.values())   // (the library's shapes stay in it, used or not; of one shape only those it uses)
      if (name && id !== root && (!only || this.holds(root, id)))
        names.set(id, name);
    const places = new Map<string, string>();
    const write = (id: string, at: string): JsonObject => {
      places.set(at, id);
      const node = this.nodes.get(id)!, operation = this.operations.get(node.kind)!;
      const out: JsonObject = { type: node.kind };
      const child = (from: string, where: string): JsonObject => {
        if (!names.has(from))
          return write(from, where);
        places.set(where, from);
        return { type: 'Instance', ref: names.get(from)! };
      };
      for (const p of operation.properties) {
        if (IsWired(operation, p)) {
          const ids = (node.inputs[p.name] ?? []).filter((from) => from !== null);
          if (p.kind === 'shapes')
            out[p.name] = ids.map((from, i) => child(from, `${at}/${p.name}/${i}`));
          else if (ids.length)
            out[p.name] = p.name === 'ref' ? names.get(ids[0]) ?? '' : child(ids[0], `${at}/${p.name}`);
        } else {
          const value = p.name in node.more ? node.more[p.name] : this.value(p, node.fields[p.name]);
          if (value !== undefined)
            out[p.name] = value;
        }
      }
      const transform = this.transform(node);
      if (transform)
        out.transform = transform;
      return { ...out, ...Object.fromEntries(Object.entries(node.more).filter(([key]) => !(key in out) && key !== 'scale')) };
    };
    const library = Object.fromEntries([...names].map(([id, name]) => [name, write(id, `/library/${name}`)]));
    let operation = write(root, '/operation');
    if (only)
      for (const transform of this.over(only)) {
        operation = { type: 'Fuse', shapes: [operation], transform };
        for (const [at, id] of [...places].filter(([key]) => key.startsWith('/operation'))) {
          places.delete(at);
          places.set(at.replace('/operation', '/operation/shapes/0'), id);
        }
      }
    this.places = places;
    return { ...this.head, ...Object.keys(library).length ? { library } : {}, operation };
  }

  /** Whether a shape is, or has in it, another. */
  private holds(id: string, other: string): boolean {
    const inside = new Set([id]);
    for (const at of inside)   // (it grows as it goes)
      for (const from of Object.values(this.nodes.get(at)?.inputs ?? {}).flat())
        if (from)
          inside.add(from);
    return inside.has(other);
  }
  /** A library name nothing has yet. */
  private freeName(like: string) {
    const taken = new Set([...this.nodes.values()].map((n) => n.name));
    let name = like;
    for (let i = 2; taken.has(name); ++i)
      name = `${like}_${i}`;
    return name;
  }
  /** Keeps the diagram a tree: what is used more than once is in the library, and each use an Instance. */
  private keep() {
    type Use = { pin: string, set: (id: string) => void, x: number };
    const uses = new Map<string, Use[]>();
    const use = (from: string | null, to: Use) => { if (from) uses.set(from, [...uses.get(from) ?? [], to]); };
    for (const n of this.nodes.values())
      for (const [pin, list] of Object.entries(n.inputs))
        list.forEach((from, i) => use(from, { pin, x: n.x, set: (id) => { list[i] = id; } }));
    use(this.part.from, { pin: 'shape', x: this.part.x, set: (id) => { this.part.from = id; } });
    for (const [id, all] of uses) {
      const node = this.nodes.get(id)!, direct = all.filter((u) => u.pin !== 'ref');
      if (all.length === 1 && direct.length) {
        delete node.name;
        continue;
      }
      node.name ??= this.freeName(node.kind.replace(/^Make/, '').toLowerCase());
      for (const { x, set } of direct) {
        // (to the left of what uses it, under what is there)
        const left = x - 270, there = [...this.nodes.values()].filter((n) => Math.abs(n.x - left) < 200).map((n) => n.y + this.height(n));
        const instance = this.blank('Instance', this.freeId(), left, Math.max(node.y, ...there));
        instance.inputs.ref = [id];
        this.nodes.set(instance.id, instance);
        set(instance.id);
      }
    }
  }
  /** What is in the diagram but not in the tree: it isn't in the file. */
  loose(): Issue[] {
    const used = new Set([this.part.from, ...[...this.nodes.values()].flatMap((n) => Object.values(n.inputs).flat())]);
    return [...this.nodes.values()].filter((n) => !n.name && !used.has(n.id)).map(({ id }) => ({ level: 'warning', node: id, message: 'Not wired to the part: it isn’t in the file' }));
  }

  /** The transforms a shape is under in the part, its reader's first; by the first way there. */
  private over(id: string): JsonObject[] {
    const out: JsonObject[] = [];
    for (let at = id, steps = 0; steps < this.nodes.size; ++steps) {
      const reader = [...this.nodes.values()].find((n) => Object.values(n.inputs).some((ids) => ids.includes(at)));
      if (!reader)
        break;
      const transform = this.transform(reader);
      if (transform)
        out.push(transform);
      at = reader.id;
    }
    return out;
  }

  /** CsgGraph's messages on the nodes they are about (each names a place in the file last written). */
  issues(messages: string[]): Issue[] {
    return messages.map((message) => {
      let at = /\/(?:operation|library)[\w/-]*/.exec(message)?.[0] ?? '';
      while (at && !this.places.has(at))
        at = at.slice(0, at.lastIndexOf('/'));
      const text = message.replace(/^graph: (?:\/\S+: )?/, '').replace(/ \(at \/\S*\)/, '').replace(/^(Warning|Error): (Check: )?/, '');
      return { level: message.includes('Warning:') ? 'warning' : 'error', message: text, node: this.places.get(at) };
    });
  }

  snapshot(): string { return JSON.stringify({ nodes: [...this.nodes.values()], part: this.part, head: this.head } satisfies Snapshot); }
  restore(text: string) {
    const { nodes, part, head } = JSON.parse(text) as Snapshot;
    this.nodes = new Map(nodes.map((n) => [n.id, n]));
    this.part = part;
    this.head = head;
  }

  // ---- nodes

  private freeId() {
    while (this.nodes.has(`n${this.next}`))
      ++this.next;
    return `n${this.next++}`;
  }
  private blank(kind: string, id: string, x: number, y: number): CsgNode {
    const operation = this.operations.get(kind)!;
    const fields: CsgNode['fields'] = { [Placing.at]: '', [Placing.turn]: '', [Placing.axis]: '' };
    for (const p of operation.properties)
      if (!IsWired(operation, p) && Plain.includes(p.kind))
        fields[p.name] = p.kind === 'bool' ? false : '';
    return { id, kind, x, y, fields, more: {}, inputs: Object.fromEntries(operation.properties.filter((p) => IsWired(operation, p)).map((p) => [p.name, []])) };
  }
  private started(kind: string, id: string, x: number, y: number): CsgNode {
    const node = this.blank(kind, id, x, y), operation = this.operations.get(kind)!, start = Starters[kind] ?? {};
    for (const p of operation.properties) {
      const value = start[p.name] ?? (p.required && !IsWired(operation, p) ? p.choices?.[0] ?? { number: 10, integer: 2, numbers: Array(p.minCount ?? 3).fill(0) }[p.kind as string] : undefined);
      if (value !== undefined)
        this.put(node, p, value as Json);
    }
    return node;
  }
  /** A property's value where the node has it. */
  private put(node: CsgNode, p: Property, value: Json) {
    if (p.name in node.fields && (p.kind !== 'bool' || typeof value === 'boolean'))
      node.fields[p.name] = p.kind === 'bool' ? value as boolean : AsText(value);
    else
      node.more[p.name] = value;
  }
  private place(node: CsgNode, transform: JsonObject | undefined) {
    const { translation, rotation, scale } = transform ?? {};
    const { axis, angleDegrees } = (rotation ?? {}) as JsonObject;
    Object.assign(node.fields, { [Placing.at]: AsText(translation), [Placing.turn]: AsText(angleDegrees), [Placing.axis]: AsText(axis) });
    if (scale !== undefined)
      node.more.scale = scale;
  }
  private transform({ fields, more }: CsgNode): JsonObject | undefined {
    const [at, turn, axis] = [Placing.at, Placing.turn, Placing.axis].map((name) => String(fields[name] ?? '').trim());
    const out: JsonObject = {};
    if (at)
      out.translation = AsNumbers(at);
    if (turn)
      out.rotation = { axis: axis ? AsNumbers(axis) : [0, 0, 1], angleDegrees: AsNumber(turn) };
    if (more.scale !== undefined)
      out.scale = more.scale;
    return Object.keys(out).length ? out : undefined;
  }
  /** What a field says; undefined: nothing. */
  private value(p: Property, typed: ParamValue | undefined): Json | undefined {
    if (typeof typed === 'boolean')
      return typed || (p.required ? typed : undefined);
    const text = String(typed ?? '').trim();
    if (!text)
      return p.name === 'targetFaceTags' ? [] : undefined;
    switch (p.kind) {
      case 'number': case 'integer': return AsNumber(text);
      case 'numbers': return AsNumbers(text);
      case 'texts': return text.startsWith('=') ? text : Parts(text).filter(Boolean);
      default: return text;
    }
  }

  /** A field changed from outside the diagram; or one of the larger properties (undefined: none). */
  setField(id: string, name: string, value: ParamValue) { this.nodes.get(id)!.fields[name] = value; }
  setMore(id: string, name: string, value: Json | undefined) {
    const { more } = this.nodes.get(id)!;
    if (value === undefined)
      delete more[name];
    else
      more[name] = value;
  }
  /** A node's properties that have no field: outlines, tags. */
  larger(id: string): Property[] {
    const operation = this.operations.get(this.nodes.get(id)!.kind)!;
    return [...operation.properties.filter((p) => !IsWired(operation, p) && !Plain.includes(p.kind)), ...this.common.filter((p) => p.kind !== 'transform')];
  }

  // ---- the diagram

  private pins(node: CsgNode): PinDef[] {
    const operation = this.operations.get(node.kind)!;
    return operation.properties.filter((p) => IsWired(operation, p)).flatMap((p): PinDef[] => {
      if (p.kind !== 'shapes')
        return [{ name: p.name, type: 'shape', label: p.name === 'ref' ? 'of' : p.name }];
      const one = p.name.replace(/s$/, '');
      return Array.from({ length: node.inputs[p.name].length + 1 }, (_, i) => ({ name: `${p.name}.${i}`, type: 'shape', label: `${one} ${i + 1}` }));
    });
  }
  private spec(node: CsgNode, type: string): NodeSpec {
    const operation = this.operations.get(node.kind)!;
    const params = operation.properties.filter((p) => p.name in node.fields && !(p.name in node.more)).map((p): ParamDef => {
      if (p.kind === 'bool')
        return { name: p.name, label: Words(p.name), kind: 'bool', default: false };
      const start = AsText(Starters[operation.name]?.[p.name]);
      if (p.choices && !String(node.fields[p.name]).startsWith('='))
        return { name: p.name, label: Words(p.name), kind: 'enum', options: p.required ? p.choices : ['', ...p.choices], default: start };
      return { name: p.name, label: Words(p.name), kind: 'string', default: start, placeholder: p.default !== undefined ? AsText(p.default as Json) : p.required ? 'needed' : p.kind === 'texts' ? 'tags' : '' };
    });
    const placed = node.fields[Placing.turn] ? PlacingFields : node.fields[Placing.at] ? PlacingFields.slice(0, 1) : [];
    return {
      type, category: CategoryOf(operation), description: operation.description,
      title: Words(node.kind.replace(/^Make/, '')) + (node.name ? `: ${node.name}` : ''),
      inputs: this.pins(node), outputs: [{ name: 'out', type: 'shape', label: 'shape' }], params: [...params, ...placed],
    };
  }
  specs(): NodeSpec[] {
    return [
      ...this.menu,
      ...[...this.nodes.values()].map((n) => ({ ...this.spec(n, n.id), category: `is-${CategoryOf(this.operations.get(n.kind)!)}` as Category })),   // (not in the menu, which lists its own categories only)
      { type: PartId, title: 'Part', category: 'is-part' as Category, description: 'The finished part', inputs: [{ name: 'shape', type: 'shape' }], outputs: [], params: [] },
    ];
  }
  graph(): FlowGraph {
    const nodes: FlowNode[] = [...this.nodes.values()].map((n) => ({ id: n.id, type: n.id, x: n.x, y: n.y, params: n.fields }));
    nodes.push({ id: PartId, type: PartId, x: this.part.x, y: this.part.y, params: {} });
    const edges: FlowEdge[] = [];
    const wire = (from: string | null, to: string, pin: string) => {
      if (from)
        edges.push({ id: `${from}>${to}:${pin}`, from: { node: from, pin: 'out' }, to: { node: to, pin } });
    };
    for (const n of this.nodes.values())
      for (const p of this.operations.get(n.kind)!.properties)
        n.inputs[p.name]?.forEach((from, i) => wire(from, n.id, p.kind === 'shapes' ? `${p.name}.${i}` : p.name));
    wire(this.part.from, PartId, 'shape');
    return { nodes, edges };
  }

  /** Takes the graph as the editor has changed it; or, if a wire would close a loop, leaves it as it was and says so. */
  accept({ nodes, edges }: FlowGraph, commit: Commit): string {
    const before = this.snapshot();
    const now = new Map<string, CsgNode>();
    for (const n of nodes) {
      if (n.id === PartId) {
        Object.assign(this.part, { x: n.x, y: n.y });
        continue;
      }
      const node = this.nodes.get(n.id) ?? this.started(n.type, n.id, n.x, n.y);
      if (this.nodes.has(n.id))
        Object.assign(node, { x: n.x, y: n.y, fields: { ...node.fields, ...n.params } });
      now.set(n.id, node);
    }
    this.nodes = now;
    for (const n of now.values())
      n.inputs = Object.fromEntries(Object.keys(n.inputs).map((name) => [name, []]));
    this.part.from = null;
    for (const { from, to } of edges) {
      if (to.node === PartId) {
        this.part.from = from.node;
        continue;
      }
      if (this.holds(from.node, to.node)) {
        this.restore(before);
        return 'A shape can’t be wired into itself';
      }
      const [name, at = '0'] = to.pin.split('.');
      const list = now.get(to.node)?.inputs[name];
      if (list) {
        while (list.length < Number(at))
          list.push(null);
        list[Number(at)] = from.node;
      }
    }
    // (the pins close up once a wire has been let go: not under the pointer)
    if (commit !== 'none') {
      for (const n of now.values())
        for (const [name, list] of Object.entries(n.inputs))
          n.inputs[name] = list.filter((from) => from !== null);
      this.keep();
    }
    return '';
  }

  /** About how high a node is drawn. */
  private height(n: CsgNode) {
    const { inputs, params } = this.spec(n, n.id);
    return 62 + 23 * Math.max(1, inputs.length) + 26 * params.length;
  }

  /** Puts the nodes in columns, each before the ones that read it, and a shape's own inputs beside it. */
  arrange() {
    const column = new Map<string, number>();
    const measure = (id: string, at: number, over: string[]) => {
      if (over.includes(id) || (column.get(id) ?? -1) >= at)
        return;
      column.set(id, at);
      for (const from of Object.values(this.nodes.get(id)!.inputs).flat())
        if (from)
          measure(from, at + 1, [...over, id]);
    };
    const bottom: number[] = [], done = new Set<string>();
    const put = (id: string): number => {
      const node = this.nodes.get(id)!, tall = this.height(node), at = column.get(id)!;
      if (done.has(id))
        return node.y + tall / 2;
      done.add(id);
      const from = Object.values(node.inputs).flat().filter((f) => f !== null).map(put);
      const middle = from.length ? (Math.min(...from) + Math.max(...from)) / 2 : 0;
      node.y = Math.round(Math.max(bottom[at] ?? 0, from.length ? middle - tall / 2 : Math.max(0, bottom[at] ?? 0)));
      bottom[at] = node.y + tall;
      node.x = -270 * (at + 1);
      return node.y + tall / 2;
    };
    const roots = [this.part.from, ...[...this.nodes.values()].filter((n) => ![...this.nodes.values()].some((m) => Object.values(m.inputs).some((ids) => ids.includes(n.id)))).map((n) => n.id)];
    for (const id of new Set(roots))
      if (id && this.nodes.has(id)) {
        measure(id, 0, []);
        put(id);
      }
    const last = this.part.from && this.nodes.get(this.part.from);
    this.part = { ...this.part, x: 0, y: last ? Math.round(last.y + this.height(last) / 2 - 40) : 0 };
  }
}

/** "pathPoints": "path points". */
export const Words = (name: string) => name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
