import { PatinaClient, type BakedPart, type Catalogue, type Conditions, type Definition, type InputImage, type InputValue, type Material, type Presets } from '@helpsl/patina';
import { createTracer, type Commit, type FlowGraph } from 'flowgraph';
import { FlowEditor } from 'flowgraph/editor';
import AttachFullscreenButton from '../../src/core/FullscreenButton';
import { MaterialGraph, PinColors } from '../../src/patina/Graph';
import { Parts, type Part } from '../../src/patina/Parts';
import { PartView, Shown } from '../../src/patina/PartView';
import wasmUrl from '../../src/patina/package/patina.wasm?url';
import workerUrl from '../../src/patina/PatinaWorker.ts?moduleworker';

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const status = $('patina-status');

// ---- Patina, in its worker

const patina = new PatinaClient(new Worker(`${workerUrl}?wasm=${encodeURIComponent(new URL(wasmUrl, location.href).href)}`, { type: 'module' }));

/** What the editor offers, whatever the material; `why`: what keeps it from baking in WebGL2. */
async function ReadLibrary() {
  const [{ reason }, builtins, types, catalogue, library] = await Promise.all([patina.ready, patina.builtins(), patina.stageTypes(), patina.catalogue(), patina.subflows()]);
  const { nodes } = await patina.materialGraph(builtins[0]);
  return { builtins, types, surface: nodes[0].outputs.filter((name) => name !== 'solid'), why: reason, catalogue, library };
}

type Images = Record<string, InputImage>;
const BakePart = (material: Material, part: Part, texel: number, images: Images) =>
  patina.bake(part.mesh, { material, texel, normals: true }, { name: 'preview', contacts: part.contacts, images });
/** Its three tiles, facing x, y and z, up being y. */
function BakeTiles(material: Material, metres: number, texel: number, images: Images) {
  const pixels = 2 ** Math.max(8, Math.min(11, Math.round(Math.log2(metres / texel))));
  return Promise.all((['x', 'y', 'z'] as const).map((facing) => patina.bakeRepeating({ material, normals: true }, { metres, pixels, facing, up: [0, 1, 0], images })));
}

// ---- the page

async function Start() {
  const view = new PartView($<HTMLCanvasElement>('patina-canvas'));
  AttachFullscreenButton($<HTMLButtonElement>('canvas-fullscreen'), $('patina-root'), $('patina-canvas'));
  const library = await ReadLibrary();
  const { builtins, catalogue } = library;
  const picker = $<HTMLSelectElement>('patina-material');
  const groups = catalogue.groups ?? [{ name: 'Materials', materials: builtins }];
  picker.replaceChildren(...groups.map(({ name, materials }) => Group(name, materials.map((m) => [Words(m), m]))));
  picker.value = builtins.includes('worn_paint') ? 'worn_paint' : builtins[0];
  picker.disabled = false;
  await new Editor(view, library).open(picker.value);
}

const Words = (name: string) => name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
function Group(label: string, options: [text: string, value: string][]) {
  const group = document.createElement('optgroup');
  group.label = label;
  group.append(...options.map(([text, value]) => new Option(text, value)));
  return group;
}
type Library = Awaited<ReturnType<typeof ReadLibrary>>;
/** The sub-flows kept for any material, in this browser. */
const Store = 'patina-subflows';
function Kept(): Record<string, Definition> {
  try {
    return JSON.parse(localStorage.getItem(Store) ?? '{}') as Record<string, Definition>;
  } catch {   // (no storage here, or not ours)
    return {};
  }
}
function Keep(kept: Record<string, Definition>) {
  try {
    localStorage.setItem(Store, JSON.stringify(kept));
  } catch {
    throw new Error('This browser keeps nothing for the page');
  }
}
/** What is typed for an input's default: a number, a colour, or an expression. */
function AsValue(text: string): InputValue {
  const list = /^\[(.*)\]$/.exec(text)?.[1].split(',').map(Number);
  if (list?.length === 3 && list.every(Number.isFinite))
    return list;
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : text || 0;
}
/** From where to where a condition's slider goes. Days run from hours to decades, more than one slider holds: to four times what it is at. */
function Reach({ name, least, most }: { name: string, least: number, most: number }, value: number): [number, number] {
  return name.endsWith('Temperature') ? [-40, 60] : name === 'days' ? [least, 4 * Math.max(100, value)] : name === 'airflow' ? [least, 8] : [least, most];
}
/** A slider, or a colour, with its name and what it is at (`unset`: what it says until it is moved). */
function Control(name: string, value: number | number[], set: (value: number | number[]) => void, least?: number, most?: number, about = '', unit = '', unset?: string) {
  const label = document.createElement('label'), text = document.createElement('span'), input = document.createElement('input'), output = document.createElement('output');
  text.textContent = Words(name);
  label.title = about;
  if (typeof value === 'number') {
    const to = most ?? (value >= 0.02 || value === 0 ? Math.max(1, 2 * value) : 4 * value), from = least ?? 0;
    Object.assign(input, { type: 'range', min: String(from), max: String(to), step: String((to - from) / 200), value: String(value) });
    const say = () => { output.textContent = String(Number(input.valueAsNumber.toPrecision(3))) + (unit && ` ${unit}`); };
    input.addEventListener('input', () => { say(); set(Number(input.valueAsNumber.toPrecision(6))); });
    say();
    if (unset)
      output.textContent = unset;
  } else {
    Object.assign(input, { type: 'color', value: ToHex(value) });
    input.addEventListener('input', () => set(FromHex(input.value)));
  }
  label.append(text, output, input);
  return label;
}

