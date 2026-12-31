import type { Condition, Definition, Input, InputValue, Material, Stage, StageProperty, StageType, SubflowType } from '@helpsl/patina';
import type { Category, FlowEdge, FlowGraph, FlowNode, Issue, NodeSpec, ParamDef, ParamValue, PinDef, SpecMap } from 'flowgraph';

/**
 * A material's stages as a flow graph that can be edited, and back.
 *
 * Patina's stages refer to each other by name, in their expressions ("grime * 0.8"), and are
 * painted in the order they are listed. Here each is a node: its properties are the node's
 * fields as they are typed; an input pin for each name its expressions read, wired to the
 * stage that makes it; and the layers in a chain, each over the one `below`. To wire another
 * stage to a pin puts that one's name in the expressions, and to wire `below` moves the layer.
 *
 * A sub-flow is a graph of the same kind, with what it is given and what it gives as its ends.
 * In others it is one node, with a pin for an input that is worked out rather than set. The
 * graph shows one at a time (`path`: the nodes opened to get there). A built-in one that is
 * changed becomes the material's own.
 *
 * A whole material is a node too, over the look below it. Opened, it is a graph as the first
 * one is, with sub-flows of its own (a Scope): the names in one mean nothing in another.
 */

/** The nodes that aren't stages: what is measured on the part, and the finished material. */
export const SurfaceId = 'surface', MaterialId = 'material', InputsId = 'inputs', OutputsId = 'outputs', ConditionsId = 'conditions';
/** The kinds of wire: values at each texel, and the look so far. ("value" would give pins the class of the editor's own .pin-value.) */
export const PinColors = { values: '#22d3ee', look: '#fbbf24' };