/** Where a whole material goes until it is told. */
const Patches = 'smooth(0.45, 0.55, fbm(25, 4, 3))';

/** The part some materials show best on. */
const Best: Record<string, string> = Object.fromEntries(([
  ['Broken block', 'granite basalt sandstone limestone travertine marble slate onyx alabaster porphyry gneiss rock mortar sintered ice regolith rubble'],
  ['Block, corner cut off', 'wood bamboo cork laminate printed'],
  ['Rock face, 2 m', 'fractured_rock lava_lining'],
  ['Folded sheet', 'fabric aged_fabric cloth coated_cloth pleather foil quilt foam'],
  ['Flat plate', 'solar_cells radiator film stainless_heat'],
  ['Ball', 'nacre nacre_pearl coated_glass'],
  ['Flanged pipe', 'bare_metal aged_bare old_bare aged_metal casting rubber'],
] as const).flatMap(([part, names]) => names.split(' ').map((name) => [name, part])));
/** Whether a solid's beds, plies or layers are across its axis, and so lie flat with it up. */
const Bedded = (name: string, preset: string) => ['Broken block', 'Rock face, 2 m'].includes(Best[name]) || ['laminate', 'printed'].includes(name) || preset.includes('plywood');

/** The material without what grows off its branches, the slowest thing there is to bake. */
function WithoutFinerGrowth(material: Material): Material {
  const coarse = <T extends { stages?: Material['stages'] }>(of: T): T =>
    ({ ...of, stages: of.stages?.map((stage) => stage.type === 'dendrites' ? { ...stage, fine: 0 } : stage) });
  return { ...coarse(material), ...(material.library && { library: Object.fromEntries(Object.entries(material.library).map(([name, flow]) => [name, coarse(flow)])) }) };
}

class Editor {
  private view: PartView;
  private why: string;
  private graph: MaterialGraph;
  private flow: FlowEditor;
  private part: Part;
  private library: Library;
  /** The pictures chosen for the names in the material's `images`. */
  private images: Record<string, InputImage> = {};
  /** The built-in it began as: its light and its presets. */
  private name = '';
  /** The settings that are unfolded, by their nodes' ids. */
  private unfolded = new Set<string>();
  /** Snapshots of the graph, and which of them is shown. */
  private history: string[] = [];
  private at = -1;
  private settling = 0;
  private baking = false;
  /** Whether a slider is being dragged, and whether the last bake was the quicker one for that. */
  private dragging = false;
  private drafted = false;
  private again = false;
  /** What a change says of itself, after its bake. */
  private say = '';

  constructor(view: PartView, library: Library) {
    const { types, surface, why, library: { subflows, conditions } } = library;
    this.library = library;
    this.view = view;
    this.why = why;
    this.graph = new MaterialGraph(types, surface, subflows, conditions);
    this.graph.kept = Kept();
    this.flow = new FlowEditor($('patina-flow'), {
      graph: { nodes: [], edges: [] }, specs: [], issues: [], tracer: createTracer(), pinColors: PinColors,
      onChange: (graph, commit) => this.changed(graph, commit),
    });
    const part = $<HTMLSelectElement>('patina-part');
    const cut = $<HTMLInputElement>('patina-cut');
    const make = () => {
      this.part = Object.assign({}, ...Object.values(Parts))[part.value](cut.valueAsNumber) as Part;
      $('patina-cut-form').hidden = part.value !== 'Sliced block';
      cut.previousElementSibling!.textContent = `${Math.round(100 * cut.valueAsNumber)}%`;
    };
    make();
    this.part ??= Parts.Parts['Control box'](0);
    part.addEventListener('change', () => {
      make();
      view.frame(this.part);
      void this.bake();
    });
    cut.addEventListener('input', () => { make(); void this.bake(); });
    $<HTMLInputElement>('patina-ruler').addEventListener('change', (e) => {
      view.ruler = (e.target as HTMLInputElement).checked;
      view.draw();
    });
    $('patina-preset').addEventListener('change', (e) => this.preset((e.target as HTMLSelectElement).value));
    $('patina-add').addEventListener('change', (e) => this.add(e.target as HTMLSelectElement));
    $('patina-open').addEventListener('click', () => this.enter(this.selected()[0]));
    $('patina-wrap').addEventListener('click', () => this.attempt(() => {
      const made = this.graph.wrap(this.selected());
      return `${made} has them now. Open it to name it, its inputs and its outputs.`;
    }));
    $('patina-separate').addEventListener('click', () => this.attempt(() => {
      const made = this.graph.separate(this.selected()[0]);
      if (!made)
        throw new Error('Select a sub-flow first');
      return `It is a sub-flow of its own now: ${made}`;
    }));
    // (the editor makes its nodes anew when their pins change: so not on the nodes)
    this.flow.element.addEventListener('dblclick', (e) => {
      const target = e.target as Element;
      if (!target.closest('input, select, [data-pin]'))
        this.enter(target.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId);
    });
    $('patina-detail').addEventListener('change', () => void this.bake());
    $('patina-shown').addEventListener('change', () => void this.bake());
    $('patina-material').addEventListener('change', (e) => void this.open((e.target as HTMLSelectElement).value));
    $('patina-root').addEventListener('pointerdown', (e) => { this.dragging = e.target instanceof HTMLInputElement && e.target.type === 'range'; });
    for (const end of ['pointerup', 'pointercancel'])
      window.addEventListener(end, () => {
        this.dragging = false;
        if (this.drafted)
          void this.bake();
      });
    $('patina-undo').addEventListener('click', () => this.step(-1));
    $('patina-redo').addEventListener('click', () => this.step(1));
    $('patina-arrange').addEventListener('click', () => {
      this.graph.arrange();
      this.refresh();
      this.fit();
      this.settle();
    });
    $('patina-root').addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
        return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        this.step(key === 'y' || e.shiftKey ? 1 : -1);
      }
    });
    $('patina-library-keep').addEventListener('click', () => this.attempt(() => { const name = this.graph.keepMaterial(); return this.shelved(`${name} is in your library, for others to have as a node`); }));
    $('patina-library-save').addEventListener('click', () => this.saveLibrary());
    $('patina-library-load').addEventListener('change', (e) => void this.loadLibrary(e.target as HTMLInputElement));
    this.shelf();
    const json = $<HTMLDetailsElement>('patina-json');
    json.addEventListener('toggle', () => this.writeJson());
    $('patina-json-apply').addEventListener('click', () => {
      try {
        this.load(JSON.parse($<HTMLTextAreaElement>('patina-json-text').value) as Material);
      } catch (error) {
        status.textContent = `That isn't a material as stages: ${(error as Error).message}`;
      }
    });
  }

  async open(name: string) {
    this.history = [];
    this.at = -1;
    this.name = name;
    const presets = Object.keys(this.presets());
    $<HTMLSelectElement>('patina-preset').replaceChildren(new Option('As it comes', ''), ...presets.map((p) => new Option(Words(p), p)));
    $('patina-preset-label').hidden = !presets.length;
    const material = this.stand(await patina.materialStages(name));
    // Something it shows on; else a solid is best seen on something cut from one, and a film on something curved.
    const part = $<HTMLSelectElement>('patina-part'), kind = (part.selectedOptions[0].parentElement as HTMLOptGroupElement).label;
    const wanted = material.stock ? 'Cut from a solid' : material.film ? 'Sheets' : 'Parts';
    if (Best[name] ? part.value !== Best[name] : kind !== wanted) {
      part.value = Best[name] ?? (material.stock ? 'Block, corner cut off' : material.film ? 'Curved strip' : 'Control box');
      part.dispatchEvent(new Event('change'));
    }
    this.load(material);
  }

  /** A solid with its beds, plies or layers lying flat: its axis is the part's z unless turned, and up is y here. */
  private stand(material: Material, preset = ''): Material {
    const stock = material.stock as { axis?: number[] } | undefined;
    if (this.name === 'stainless_heat')   // (its weld along the middle of the plate's top)
      return { ...material, stock: { ...stock, at: [0, -0.033, 0] } };
    return !stock || stock.axis || !Bedded(this.name, preset) ? material
      : { ...material, stock: { ...stock, axis: [0, 1, 0], along: [1, 0, 0] } };
  }

  private presets(): Presets { return this.library.catalogue.materials?.[this.name]?.presets ?? {}; }

  /** The built-in again, with a preset's parameters. */
  private async preset(name: string) {
    const material = this.stand(await patina.materialStages(this.name), name);
    const stock: Record<string, unknown> = { ...material.stock as object };
    for (const [key, value] of Object.entries(this.presets()[name]?.params ?? {}))
      if (key.startsWith('stock'))
        stock[key.slice(5).toLowerCase()] = value;
      else
        material.params = { ...material.params, [key]: value };
    this.load(material.stock ? { ...material, stock } : material);
  }

  // ---- sub-flows

  private selected() { return [...this.flow.element.querySelectorAll<HTMLElement>('.flow-node.selected')].map((n) => n.dataset.nodeId!); }

  /** A change to the graph that may not be possible: what it says, or why not. */
  private attempt(change: () => string) {
    try {
      this.say = change();
      this.redraw();
      this.settle();
      if (!this.baking && this.say) {   // (nothing to bake)
        status.textContent = this.say;
        this.say = '';
      }
    } catch (error) {
      status.textContent = (error as Error).message;
    }
  }

  private enter(id: string | undefined) {
    this.settle();
    if (!id || !this.graph.enter(id)) {
      status.textContent = 'Select a sub-flow or a material’s node first, or double-click one';
      return;
    }
    this.moved();
  }
  /** Another graph is shown: no change to the material. */
  private moved() {
    this.history[this.at] = this.graph.snapshot();
    this.unfolded.clear();
    this.redraw();
    this.fit();
    void this.bake();   // (a value that is shown may be another now)
  }

  /** What is around the graph: where it is, and what its sub-flows are given. */
  private redraw() {
    this.refresh();
    this.parameters();
    this.panel();
    this.settings();
    this.climate();
    this.addable();
    const at = (name: string, path: MaterialGraph['path'], current: boolean) => {
      const button = document.createElement('button');
      Object.assign(button, { type: 'button', textContent: name });
      if (current)
        button.setAttribute('aria-current', 'page');
      else
        button.addEventListener('click', () => { this.settle(); this.graph.show(path); this.moved(); });
      return button;
    };
    const { path } = this.graph;
    $('patina-path').replaceChildren(at(Words(this.graph.name ?? 'material'), [], !path.length),
      ...path.flatMap((p, i) => ['›', at(`${p.name}: ${Words(p.type)}`, path.slice(0, i + 1), i === path.length - 1)]));
  }

  /** What is in the library. */
  private shelf() {
    const names = Object.keys(this.graph.kept).sort();
    $<HTMLButtonElement>('patina-library-save').disabled = !names.length;
    $('patina-library-list').replaceChildren(...names.map((name) => {
      const item = document.createElement('li'), out = document.createElement('button');
      Object.assign(out, { type: 'button', textContent: '×', title: `Takes ${name} out of your library` });
      out.setAttribute('aria-label', out.title);
      out.addEventListener('click', () => this.attempt(() => { this.graph.dropKept(name); return this.shelved(`${name} is out of your library`); }));
      item.append(`${Words(name)}${this.graph.kept[name].params ? ' (a material)' : ''}`, out);
      return item;
    }));
  }
  private shelved(say: string) {
    Keep(this.graph.kept);
    this.shelf();
    return say;
  }
  private saveLibrary() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(this.graph.kept, null, 2)], { type: 'application/json' }));
    link.download = 'library.json';
    link.click();
    URL.revokeObjectURL(link.href);
  }
  private async loadLibrary(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file)
      return;
    const text = await file.text();
    input.value = '';
    this.attempt(() => {
      try {
        this.graph.takeLibrary(JSON.parse(text));
      } catch (error) {
        throw new Error(`${file.name} isn't a library: ${(error as Error).message}`);
      }
      return this.shelved(`${file.name} is in your library`);
    });
  }

  /** The sub-flows to choose from, a growth by its presets. */
  private addable() {
    const { catalogue } = this.library, all = this.graph.addable(), types = all.filter((t) => !t.material);
    const list = (of: typeof types) => of.map(({ type }): [string, string] => [Words(type), type]);
    $('patina-add').replaceChildren(new Option('Choose…', ''),
      Group('Growing on it', types.filter((t) => t.growth).flatMap(({ type }) => Object.keys(catalogue.growths?.[type]?.presets ?? { '': 0 }).map((p): [string, string] => [p && p !== type ? `${Words(type)}: ${Words(p)}` : Words(type), `${type}/${p}`]))),
      Group('Wear and looks', list(types.filter((t) => !t.growth && (t.makes === 'layer' || t.outputs.length !== 1 || t.properties.some((p) => p.name === 'amount'))))),
      Group('Masks: where', list(types.filter((t) => !t.growth && t.makes !== 'layer' && t.outputs.length === 1 && !t.properties.some((p) => p.name === 'amount')))),
      Group('Whole materials, in patches', list(all.filter((t) => t.material))));
  }
  private add(select: HTMLSelectElement) {
    const [type, preset] = select.value.split('/');
    select.value = '';
    if (!type)
      return;
    this.attempt(() => {
      const known = this.library.catalogue.growths?.[type];
      const given: Record<string, unknown> = { ...known?.presets[preset]?.params };
      if (this.graph.subflow(type)?.material)   // (everywhere, it would hide what is there)
        given.where = Patches;
      if (known && !this.graph.about() && !this.graph.nested) {
        // In what it grows in: the part's conditions if it has none yet, else its own where they differ.
        const now = this.graph.material.conditions as Conditions | undefined;
        if (!now)
          this.graph.material = { ...this.graph.material, conditions: { ...known.sample } };
        else
          for (const [name, value] of Object.entries(known.sample))
            if ((now[name] ?? this.library.library.conditions.find((c) => c.name === name)?.default) !== value)
              given[name] = value;
      }
      this.unfolded.add(this.graph.put(type, given));
      return '';
    });
    this.fit();
  }

  /** What each sub-flow of the graph is given: numbers and colours; what is worked out is in its node. */
  private settings() {
    const settle = () => {
      this.refresh();
      clearTimeout(this.settling);
      this.settling = window.setTimeout(() => this.settle(), 120);
    };
    $('patina-settings').replaceChildren(...this.graph.settings().map(({ id, name, type, given, conditions }) => {
      const details = document.createElement('details'), summary = document.createElement('summary'), about = document.createElement('p'), form = document.createElement('form');
      details.open = this.unfolded.has(id);
      details.addEventListener('toggle', () => { this.unfolded[details.open ? 'add' : 'delete'](id); });
      summary.textContent = `${name}: ${Words(type.type)}`;
      about.className = 'text2';
      about.textContent = type.description;
      form.className = 'patina-parameters';
      form.addEventListener('submit', (e) => e.preventDefault());
      const part = this.graph.material.conditions as Conditions | undefined;
      form.append(...type.properties.flatMap((p) => {
        const value = given[p.name] ?? p.default;
        if (p.name === 'amount' && typeof value === 'string' && value === p.default)   // (as the conditions have it, until it is told)
          return [Control('amount', 0.5, (v) => { this.graph.set(id, 'amount', v); settle(); }, 0, 1, p.description, '', 'by the conditions')];
        if (typeof value === 'string' || (Array.isArray(value) && /^(at|direction)$/.test(p.name)))
          return [];
        const least = p.name === 'where' ? 0 : p.least, most = p.name === 'where' ? 1 : p.name === 'seed' ? 20 : p.most;
        return [Control(p.name, value as number | number[], (v) => { this.graph.set(id, p.name, p.name === 'seed' ? Math.round(v as number) : v); settle(); }, least, most, p.description)];
      }), ...conditions.flatMap((c) => {
        const own = given[c.name];
        if (typeof own === 'string')
          return [];
        const at = own as number | undefined ?? part?.[c.name] as number | undefined ?? c.default, [least, most] = Reach(c, at);
        return [Control(c.name, at, (v) => { this.graph.set(id, c.name, v); settle(); }, least, most, `${c.description}. Its own, in place of the part's (clear the field in its node to go back)`, '', own === undefined ? 'as the part' : undefined)];
      }));
      details.append(summary, about, form);
      return details;
    }));
  }

  /** What the part is in, when something grows on it. */
  private climate() {
    const { conditions } = this.library.library, now = this.graph.material.conditions as Conditions | undefined;
    $('patina-conditions').hidden = !this.graph.grows();
    $('patina-conditions-form').replaceChildren(...conditions.map((c) => {
      const value = now?.[c.name] as number | undefined ?? c.default, [least, most] = Reach(c, value);
      return Control(c.name, value, (v) => {
        this.graph.material = { ...this.graph.material, conditions: { ...this.graph.material.conditions as Conditions, [c.name]: v } };
        clearTimeout(this.settling);
        this.settling = window.setTimeout(() => this.settle(), 120);
      }, least, most, c.description);
    }));
  }

  /** The sub-flow that is shown: its name, what it is given and what it gives. */
  private panel() {
    const form = $('patina-subflow'), about = this.graph.about();
    form.hidden = !about;
    if (!about)
      return;
    const input = (value: string, label: string, set: (text: string) => string | void) => {
      const field = document.createElement('input');
      Object.assign(field, { value, spellcheck: false });
      field.setAttribute('aria-label', label);
      field.addEventListener('change', () => this.attempt(() => {
        const wrong = set(field.value.trim());
        if (wrong) {
          field.value = value;
          throw new Error(wrong);
        }
        return '';
      }));
      return field;
    };
    const button = (text: string, label: string, run: () => string | void) => {
      const made = document.createElement('button');
      Object.assign(made, { type: 'button', textContent: text, title: label });
      made.setAttribute('aria-label', label);
      made.addEventListener('click', () => this.attempt(() => run() ?? ''));
      return made;
    };
    const row = (...of: HTMLElement[]) => { const made = document.createElement('div'); made.className = 'patina-row'; made.append(...of); return made; };
    const title = (text: string) => { const made = document.createElement('h2'); made.textContent = text; return made; };
    const field = (text: string, of: HTMLElement) => { const made = document.createElement('label'); made.append(text, of); return made; };
    const say = document.createElement('p'), buttons = document.createElement('span');
    say.className = 'text2';
    say.textContent = (about.own ? 'This material’s own' : about.name in this.graph.kept ? 'In your library' : 'Built in: a change makes it this material’s own') + (about.uses > 1 ? `. ${about.uses} nodes use it, and a change changes them all.` : '.');
    buttons.className = 'patina-buttons';
    const kept = about.name in this.graph.kept;
    buttons.append(kept
      ? button('Take out of the library', 'Offers it in this material only', () => { this.graph.keep(false); Keep(this.graph.kept); this.shelf(); return `${about.name} is this material's only`; })
      : button('Put in your library', 'Offers it in every material, in this browser', () => { this.graph.keep(true); Keep(this.graph.kept); this.shelf(); return `${about.name} is in your library, for any material`; }));
    const free = (like: string, among: { name: string }[]) => { let i = 1; while (among.some((x) => x.name === `${like}${i}`)) ++i; return `${like}${i}`; };
    form.replaceChildren(
      field('Sub-flow', input(about.name, 'Its name', (text) => this.graph.renameSubflow(text))), say,
      field('What it is', input(about.description, 'What it is', (text) => this.graph.describeSubflow(text))),
      title('Inputs'),
      ...about.inputs.map((x, i) => row(
        input(x.name, `The name of input ${i + 1}`, (name) => this.graph.setInput(i, { ...x, name })),
        input(typeof x.default === 'string' ? x.default : JSON.stringify(x.default).replace(/,/g, ', '), `What ${x.name} is when it isn't given`, (text) => this.graph.setInput(i, { ...x, default: AsValue(text) })),
        button('×', `Takes the input ${x.name} away`, () => this.graph.setInput(i, undefined)))),
      button('Add an input', 'Another input', () => this.graph.setInput(about.inputs.length, { name: free('input', about.inputs), default: 1 })),
      title('Outputs'),
      ...about.outputs.map((x, i) => row(
        input(x.name, `The name of output ${i + 1}`, (name) => this.graph.setOutput(i, { ...x, name })),
        input(x.expression, `What ${x.name} is`, (expression) => this.graph.setOutput(i, { ...x, expression })),
        button('×', `Takes the output ${x.name} away`, () => this.graph.setOutput(i, undefined)))),
      button('Add an output', 'Another output', () => this.graph.setOutput(about.outputs.length, { name: free('output', about.outputs), expression: '1' })),
      buttons);
  }

  /** Where a solid's part is in what it was cut from. */
  private stock() {
    const stock = (this.graph.about() ? undefined : this.graph.material.stock) as { description?: string, at?: number[], axis?: number[], along?: number[], scale?: number } | undefined;
    $('patina-stock').hidden = !stock;
    if (!stock)
      return;
    $('patina-stock-about').textContent = `In ${stock.description ?? 'the stock: metres'}. Its axis is z unless turned.`;
    const at = [...stock.at ?? [0, 0, 0]], set = (change: object) => {
      this.graph.material = { ...this.graph.material, stock: { ...this.graph.material.stock as object, ...change } };
      clearTimeout(this.settling);
      this.settling = window.setTimeout(() => this.settle(), 120);
    };
    const axes: [string, number[], number[]][] = [['Along the depth (z)', [0, 0, 1], [1, 0, 0]], ['Up (y)', [0, 1, 0], [1, 0, 0]], ['Along the width (x)', [1, 0, 0], [0, 1, 0]], ['Slanting', [0.4, 0.5, 0.77], [1, 0, 0]]];
    const label = document.createElement('label'), text = document.createElement('span'), select = document.createElement('select');
    label.className = 'patina-wide';
    text.textContent = 'its axis';
    select.append(...axes.map(([name], i) => new Option(name, String(i))));
    select.value = String(Math.max(0, axes.findIndex(([, axis]) => axis.join() === (stock.axis ?? [0, 0, 1]).join())));
    select.addEventListener('change', () => { const [, axis, along] = axes[Number(select.value)]; set({ axis, along }); });
    label.append(text, select);
    $('patina-stock-form').replaceChildren(label,
      ...['x', 'y', 'z'].map((name, k) => Control(`at ${name}`, at[k], (v) => { at[k] = v as number; set({ at: [...at] }); }, -0.3, 0.3)),
      Control('scale', stock.scale ?? 1, (v) => set({ scale: v }), 0.25, 4, 'Over 1: a smaller pattern'));
  }

  private load(material: Material) {
    if (!Array.isArray(material.stages))
      throw new Error('it has no "stages"');
    const before = this.at >= 0 ? this.history[this.at] : undefined;
    try {
      this.graph.load(material);
      this.refresh();
    } catch (error) {
      if (before)
        this.graph.restore(before);
      throw error;
    }
    this.unfolded.clear();
    this.redraw();
    this.fit();
    this.settle();
  }

  // ---- changes

  private changed(graph: FlowGraph, commit: Commit) {
    if (commit === 'none') {   // a node or a wire on its way
      this.flow.update({ graph });
      return;
    }
    this.graph.edit(graph);
    this.refresh();
    if (commit === 'now' || !this.flow.element.contains(document.activeElement))
      this.redraw();
    else
      this.settings();
    clearTimeout(this.settling);
    this.settling = window.setTimeout(() => this.settle(), commit === 'now' ? 0 : 350);
  }

  /** A change made for good: to undo, and baked. */
  private settle() {
    clearTimeout(this.settling);
    const now = this.graph.snapshot();
    if (now === this.history[this.at])
      return;
    this.history.splice(this.at + 1, Infinity, now);
    if (this.history.length > 200)
      this.history.shift();
    this.at = this.history.length - 1;
    if (this.graph.keepUp())
      Keep(this.graph.kept);
    this.settled();
  }

  private step(by: number) {
    this.settle();
    if (!this.history[this.at + by])
      return;
    this.at += by;
    this.graph.restore(this.history[this.at]);
    this.redraw();
    this.settled();
  }

  private settled() {
    $<HTMLButtonElement>('patina-undo').disabled = this.at <= 0;
    $<HTMLButtonElement>('patina-redo').disabled = this.at >= this.history.length - 1;
    this.writeJson();
    void this.bake();
  }

  // ---- what is shown of the material

  /** The editor given the graph as it is now, with what is typed in where it was. */
  private refresh() {
    const active = document.activeElement;
    const node = active?.closest<HTMLElement>('[data-node-id]');
    const fields = (of: Element) => [...of.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')];
    const index = node ? fields(node).indexOf(active as HTMLInputElement) : -1;
    const range = active instanceof HTMLInputElement && active.type === 'text' ? [active.selectionStart, active.selectionEnd] as const : undefined;
    this.flow.update({ graph: this.graph.graph(), specs: this.graph.specs() });
    if (node && index >= 0 && !active!.isConnected) {   // (a node with other pins is another element)
      const field = fields(this.flow.element.querySelector(`[data-node-id="${CSS.escape(node.dataset.nodeId!)}"]`) ?? node)[index];
      field?.focus({ preventScroll: true });
      if (range && field instanceof HTMLInputElement)
        field.setSelectionRange(...range);
    }
    this.listValues();
  }

  /** The whole graph in view. The editor's own Fit takes a node to be 120 high: it is given one more, at the lowest one's foot. */
  private fit() {
    const graph = this.graph.graph();
    const foot = Math.max(...[...this.flow.element.querySelectorAll<HTMLElement>('.flow-node')].map((n) => n.offsetTop + n.offsetHeight));
    this.flow.update({ graph: { ...graph, nodes: [...graph.nodes, { ...graph.nodes[0], id: 'foot', y: foot - 120 }] } });
    [...this.flow.element.querySelectorAll('button')].find((b) => b.textContent === 'Fit')?.click();
    this.flow.update({ graph });
  }

  /** The values to choose from, beside the finished look and its textures. */
  private listValues() {
    const select = $<HTMLSelectElement>('patina-shown'), group = $<HTMLOptGroupElement>('patina-values');
    const values = this.graph.values();
    if (values.join() === [...group.children].map((o) => (o as HTMLOptionElement).value.slice(1)).join())
      return;
    const chosen = select.value;
    group.replaceChildren(...values.map((name) => new Option(name, `=${name}`)));
    select.value = chosen;
    if (select.selectedIndex < 0)
      select.selectedIndex = 0;
  }

  private writeJson() {
    if ($<HTMLDetailsElement>('patina-json').open)
      $<HTMLTextAreaElement>('patina-json-text').value = JSON.stringify(this.graph.toMaterial(), null, 2);
  }

  /** A file to choose for each image that the material reads, and one more to lay on it. */
  private imageChoices() {
    const choose = (text: string, chosen: (file: File) => Promise<void>) => {
      const label = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input');
      label.className = 'patina-wide';
      name.textContent = text;
      Object.assign(input, { type: 'file', accept: 'image/*' });
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (file)
          chosen(file).catch(() => { status.textContent = `${file.name} can't be read as an image`; });
      });
      label.append(name, input);
      return label;
    };
    $('patina-images-form').replaceChildren(
      ...Object.keys(this.graph.material.images ?? {}).map((name) => choose(name, async (file) => {
        this.images = { ...this.images, [name]: await PixelsOf(file) };
        void this.bake();
      })),
      choose('add', async (file) => this.layOn(file)));
  }

  /** An image on the front of the part, over all that is on it: as wide as fits on two thirds of it. */
  private async layOn(file: File) {
    const pixels = await PixelsOf(file);
    const material = this.graph.toMaterial(), taken = new Set([...Object.keys(material.images ?? {}), ...material.stages.map((s) => s.name)]);
    const base = file.name.replace(/\.[^.]*$/, '').replace(/\W+/g, '_').replace(/^(?=\d|$)/, 'image');
    let name = base;
    for (let k = 2; taken.has(name); ++k)
      name = `${base}_${k}`;
    const across = (axis: number) => {
      const all = this.part.mesh.positions.filter((_, i) => i % 3 === axis), least = Math.min(...all), most = Math.max(...all);
      return { middle: (least + most) / 2, size: most - least };
    };
    const x = across(0), y = across(1), short = (n: number) => Number(n.toFixed(4));
    const width = short(2 / 3 * Math.min(x.size, y.size * pixels.width / pixels.height));
    const place = `(${name}, position.x - (${short(x.middle)}), position.y - (${short(y.middle)}), ${width})`;
    const stages = [...material.stages], mask = stages.findIndex((s) => s.type === 'mask');
    stages.splice(mask < 0 ? stages.length : mask, 0,   // (a mask is drawn last)
      { type: 'layer', name: `${name}_decal`, albedo: { to: `image${place}`, mask: `imageCover${place} * smooth(0.5, 0.9, normal.z)` } });
    this.images = { ...this.images, [name]: pixels };
    this.load({ ...material, images: { ...material.images, [name]: {} }, stages });
  }

  /** A control for each of the material's parameters: a slider, or a colour. */
  private parameters() {
    const { params = {} } = this.graph.about() ? {} : this.graph.material;   // (a sub-flow has inputs)
    $('patina-parameters-title').hidden = !Object.keys(params).length;
    const set = (name: string, value: number | number[]) => {
      this.graph.material = { ...this.graph.material, params: { ...this.graph.material.params, [name]: value } };
      clearTimeout(this.settling);
      this.settling = window.setTimeout(() => this.settle(), 120);
    };
    // (three numbers that aren't a colour -- a place, a size -- stay in the JSON)
    const colour = (name: string, value: number | number[]) => typeof value === 'number' || !/(At|Size|bent|seam|cold)$/.test(name);
    const unit = (name: string) => this.graph.material.film && /^(thinnest|thickest|thickness)$/.test(name) ? 'nm' : '';
    $('patina-parameters').replaceChildren(...Object.entries(params).filter(([name, value]) => colour(name, value)).map(([name, value]) => Control(name, value, (v) => set(name, v), undefined, undefined, '', unit(name))));
    $('patina-description').textContent = this.graph.about() ? '' : this.graph.material.description ?? '';
    this.stock();
    this.imageChoices();
  }

  // ---- the bake

  /** Bakes the material as it is; while one is at work, once more after it. */
  private async bake(): Promise<void> {
    if (this.baking) {
      this.again = true;
      return;
    }
    this.baking = true;
    this.view.shown = Math.max(0, Shown.indexOf($<HTMLSelectElement>('patina-shown').value as typeof Shown[number]));
    const chosen = $<HTMLSelectElement>('patina-shown').value;
    const draft = this.drafted = this.dragging;
    const { detail: _, ...whole } = this.graph.toMaterial();   // (the runtime detail layer is a renderer's: not shown here)
    const material: Material = draft ? WithoutFinerGrowth(whole) : whole;
    if (chosen.startsWith('=')) {
      material.debug = [this.graph.valueName(chosen.slice(1))];
      this.view.shown = Shown.indexOf('Value');
    }
    const { part } = this;
    status.textContent = 'Baking…';
    try {
      const texel = Math.min(0.003, part.coarser * Number($<HTMLSelectElement>('patina-detail').value)) * (draft ? 2 : 1);
      const { ior, scatter } = this.library.catalogue.materials?.[this.name] ?? {} as NonNullable<Catalogue['materials']>[string];
      await patina.materialGraph(material);   // (the error, if there is one, before any work)
      const film = await patina.filmLook({ material });
      const start = performance.now();
      let report: string;
      if (part.tile) {
        const tiles = await BakeTiles(material, part.tile, texel, this.images);
        report = `3 tiles of ${this.report(tiles[0], performance.now() - start)}`;
        this.view.showTiles(part, tiles, { ior, scatter, film });
      } else {
        const baked = await BakePart(material, part, texel, this.images);
        report = this.report(baked, performance.now() - start);
        this.view.show(part, baked, { ior, scatter, film });
      }
      this.flow.update({ issues: [] });
      status.textContent = [this.say, report, draft && 'coarser while you drag'].filter(Boolean).join(' · ');
      if (!this.again)
        this.say = '';
    } catch (error) {
      this.flow.update({ issues: [this.graph.issue((error as Error).message)] });
      status.textContent = `Not baked: ${(error as Error).message}`;
    }
    this.baking = false;
    if (this.again) {
      this.again = false;
      return this.bake();
    }
  }

  private report({ images: { albedo }, webgl2, fallbackReason }: Pick<BakedPart, 'images' | 'webgl2' | 'fallbackReason'>, ms: number) {
    return `${albedo.width} × ${albedo.height} texels in ${Math.round(ms)} ms, ${webgl2 ? 'WebGL 2' : `on the processor${fallbackReason || this.why ? ` (${fallbackReason || this.why})` : ''}`}`;
  }
}

/** A picture's pixels, at most 2048 along a side. */
async function PixelsOf(file: File): Promise<InputImage> {
  const picture = await createImageBitmap(file, { premultiplyAlpha: 'none' });
  const shrink = Math.min(1, 2048 / Math.max(picture.width, picture.height));
  const width = Math.max(1, Math.round(picture.width * shrink)), height = Math.max(1, Math.round(picture.height * shrink));
  const canvas = new OffscreenCanvas(width, height).getContext('2d')!;
  canvas.drawImage(picture, 0, 0, width, height);
  return { width, height, rgba: canvas.getImageData(0, 0, width, height).data };
}

/** A linear colour as the browser's colour well has it, and back. */
function ToHex(rgb: number[]) {
  return '#' + rgb.map((c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))).toString(16).padStart(2, '0')).join('');
}
function FromHex(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => Number((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).toFixed(4)));
}

Start().catch((error: unknown) => { status.textContent = (error as Error).message; });