const Name = /^[A-Za-z_]\w*$/;
/** Names in an expression, a $parameter with its $: not a .member or a function( . */
const Names = /(?<![\w$.])\$?[A-Za-z_]\w*\b(?!\s*\()/g;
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

/** A sub-flow but for its stages: with lists, as their order counts. */
interface About { name: string; description: string; inputs: SubflowInput[]; outputs: SubflowOutput[]; }
export interface SubflowInput { name: string; default: InputValue; description?: string; least?: number; most?: number; }
export interface SubflowOutput { name: string; expression: string; }
/** One graph: the material's (no `about`), or a sub-flow's. */
interface Flow { nodes: StageNode[]; ends: FlowNode[]; about?: About; }

/** A material that is opened: what is shown, or what that is in. */
interface Scope {
  /** The material but for its stages. */
  material: MaterialHead;
  /** Its library: the sub-flows of its own. */
  own: Record<string, Definition>;
  root: Flow;
  /** How long the path to it is, and what it was when it was opened. */
  depth: number;
  opened: string;
}
/** `scopes`: the first material, and those opened in it; `open`: the sub-flow that is shown, if it is its material's own. */
interface Snapshot { scopes: Scope[]; path: MaterialGraph['path']; open?: Flow; }
/** The sub-flow stages of the graph that is shown, with what each is given. */
export interface Settings { id: string; name: string; type: SubflowType; given: Record<string, unknown>; conditions: Condition[]; }

/** The names every growth can read beside the conditions. */
const Derived = ['dewPoint', 'frostPoint', 'surfaceHumidity'];

/** The nodes' specs aren't for the menu, which lists its categories only: theirs is another. */
const Hidden = (makes: string) => `is-${makes}` as Category;
/** The menu's: what makes a map, a value, a layer (patina.scss names them). */
const MenuCategory: Record<string, Category> = { map: 'flow', value: 'data', layer: 'action', subflow: 'event' };

export class MaterialGraph {
  private types: Map<string, StageType>;
  private builtins: Map<string, SubflowType>;
  /** The library: sub-flows and whole materials kept for any material, by name (the page's own store). */
  kept: Record<string, Definition> = {};
  private conditions: Condition[];
  /** The names of what is measured on the part. */
  private surface: string[];
  private scope: Scope = { material: {}, own: {}, root: { nodes: [], ends: [] }, depth: 0, opened: '' };
  /** Those that the scope is in, the first material first. */
  private outer: Scope[] = [];
  /** The one that is shown, and the way to it. */
  private flow: Flow = this.root;
  path: { name: string, type: string }[] = [];
  /** Its definition as it was opened, while it is a built-in's or a kept one's that hasn't been changed. */
  private shared = '';
  private next = 1;
  /** As the editor was last given it: what it gives back is compared to it. */
  private shown: FlowGraph = { nodes: [], edges: [] };
  constructor(types: StageType[], surface: string[], subflows: SubflowType[] = [], conditions: Condition[] = []) {
    this.surface = surface;
    this.builtins = new Map(subflows.map((f) => [f.type, f]));
    this.conditions = conditions;
    this.types = new Map(types.map((t) => [t.type, t]));
  }

  // ---- a material in and out

  /** The material that is shown, or whose sub-flow is: but for its stages. */
  get material() { return this.scope.material; }
  set material(material: MaterialHead) { this.scope.material = material; }
  private get own() { return this.scope.own; }
  private get root() { return this.scope.root; }
  private get first() { return this.outer[0] ?? this.scope; }
  /** The name of the material that all of this is. */
  get name() { return this.first.material.name; }
  /** Whether what is shown is, or is in, a material that is a node of another. */
  get nested() { return this.outer.length > 0; }

  /** Something done with what the names mean in another material. */
  private within<T>(scope: Scope, run: () => T): T {
    const now = this.scope;
    this.scope = scope;
    try {
      return run();
    } finally {
      this.scope = now;
    }
  }
  private scopeOf({ stages, library, ...material }: Material, depth: number): Scope {
    const scope: Scope = { material, own: structuredClone(library ?? {}), root: { nodes: [], ends: [] }, depth, opened: '' };
    scope.root = this.within(scope, () => this.flowOf(stages, [SurfaceId, ConditionsId, MaterialId]));
    return scope;
  }
  load(material: Material) {
    this.scope = this.scopeOf(material, 0);
    this.outer = [];
    this.show([]);
    this.sort();
    this.arrange();
  }

  /** The material: with the sub-flows of its own, and those it uses that are kept. */
  toMaterial(): Material {
    let made = this.written(this.scope), { opened, depth } = this.scope;
    for (const scope of this.outer.toReversed()) {
      made = this.written(JSON.stringify(made) === opened ? scope : { ...scope, own: { ...scope.own, [this.path[depth - 1].type]: AsNode(made) } });
      ({ opened, depth } = scope);
    }
    return made;
  }
  private written(scope: Scope): Material {
    return this.within(scope, () => {
      const stages = this.root.nodes.map((n) => this.stageOf(n));
      const library = { ...this.own };
      const add = (list: Stage[]) => {
        for (const { type } of list) {
          const kept = !(type in library) && !this.types.has(type) && this.kept[type];
          if (kept) {
            library[type] = kept;
            if (!IsMaterial(kept))
              add(kept.stages);
          }
        }
      };
      [stages, ...Object.values(this.own).filter((d) => !IsMaterial(d)).map((d) => d.stages)].forEach(add);
      return { ...this.material, ...Object.keys(library).length ? { library } : {}, stages };
    });
  }

  snapshot(): string {
    const open = this.flow.about && !this.shared ? this.flow : undefined;
    return JSON.stringify({ scopes: [...this.outer, this.scope], path: this.path, open } satisfies Snapshot);
  }
  restore(text: string) {
    const { scopes, path, open } = JSON.parse(text) as Snapshot;
    this.scope = scopes.pop()!;
    this.outer = scopes;
    this.path = path;
    this.show(path, open);
  }

  /** The material of a node, opened: `path` leads to it. */
  private openMaterial(path: MaterialGraph['path']) {
    const scope = this.scopeOf(this.definition(path.at(-1)!.type) as Material, path.length);
    this.outer.push(this.scope);
    this.scope = scope;
    this.flow = this.root;
    this.sort();
    this.arrange();
    scope.opened = JSON.stringify(this.written(scope));
  }
  /** Back in what it is a node of, whose own it is if it was changed. */
  private closeMaterial() {
    const made = this.written(this.scope), { opened, depth } = this.scope;
    this.scope = this.outer.pop()!;
    if (JSON.stringify(made) !== opened)
      this.own[this.path[depth - 1].type] = AsNode(made);
  }

  // ---- sub-flows

  private flowOf(stages: Stage[], ends: string[], about?: About): Flow {
    return { nodes: stages.map((stage) => this.nodeOf(stage)), ends: ends.map((id) => ({ id, type: id, x: 0, y: 0, params: {} })), ...about && { about } };
  }
  private open(type: string): Flow {
    const { name = type, description = '', inputs = {}, outputs = {}, stages } = this.definition(type)!;
    const flow = this.flowOf(stages, [InputsId, SurfaceId, ConditionsId, OutputsId], {
      name, description,
      inputs: Object.entries(inputs).map(([key, input]) => ({ name: key, ...isObject(input) ? input as Exclude<Input, InputValue> : { default: input as InputValue } })),
      outputs: Object.entries(outputs).map(([key, expression]) => ({ name: key, expression: String(expression) })),
    });
    this.endFields(flow);
    return flow;
  }
  /** The outputs' expressions as their node's fields. */
  private endFields(flow: Flow) {
    const end = flow.ends.find((n) => n.id === OutputsId);
    if (end)
      end.params = Object.fromEntries(flow.about!.outputs.map((o, i) => [`out.${i}`, o.expression]));
  }
  private definitionOf({ about, nodes }: Flow): Definition {
    const { name, description, inputs, outputs } = about!;
    return {
      name, description,
      inputs: Object.fromEntries(inputs.map(({ name: key, ...input }) => [key, Object.keys(input).length > 1 ? input : input.default])),
      outputs: Object.fromEntries(outputs.map((o) => [o.name, o.expression.trim() || '0'])),
      stages: nodes.map((n) => this.stageOf(n)),
    };
  }
  private definition(type: string): Definition | undefined { return this.own[type] ?? this.kept[type] ?? this.builtins.get(type)?.definition; }

  /** A sub-flow as a type of stage. */
  subflow(type: string): SubflowType | undefined {
    if (type in this.own || type in this.kept)
      return this.typeOf(type, this.own[type] ?? this.kept[type]);
    return this.builtins.get(type);
  }
  private typeOf(type: string, definition: Definition): SubflowType {
    const { description = '', stages } = definition, material = IsMaterial(definition);
    const inputs = material ? { where: { default: 1, description: 'where it goes over what is there, 0 to 1' }, ...definition.params } : definition.inputs ?? {};
    const outputs = material ? ['mask'] : Object.keys(definition.outputs ?? {});
    return this.within(material ? this.insideOf(definition) : this.scope, () => {
      const inner = stages.map((s) => ({ s, f: this.types.has(s.type) ? undefined : this.subflow(s.type) }));
      const growth = inner.some(({ s, f }) => s.type === 'growth' || f?.growth);
      return {
        type, description, growth, builtin: false, material, outputs, definition,
        makes: material || growth || inner.some(({ s, f }) => (f ?? this.types.get(s.type))?.makes === 'layer') ? 'layer' : 'value',
        properties: Object.entries<Input>(inputs).map(([name, input]) => {
          const { default: standard, description: about = '', least, most } = isObject(input) ? input as Exclude<Input, InputValue> : { default: input as InputValue };
          return { name, kind: 'expression', description: about, needed: false, default: standard, ...least !== undefined && most !== undefined && { least, most } };
        }),
      };
    });
  }
  /** What the names in a material mean, to look at it without opening it. */
  private insideOf({ library = {} }: Definition): Scope { return { material: {}, own: library, root: { nodes: [], ends: [] }, depth: 0, opened: '' }; }
  private type(kind: string): StageType {
    const type = this.types.get(kind) ?? this.subflow(kind);
    if (!type)
      throw new Error(`there is no "${kind}" stage`);
    return type;
  }
  subflows(): SubflowType[] { return [...new Set([...Object.keys(this.own), ...Object.keys(this.kept), ...this.builtins.keys()])].map((name) => this.subflow(name)!); }
  /** Those that can go in the graph that is shown: not itself, or one that has it inside. */
  addable(): SubflowType[] {
    const own = this.flow.about?.name;
    return this.subflows().filter((t) => !own || !this.holds(t.type, own));
  }
  /** The sub-flow that is shown kept for any material, or no longer. */
  keep(kept: boolean) {
    const { name } = this.flow.about!, now = this.definitionOf(this.flow);
    if (kept) {
      this.kept = { ...this.kept, [name]: now };
      return;
    }
    const { [name]: _, ...others } = this.kept;
    this.kept = others;
    this.own[name] = now;
    this.shared = '';
  }
  /** The material kept, for others to have as a node; the name it has there. */
  keepMaterial(): string {
    const like = (this.name ?? 'material').replace(/\W+/g, '_').replace(/^(?=\d)/, '_');
    const name = like in this.kept ? like : this.freeType(like);
    this.kept = { ...this.kept, [name]: AsNode(this.toMaterial()) };
    return name;
  }
  /** Another library's put in, over what has the same names. Throws if it isn't one. */
  takeLibrary(library: unknown) {
    if (!isObject(library))
      throw new Error('it has no sub-flows by name');
    for (const [name, definition] of Object.entries(library))
      if (!Name.test(name) || this.types.has(name) || !isObject(definition) || !Array.isArray(definition.stages))
        throw new Error(`"${name}" isn't a sub-flow or a material of stages`);
    this.kept = { ...this.kept, ...library as Record<string, Definition> };
  }
  /** One of the library's taken out of it. Throws if this material has it from there. */
  dropKept(name: string) {
    const { [name]: gone, ...others } = this.kept, before = JSON.stringify(this.toMaterial());
    this.kept = others;
    let without = '';
    try {
      without = JSON.stringify(this.toMaterial());
    } catch { /* (a stage of a kind there is no more) */ }
    if (without !== before) {
      this.kept = { ...others, [name]: gone };
      throw new Error(`This material uses ${name}: give those nodes a separate copy first`);
    }
  }
  /** One that is kept, changed here, is kept as it is now; whether there was one. */
  keepUp(): boolean {
    const name = this.flow.about?.name;
    if (name === undefined || this.shared || !(name in this.kept))
      return false;
    this.kept = { ...this.kept, [name]: this.own[name] };
    return true;
  }
  /** The conditions that something in a sub-flow goes by. */
  private conditionsOf(type: SubflowType): Condition[] {
    const text = JSON.stringify(type.definition.stages) + JSON.stringify(type.definition.inputs ?? {});
    const reads = (name: string) => new RegExp(`(?<![\\w"])${name}\\b(?!")|"${name}"(?!:)`).test(text);
    const inner = this.within(type.material ? this.insideOf(type.definition) : this.scope, () =>
      type.definition.stages.flatMap((s) => this.types.has(s.type) || s.type === type.type ? [] : this.conditionsOf(this.subflow(s.type)!).map((c) => c.name)));
    const more = new Set([...inner, ...reads('surfaceHumidity') ? ['humidity', 'airTemperature', 'surfaceTemperature'] : [], ...reads('dewPoint') || reads('frostPoint') ? ['humidity', 'airTemperature'] : []]);
    return this.conditions.filter(({ name }) => !(type.properties.some((p) => p.name === name)) && (more.has(name) || reads(name)));
  }
  /** Whether a sub-flow is, or has in it, another. */
  private holds(type: string, other: string): boolean {
    const definition = this.types.has(type) ? undefined : this.definition(type);
    return type === other || (!!definition && !IsMaterial(definition) && definition.stages.some((s) => this.holds(s.type, other)));   // (a material has its own)
  }
  /** Whether anything grows on the material. */
  grows() { return !this.nested && this.root.nodes.some((n) => n.kind === 'growth' || (!this.types.has(n.kind) && this.subflow(n.kind)?.growth)); }

  /** Shows the graph at the end of a path: the material's, or a sub-flow's (as it was left, if given). */
  show(path: MaterialGraph['path'], left?: Flow) {
    const isIn = ({ depth }: Scope) => depth <= path.length && this.path.slice(0, depth).every((p, i) => p.name === path[i].name && p.type === path[i].type);
    while (this.nested && !isIn(this.scope))
      this.closeMaterial();
    this.path = path;
    for (let at = this.scope.depth + 1; at <= path.length; ++at)
      if (IsMaterial(this.definition(path[at - 1].type)!))
        this.openMaterial(path.slice(0, at));
    const type = path.length > this.scope.depth ? path.at(-1)!.type : undefined;
    this.shared = '';
    if (type === undefined) {
      this.flow = this.root;
      return;
    }
    if (left && left.about?.name === type) {
      this.flow = left;
      return;
    }
    this.flow = this.open(type);
    this.flow.about!.name = type;
    if (!(type in this.own))
      this.shared = JSON.stringify(this.definitionOf(this.flow));
    this.sort();
    this.arrange();
  }
  /** Shows the insides of a node; false: it has none. */
  enter(id: string): boolean {
    const node = this.flow.nodes.find((n) => n.id === id);
    if (!node || this.types.has(node.kind))
      return false;
    this.show([...this.path, { name: String(node.params.name), type: node.kind }]);
    return true;
  }

  /** What is shown, if it is a sub-flow: to list and change its inputs and outputs. */
  about(): (About & { builtin: boolean, own: boolean, uses: number }) | undefined {
    const { about } = this.flow;
    if (!about)
      return undefined;
    let uses = 0;
    this.everywhere(({ nodes }) => { uses += nodes.filter((n) => n.kind === about.name).length; return false; });
    return { ...about, inputs: [...about.inputs], outputs: [...about.outputs], builtin: this.builtins.has(about.name), own: !this.shared, uses };
  }

  /** Every other graph of the material's, to change (true: it did). */
  private everywhere(change: (flow: Flow) => boolean) {
    if (this.flow !== this.root)
      change(this.root);
    for (const name of Object.keys(this.own))
      if (name !== this.flow.about?.name && !IsMaterial(this.own[name])) {
        const flow = this.open(name);
        if (change(flow))
          this.own[name] = this.definitionOf(flow);
      }
  }
  /** After a change to the sub-flow that is shown: it is the material's own now. */
  private changed() {
    if (!this.flow.about)
      return;
    const now = this.definitionOf(this.flow);
    if (this.shared === JSON.stringify(now))
      return;
    this.shared = '';
    this.own[this.flow.about.name] = now;
  }

  /** The sub-flow that is shown under another name, wherever it is used; what is wrong with the name, if it won't do. */
  renameSubflow(name: string): string {
    const about = this.flow.about!, old = about.name;
    if (name === old)
      return '';
    if (!Name.test(name) || this.types.has(name) || this.subflow(name))
      return Name.test(name) ? `There is a "${name}" already` : 'A name has letters, digits and _ only';
    about.name = name;
    const now = this.definitionOf(this.flow);
    delete this.own[old];
    this.own[name] = now;
    this.shared = '';
    this.path = this.path.map((p) => p.type === old ? { ...p, type: name } : p);
    this.everywhere(({ nodes }) => {
      const users = nodes.filter((n) => n.kind === old);
      users.forEach((n) => { n.kind = name; });
      return users.length > 0;
    });
    return '';
  }
  describeSubflow(description: string) { this.flow.about!.description = description; this.changed(); }

  /** Input `at` of the sub-flow that is shown, changed (undefined: gone), or a new one after the last; what is wrong with it, if it won't do. */
  setInput(at: number, input: SubflowInput | undefined): string {
    const { inputs, name: own } = this.flow.about!, old = inputs[at] as SubflowInput | undefined;
    if (input && input.name !== old?.name) {
      const wrong = this.wrongName(input.name, inputs);
      if (wrong)
        return wrong;
    }
    if (old && old.name !== input?.name) {
      for (const node of this.flow.nodes) {
        this.replace(node, old.name, input?.name);
        this.replace(node, `$${old.name}`, input && `$${input.name}`);
      }
      this.flow.about!.outputs.forEach((o) => { o.expression = replaceName(replaceName(o.expression, old.name, input?.name ?? '0'), `$${old.name}`, input ? `$${input.name}` : '0'); });
      inputs.forEach((i) => { if (i !== old && typeof i.default === 'string') i.default = replaceName(replaceName(i.default, old.name, input?.name ?? '0'), `$${old.name}`, input ? `$${input.name}` : '0'); });
      this.endFields(this.flow);
      this.everywhere(({ nodes }) => nodes.filter((n) => n.kind === own && old.name in n.params).map((n) => {
        if (input)
          n.params[input.name] = n.params[old.name];
        delete n.params[old.name];
      }).length > 0);
    }
    if (input)
      inputs[at] = input;
    else
      inputs.splice(at, 1);
    this.changed();
    return '';
  }
  setOutput(at: number, output: SubflowOutput | undefined): string {
    const { outputs, name: own } = this.flow.about!, before = outputs.map((o) => o.name);
    if (output && output.name !== before[at]) {
      const wrong = this.wrongName(output.name, outputs);
      if (wrong)
        return wrong;
    }
    if (output)
      outputs[at] = output;
    else
      outputs.splice(at, 1);
    this.endFields(this.flow);
    this.changed();
    // What read it by its old name: (one gone: 0; those after it are others' names now)
    const after = before.map((_, i) => output ? i : i === at ? -1 : i > at ? i - 1 : i);
    this.everywhere((flow) => {
      const users = flow.nodes.filter((n) => n.kind === own);
      for (const user of users) {
        const were = user.names, now = this.namesOf(own, String(user.params.name).trim());
        const renamed = were.map((name, i) => [name, now[after[i]] as string | undefined] as const).filter(([a, b]) => a !== b);
        // (by way of names nothing has: one may take another's)
        renamed.forEach(([name], i) => this.renameIn(flow, name, `renamed__${i}`));
        renamed.forEach(([, name], i) => this.renameIn(flow, `renamed__${i}`, name));
        user.names = now;
      }
      return users.length > 0;
    });
    return '';
  }
  private wrongName(name: string, among: { name: string }[]) {
    return !Name.test(name) || ['type', 'name', 'description'].includes(name) ? `"${name}" can't be a name here` : among.some((i) => i.name === name) ? `There is a "${name}" already` : '';
  }
  /** What a graph reads by one name read by another (undefined: 0). */
  private renameIn(flow: Flow, old: string, name: string | undefined) {
    flow.nodes.forEach((n) => this.replace(n, old, name));
    if (flow.about) {
      flow.about.outputs.forEach((o) => { o.expression = replaceName(o.expression, old, name ?? '0'); });
      this.endFields(flow);
      return;
    }
    const { debug, detail } = this.material;
    if (debug)
      this.material.debug = debug.flatMap((d) => d === old ? name ?? [] : d);
    if (detail)
      this.material.detail = renamedIn(detail, old, name ?? '0');
  }

  private freeType(like: string) {
    let i = 1, name = like;
    while (this.types.has(name) || this.subflow(name))
      name = `${like}${++i}`;
    return name;
  }
  /** A node's sub-flow copied, for that node alone. */
  separate(id: string): string | undefined {
    const node = this.flow.nodes.find((n) => n.id === id);
    if (!node || this.types.has(node.kind))
      return undefined;
    const name = this.freeType(node.kind.replace(/\d+$/, ''));
    const copy = { ...structuredClone(this.definition(node.kind)!), name };
    this.own[name] = IsMaterial(copy) ? AsNode(copy as Material) : copy;
    node.kind = name;
    this.changed();
    return name;
  }

  /** Makes a sub-flow of some of the stages, and puts one node in their place. Throws why it can't be. */
  wrap(ids: string[]): string {
    const { nodes, about } = this.flow;
    const chosen = nodes.filter((n) => ids.includes(n.id)), others = nodes.filter((n) => !ids.includes(n.id));
    if (!chosen.length)
      throw new Error('Select the stages first: click one, then Shift and click the others');
    if (chosen.some((n) => n.kind === 'mask'))
      throw new Error('A mask is the material’s own: leave it out');
    const layers = nodes.filter((n) => this.makes(n) === 'layer'), at = layers.map((n) => chosen.includes(n));
    if (at.includes(true) && at.lastIndexOf(true) - at.indexOf(true) >= at.filter(Boolean).length)
      throw new Error('There is another layer between those: choose layers next to each other');
    const made = new Set(chosen.flatMap((n) => n.names));
    const known = this.known(), makers = new Map(others.flatMap((n) => n.names.map((name) => [name, n] as const)));
    // What comes out and goes back in through another stage would go round in a ring.
    const after = new Set<StageNode>();
    for (let grew = true; grew;) {
      grew = false;
      for (const n of others)
        if (!after.has(n) && this.reads(n, known).some((name) => made.has(name) || after.has(makers.get(name)!))) {
          after.add(n);
          grew = true;
        }
    }
    const read = new Set(chosen.flatMap((n) => this.reads(n, known)));
    for (const name of read)
      if (after.has(makers.get(name)!))
        throw new Error(`"${name}" reads one of those and is read by another: choose its stage as well`);

    const name = this.freeType('pattern'), taken = new Set([...known, ...this.known()]);
    let i = 1;
    while (taken.has(`${name}_${i}`))
      ++i;
    const node = `${name}_${i}`;
    const inputs: SubflowInput[] = [], params: Record<string, ParamValue> = {};
    const give = (key: string, standard: InputValue, given: string) => { inputs.push({ name: key, default: standard }); params[key] = given; };
    for (const from of read) {
      if (from.startsWith('$'))
        continue;
      if (makers.has(from))
        give(from, 0, from);
      else if (about?.inputs.some((x) => x.name === from))
        give(from, about.inputs.find((x) => x.name === from)!.default, from);
    }
    // The parameters they read: inputs, which the material still sets.
    const given: Record<string, unknown> = about ? Object.fromEntries(about.inputs.map((x) => [x.name, x.default])) : this.material.params ?? {};
    const renamed: [string, string][] = [];
    for (const [key, value] of Object.entries(given)) {
      const known = about && inputs.some((x) => x.name === key);   // (there $name and name are the same)
      if (!known && chosen.some((n) => this.fields(n.kind).some(({ path }) => new RegExp(`\\$${key}\\b`).test(String(n.params[path])))))
{
        // (a stage and a parameter often have one name: an input can't have it as well)
        const free = (n: string) => !made.has(n) && !read.has(n) && (n === key || !(n in given));
        let own = key, k = 1;
        while (!free(own))
          own = `${key}Amount${k++ > 1 ? k : ''}`;
        give(own, value as InputValue, `$${key}`);
        if (own !== key)
          renamed.push([`$${key}`, `$${own}`]);
      }
    }
    const inside = chosen.map((n) => ({ ...n, params: { ...n.params } }));
    for (const n of inside)
      for (const [old, own] of renamed)
        this.replace(n, old, own);

    // What the others read of them: its outputs, the most read first.
    const count = (of: string) => others.filter((n) => this.reads(n, known).includes(of)).length;
    const texts = about ? about.outputs.map((o) => o.expression) : [...this.material.debug ?? [], JSON.stringify(this.material.detail ?? '')];
    const wanted = [...made].filter((n) => count(n) || texts.some((t) => replaceName(t, n, '') !== t)).sort((a, b) => count(b) - count(a));
    if (!wanted.length && !chosen.some((n) => this.makes(n) === 'layer'))
      wanted.push(chosen.at(-1)!.names[0]);
    this.own[name] = { name, description: '', inputs: Object.fromEntries(inputs.map((x) => [x.name, x.default])), outputs: Object.fromEntries(wanted.map((n) => [n, n])), stages: inside.map((n) => this.stageOf(n)) };

    const single: StageNode = { id: `stage${this.next++}`, type: '', x: 0, y: 0, kind: name, params: { name: node }, names: this.namesOf(name, node), more: {} };
    single.type = single.id;
    for (const { path } of this.fields(name))
      single.params[path] = params[path] ?? '';
    single.x = Math.round(chosen.reduce((sum, n) => sum + n.x, 0) / chosen.length);
    single.y = Math.round(chosen.reduce((sum, n) => sum + n.y, 0) / chosen.length);
    const last = chosen.findLast((n) => this.makes(n) === 'layer') ?? chosen.at(-1)!;
    const layerNames = chosen.filter((n) => this.makes(n) === 'layer').map((n) => String(n.params.name));
    this.flow.nodes = nodes.flatMap((n) => n === last ? [single] : chosen.includes(n) ? [] : [n]);
    wanted.forEach((old, k) => this.renameIn(this.flow, old, single.names[k]));
    if (!about && isObject(this.material.detail) && Array.isArray(this.material.detail.layers))   // (the renderer's detail names layers)
      this.material.detail = { ...this.material.detail, layers: this.material.detail.layers.map((l: unknown) => isObject(l) && layerNames.includes(String(l.layer)) ? { ...l, layer: `${node}_${String(l.layer)}` } : l) };
    this.sort();
    this.changed();
    return node;
  }

  // ---- what the stages of the graph are given

  settings(): Settings[] {
    return this.flow.nodes.filter((n) => !this.types.has(n.kind)).map((n) => {
      const type = this.subflow(n.kind)!, conditions = type.growth ? this.conditionsOf(type) : [];
      const { type: _, name, description: __, ...given } = this.stageOf(n);
      return { id: n.id, name: String(name), type, given, conditions };
    });
  }
  set(id: string, property: string, value: unknown) {
    const node = this.flow.nodes.find((n) => n.id === id);
    if (!node)
      return;
    node.params[property] = asField({ name: property, kind: 'expression', description: '', needed: false }, value);
    this.changed();
  }
  /** A new stage over the others, with what it is given. */
  put(kind: string, given: Record<string, unknown> = {}) {
    const { nodes } = this.flow, over = nodes.filter((n) => this.makes(n) === 'layer' && n.kind !== 'mask').at(-1);
    const id = `added${this.next++}`;
    // Under all that is in the last layer's column; what only says where, in the one before it.
    const x = (over?.x ?? 0) - (this.type(kind).makes === 'layer' ? 0 : 440);
    const foot = [...nodes, ...this.flow.ends].filter((n) => Math.abs(n.x - x) < 400).map((n) => n.y + 90 + 24 * Object.keys(n.params).length + (n.id === SurfaceId ? 24 * this.surface.length : 100));
    this.add({ id, type: kind, x, y: Math.max(0, ...foot), params: {} });
    for (const [key, value] of Object.entries(given))
      this.set(id, key, value);
    this.sort();
    this.changed();
    return id;
  }

  /** The names of the values that stages make, for a list to choose from. */
  values() { return this.flow.nodes.filter((n) => this.makes(n) === 'value' || !this.types.has(n.kind)).flatMap((n) => n.names); }
  /** What the material as a whole knows one of them by. */
  valueName(name: string) { return [...this.path.map((p) => p.name), name].join('_'); }

  private makes(node: StageNode) { return this.type(node.kind).makes; }

  private fields(kind: string): Field[] {
    const { properties } = this.type(kind), more = this.types.has(kind) ? [] : this.conditionsAsFields(kind);
    return [...properties, ...more].flatMap((property): Field[] => {
      const { name } = property;
      if (property.kind === 'channel')
        return [{ path: name, property, label: name }, { path: `${name}.mask`, property, label: '· where' }];
      if (property.kind === 'expressions')
        return ['albedo', 'roughness', 'metalness'].map((of, i) => ({ path: `${name}.${i}`, property, label: `${name}: ${of}` }));
      return [{ path: name, property, label: name }];
    });
  }

  /** A sub-flow in which something grows can be told a condition of its own. */
  private conditionsAsFields(kind: string): StageProperty[] {
    const type = this.subflow(kind)!;
    return type.growth ? this.conditionsOf(type).map(({ name, description }) => ({ name, kind: 'expression', description, needed: false })) : [];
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
    const known = new Set(this.fields(type).map(({ property }) => property.name));
    const id = `stage${this.next++}`;
    return { id, type: id, x: 0, y: 0, kind: type, params, names: this.namesOf(type, name), more: Object.fromEntries(Object.entries(rest).filter(([k]) => !known.has(k))) };
  }

  private stageOf(node: StageNode): Stage {
    const stage: Stage = { type: node.kind, name: String(node.params.name).trim(), ...node.more };
    for (const property of new Set(this.fields(node.kind).map((f) => f.property))) {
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
    if (!this.types.has(kind))
      return this.subflow(kind)!.outputs.map((o, i) => i ? `${name}_${o}` : name);
    if (this.type(kind).makes === 'layer')
      return [];
    const names = name.split(',').map((n) => n.trim());
    const second = { flow: 'Deposit', branches: 'Cover' }[kind];
    return second ? [names[0], names[0] + second] : names;
  }

  // ---- the graph

  /** Each node's fields that hold expressions. */
  private expressions(kind: string) {
    // (in a sub-flow a number of a stage's can be one of its inputs)
    return this.fields(kind).filter(({ property }) => (this.flow.about && ['number', 'integer'].includes(property.kind)) || ['expression', 'expressions', 'channel', 'value'].includes(property.kind));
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

  /** Who makes each name that can be read here: its node and its pin. */
  private makers(): Map<string, [string, string]> {
    const { nodes, about } = this.flow;
    return new Map([
      ...this.conditions.map((c, i) => [c.name, [ConditionsId, `out:${i}`]] as const),
      ...Derived.map((name, i) => [name, [ConditionsId, `out:${this.conditions.length + i}`]] as const),
      ...about?.inputs.flatMap(({ name }, i) => [name, `$${name}`].map((n) => [n, [InputsId, `out:${i}`]] as const)) ?? [],
      ...nodes.toReversed().flatMap((n) => n.names.map((name, i) => [name, [n.id, `out:${i}`]] as const)),
      ...this.surface.map((name, i) => [name, [SurfaceId, `out:${i}`]] as const),
    ] as [string, [string, string]][]);
  }
  private known() { return new Set(this.makers().keys()); }
  /** An input pin of its own for each of a sub-flow's inputs that is worked out: wired, or likely to be. */
  private slots(node: StageNode | undefined, kind: string, known: Set<string>): Field[] {
    if (this.types.has(kind))
      return [];
    return this.fields(kind).filter(({ path, property }) => ['where', 'amount'].includes(path) || (typeof property.default === 'string' && !this.conditions.some((c) => c.name === path)) || (node && this.namesOfText(node.params[path], known).length > 0));
  }
  private namesOfText(text: ParamValue | undefined, known: Set<string>) { return [...new Set([...String(text ?? '').matchAll(Names)].map(([name]) => name).filter((name) => known.has(name)))]; }

  graph(): FlowGraph {
    const edges: FlowEdge[] = [];
    const wire = (from: string, out: string, to: string, pin: string) =>
      edges.push({ id: `${from}.${out}>${to}.${pin}`, from: { node: from, pin: out }, to: { node: to, pin } });
    const makers = this.makers(), known = new Set(makers.keys());
    const { nodes, ends, about } = this.flow;
    let below: string | undefined;
    for (const node of nodes) {
      const slots = this.slots(node, node.kind, known);
      for (const { path } of slots)
        for (const name of this.namesOfText(node.params[path], known))
          wire(...makers.get(name)!, node.id, `set:${path}`);
      for (const name of slots.length || !this.types.has(node.kind) ? [] : this.reads(node, known)) {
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
      wire(below, 'look', about ? OutputsId : MaterialId, 'below');
    about?.outputs.forEach(({ expression }, i) => {
      for (const name of this.namesOfText(expression, known))
        wire(...makers.get(name)!, OutputsId, `set:out.${i}`);
    });
    if (!about) this.material.debug?.forEach((name, i) => {
      const maker = makers.get(name);
      if (maker)
        wire(...maker, MaterialId, `debug:${i}`);
    });
    // (what it is in: shown where something goes by it)
    const climate = edges.some((e) => e.from.node === ConditionsId) || nodes.some((n) => n.kind === 'growth' || (!this.types.has(n.kind) && this.subflow(n.kind)?.growth));
    this.shown = { nodes: [...ends.filter((n) => n.id !== ConditionsId || climate), ...nodes].map(({ id, type, x, y, params }) => ({ id, type, x, y, params })), edges };
    return this.shown;
  }

  /** The menu's stages, then each node's own spec. */
  specs(): NodeSpec[] {
    const known = this.known();
    const value = (name: string, label: string): PinDef => ({ name, type: 'values', label });
    const { nodes, about } = this.flow;
    const spec = (kind: string, names: string[], reads: string[], node?: StageNode): Pick<NodeSpec, 'inputs' | 'outputs' | 'params'> => {
      const { makes } = this.type(kind);
      if (!this.types.has(kind))
        return {
          inputs: [...makes === 'layer' ? [{ name: 'below', type: 'look', label: 'below' }] : [], ...this.slots(node, kind, known).map(({ path }) => value(`set:${path}`, path))],
          outputs: [...makes === 'layer' ? [{ name: 'look', type: 'look', label: 'look' }] : [], ...this.subflow(kind)!.outputs.map((name, i) => value(`out:${i}`, name))],
          // (a condition only where it is told one: there are many)
          params: [{ name: 'name', kind: 'string', default: '' }, ...this.fields(kind).filter(({ path }) => !this.conditions.some((c) => c.name === path) || (node && node.params[path] !== '' && node.params[path] !== undefined) || this.type(kind).properties.some((p) => p.name === path)).map((f) => asParam(f, true))],
        };
      const into = this.multiplied(kind);
      return {
        inputs: [
          ...makes === 'layer' ? [{ name: 'below', type: 'look', label: 'below' }] : [],
          ...reads.map((name) => value(`in:${name}`, name)),
          ...into.length ? [value('add', makes === 'layer' ? '× where' : `× ${into[0]}`)] : [],
        ],
        outputs: makes === 'layer' ? [{ name: 'look', type: 'look', label: 'look' }] : names.map((name, i) => value(`out:${i}`, name || 'value')),
        params: [{ name: 'name', kind: 'string', default: '' }, ...this.fields(kind).map((f) => asParam(f, !!about))],
      };
    };
    const hasMask = !!about || nodes.some((n) => n.kind === 'mask');
    return [
      ...[...this.types.values()].filter((t) => t.type !== 'mask' || !hasMask).map((t): NodeSpec =>
        ({ type: t.type, title: capital(t.type), category: MenuCategory[t.makes], description: t.description, ...spec(t.type, [''], []) })),
      ...this.addable().map((t): NodeSpec => ({ type: t.type, title: capital(t.type), category: MenuCategory.subflow, description: t.material ? `The whole material, over what is there: ${t.description}` : t.description, ...spec(t.type, [''], []) })),
      { type: SurfaceId, title: 'The part', category: Hidden('end'), description: 'Measured on the part itself: how convex it is, its creases, how shut in, where hands rest', inputs: [], outputs: this.surface.map((name, i) => value(`out:${i}`, name)), params: [] },
      { type: MaterialId, title: 'Material', category: Hidden('end'), description: 'The finished look, and up to three values for the masks image', inputs: [{ name: 'below', type: 'look', label: 'look' }, ...['red', 'green', 'blue'].map((c, i) => value(`debug:${i}`, `masks: ${c}`))], outputs: [], params: [] },
      { type: ConditionsId, title: 'Conditions', category: Hidden('end'), description: 'What the part is in: what grows goes by them', inputs: [], outputs: [...this.conditions.map((c) => c.name), ...Derived].map((name, i) => value(`out:${i}`, name)), params: [] },
      { type: InputsId, title: 'Inputs', category: Hidden('end'), description: 'What this sub-flow is given where it is used', inputs: [], outputs: about?.inputs.map(({ name }, i) => value(`out:${i}`, name)) ?? [], params: [] },
      { type: OutputsId, title: 'Outputs', category: Hidden('end'), description: 'What others read of this sub-flow. Wire a value to the last pin for another output', inputs: [{ name: 'below', type: 'look', label: 'look' }, ...about?.outputs.map(({ name }, i) => value(`set:out.${i}`, name)) ?? [], value('add', '+ output')], outputs: [], params: about?.outputs.map(({ name }, i): ParamDef => ({ name: `out.${i}`, label: name, kind: 'string', default: '' })) ?? [] },
      ...nodes.map((node): NodeSpec => {
        const type = this.type(node.kind);
        const { description } = node.more;
        return { type: node.id, title: `${capital(node.kind)}: ${(this.types.has(node.kind) && node.names.join(', ')) || String(node.params.name)}`, category: Hidden(this.types.has(node.kind) ? type.makes : 'subflow'), description: typeof description === 'string' ? `${type.description}: ${description}` : type.description, ...spec(node.kind, node.names, this.reads(node, known), node) };
      }),
    ];
  }

  /** The fields a value wired to the node's last pin multiplies. */
  private multiplied(kind: string): string[] {
    const { makes, properties } = this.type(kind);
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
      const own = this.flow.nodes.find((n) => n.id === node.id) ?? this.flow.ends.find((n) => n.id === node.id);
      if (own)
        Object.assign(own, { x: node.x, y: node.y, params: { ...own.params, ...node.params } });
      else if (!were.has(node.id))
        this.add(node);
    }
    this.flow.nodes = this.flow.nodes.filter((n) => kept.has(n.id));
    const { about } = this.flow, end = this.flow.ends.find((n) => n.id === OutputsId);
    about?.outputs.forEach((o, i) => { o.expression = String(end!.params[`out.${i}`]); });
    this.flow.nodes.forEach((n) => this.rename(n));

    const same = (a: FlowEdge, b: FlowEdge) => a.from.node === b.from.node && a.from.pin === b.from.pin && a.to.node === b.to.node && a.to.pin === b.to.pin;
    const added = graph.edges.filter((e) => !before.edges.some((b) => same(b, e)));
    const gone = before.edges.filter((b) => !graph.edges.some((e) => same(b, e)) && kept.has(b.from.node) && kept.has(b.to.node));
    for (const { from, to } of gone)
      if (!added.some((e) => e.to.node === to.node && e.to.pin === to.pin))
        this.wire(to.node, to.pin, undefined, undefined, from);
    for (const { from, to } of added)
      this.wire(to.node, to.pin, from.node, from.pin);

    this.flow.nodes.filter((n) => !were.has(n.id)).forEach((n) => this.complete(n));

    const known = this.known();
    if (this.material.debug && !about)
      this.material.debug = this.material.debug.filter((name) => known.has(name));
    this.sort();
    this.changed();
  }

  /** A pin given another's output, or (no `from`) none: `was`, the one it had. */
  private wire(to: string, pin: string, from: string | undefined, out: string | undefined, was?: { node: string, pin: string }) {
    const { nodes, about } = this.flow;
    const target = nodes.find((n) => n.id === to), source = nodes.find((n) => n.id === from);
    if (pin === 'below') {   // a layer painted right after another; a chain has no gaps, so to unwire one does nothing
      const over = source && nodes.filter((n) => n !== (target ?? source));
      if (!over || (target && source === target))
        return;
      if (target)
        over.splice(over.indexOf(source) + 1, 0, target);
      else
        over.push(source);
      this.flow.nodes = over;
      return;
    }
    const at = Number(out?.split(':')[1]);
    const name = from === SurfaceId ? this.surface[at] : from === InputsId ? about?.inputs[at].name : from === ConditionsId ? [...this.conditions.map((c) => c.name), ...Derived][at] : source?.names[at];
    if (pin.startsWith('set:') || to === OutputsId) {   // a sub-flow's input, or an output of the one that is shown: what is wired is all of it
      const path = pin.slice('set:'.length), end = this.flow.ends.find((n) => n.id === to);
      if (to === OutputsId && pin === 'add') {
        if (!name)
          return;
        let key = name.replace(/^\$/, ''), i = 1;
        while (about!.outputs.some((o) => o.name === key))
          key = `${name}${++i}`;
        this.setOutput(about!.outputs.length, { name: key, expression: name });
        return;
      }
      const params = (target ?? end)!.params, old = String(params[path]);
      const gone = was && [...this.makers()].filter(([, [node, p]]) => node === was.node && p === was.pin).map(([n]) => n);
      params[path] = name ?? (gone?.includes(old.trim()) ? '' : (gone ?? []).reduce((text, n) => replaceName(text, n, '0'), old));
      if (to === OutputsId)
        about!.outputs[Number(path.split('.')[1])].expression = String(params[path]);
      return;
    }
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
    const { nodes } = this.flow;
    const kind = this.types.has(node.type) || this.subflow(node.type) ? node.type : nodes.find((n) => n.id === node.type)?.kind;
    if (!kind)
      return;
    const taken = new Set([...this.known(), ...nodes.map((n) => n.params.name)]);
    let i = 1;
    while (taken.has(`${kind}${i}`))
      ++i;
    const name = `${kind}${i}`;
    const params: Record<string, ParamValue> = { ...node.params, name };
    if (kind === 'layer')
      params.roughness ||= '0.5';
    for (const { path, property } of this.fields(kind))
      params[path] ??= asField(property, undefined);
    // (another of one that has a seed: another pattern)
    const alike = nodes.filter((n) => n.kind === kind).length;
    if (alike && !this.types.has(kind) && 'seed' in params)
      params.seed = String(alike);
    const made: StageNode = { ...node, type: node.id, kind, params, names: this.namesOf(kind, name), more: {} };
    // Over the layers there are, under the mask.
    const last = nodes.findIndex((n) => n.kind === 'mask');
    nodes.splice(last >= 0 && kind !== 'mask' ? last : nodes.length, 0, made);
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
    const others = new Set([...this.surface, ...this.flow.nodes.filter((n) => n !== node).flatMap((n) => n.names), ...this.flow.about?.inputs.map((x) => x.name) ?? []]);
    if (!names.every((n) => Name.test(n) && !others.has(n)) || new Set(names).size !== names.length)
      return;
    node.names.forEach((old, i) => {
      if (old === names[i])
        return;
      this.flow.nodes.forEach((n) => { if (n !== node) this.replace(n, old, names[i]); });
      this.renameIn({ nodes: [], ends: this.flow.ends, ...this.flow.about && { about: this.flow.about } }, old, names[i]);
    });
    node.names = names;
  }

  /** What is read before what reads it, and the layers as they are chained; otherwise in the order they were. */
  private sort() {
    const known = this.known(), { nodes } = this.flow;
    const makers = new Map(nodes.flatMap((n) => n.names.map((name) => [name, n] as const)));
    const layers = nodes.filter((n) => this.makes(n) === 'layer');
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
      layers.slice(0, Math.max(0, layers.indexOf(node))).forEach(visit);   // (a sub-flow that paints and is read: after those below it)
      sorted.push(node);
    };
    nodes.forEach(visit);
    this.flow.nodes = sorted;
  }

  // ---- where the nodes are

  /** Lays the nodes out: what is read left of what reads it, the layers down the right side. */
  arrange() {
    const graph = this.graph(), { nodes, ends } = this.flow;
    const specs = Object.fromEntries(this.specs().map((s) => [s.type, s])) as SpecMap;
    const height = (id: string) => {
      const spec = specs[id];
      return 62 + 24 * (Math.max(spec.inputs.length, spec.outputs.length) + spec.params.length);
    };
    const layers = nodes.filter((n) => this.makes(n) === 'layer').map((n) => n.id);
    const finals = [MaterialId, OutputsId];
    const column = new Map<string, number>(graph.nodes.filter((n) => ends.some((e) => e.id === n.id) && !finals.includes(n.id)).map((n) => [n.id, 0]));
    const values = nodes.filter((n) => this.makes(n) !== 'layer').map((n) => n.id);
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
    columns.push(ends.filter((n) => finals.includes(n.id)).map((n) => n.id));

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
    for (const node of [...nodes, ...ends])
      Object.assign(node, place.get(node.id));
    // (not shown yet: under the part, for when something goes by them)
    const surface = place.get(SurfaceId);
    if (surface && !place.has(ConditionsId))
      Object.assign(ends.find((n) => n.id === ConditionsId)!, { x: surface.x, y: surface.y + height(SurfaceId) });
  }

  // ---- what Patina says of it

  /** An error of Patina's ("worn_paint: grime.expression: ..."), at the node it is about. */
  issue(message: string): Issue {
    const text = this.name && message.startsWith(`${this.name}: `) ? message.slice(this.name.length + 2) : message;
    const [, whole = '', rest = text] = /^([^:"]+): ([^]*)$/.exec(text) ?? [];
    const { nodes } = this.flow, inside = this.path.map((p) => `${p.name}_`).join('');
    const where = whole.replace(/^let\./, '').startsWith(inside) ? whole.replace(inside, '') : whole;
    const index = /^stages\[(\d+)\]/.exec(where);
    const named = (list: StageNode[], name: string) => list.find((n) => n.params.name === name || n.names.includes(name));
    const isValue = where.startsWith('let.');
    const path = where.replace(/^let\./, '');
    const inOrder = [...nodes].reverse().sort((a, b) => Number(this.makes(a) === 'value') - Number(this.makes(b) === 'value'));
    const among = isValue ? nodes.filter((n) => this.makes(n) === 'value') : inOrder;
    const node = index ? nodes[Number(index[1])] : named(among, path) ?? named(among, path.split('.')[0]) ??
      nodes.find((n) => !this.types.has(n.kind) && path.startsWith(`${String(n.params.name)}_`));   // (in a sub-flow of this one's)
    return { level: 'error', node: node?.id ?? (this.flow.about ? OutputsId : MaterialId), message: node ? rest : text };
  }
}

/** Whether a sub-flow is a whole material: what others are given is `inputs`, not `params`. */
function IsMaterial(definition: Definition) { return definition.params !== undefined; }
function AsNode(material: Material): Definition { return { ...material, params: material.params ?? {} }; }

// ---- fields

function isObject(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }
function capital(text: string) { return text[0].toUpperCase() + text.slice(1); }

/** `inside`: in a sub-flow, or of one, where a number can be one of its inputs ($name). */
function asParam({ path, property, label }: Field, inside: boolean): ParamDef {
  const { kind, choices } = property;
  const shown = property.default === undefined ? undefined : String(asField(property, property.default));
  if ((kind === 'number' || kind === 'integer') && !inside) {
    const usual = Number(property.default ?? property.least ?? 0);
    return { name: path, label, kind: 'number', default: usual, min: property.least, step: kind === 'integer' ? 1 : 10 ** (Math.floor(Math.log10(Math.abs(usual) || 1)) - 1) };
  }
  if (kind === 'toggle')
    return { name: path, label, kind: 'bool', default: property.default === true };
  if (kind === 'choice')
    return { name: path, label, kind: 'enum', options: choices ?? [], default: shown ?? choices?.[0] ?? '' };
  if (kind === 'direction')
    return { name: path, label, kind: 'string', default: property.needed ? 'up' : '', placeholder: [...choices ?? [], 'x, y, z'].join(' | ') };
  if (kind === 'number' || kind === 'integer')
    return { name: path, label, kind: 'string', default: String(property.default ?? property.least ?? 0) };
  return { name: path, label, kind: 'string', default: '', placeholder: shown };
}

function asField(property: StageProperty, value: unknown): ParamValue {
  switch (property.kind) {
    case 'number': case 'integer': return typeof value === 'string' ? value : Number(value ?? property.default ?? property.least ?? 0);
    case 'toggle': return Boolean(value ?? property.default);
    case 'choice': return String(value ?? property.default ?? property.choices?.[0]);
    case 'expression': return Array.isArray(value) ? `[${value.join(', ')}]` : value === undefined ? '' : String(value);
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
  if (property.kind === 'range' || property.kind === 'direction' || (property.kind === 'expression' && /^\[.*\]$/.test(text))) {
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
