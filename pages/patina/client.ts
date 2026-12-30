import type { BakedPart, Catalogue, Conditions, GrowthSettings, Material, Presets } from '@helpsl/patina';
import { createTracer, type Commit, type FlowGraph } from 'flowgraph';
import { FlowEditor } from 'flowgraph/editor';
import AttachFullscreenButton from '../../src/core/FullscreenButton';
import workerUrl from '../../src/patina/Baker.worker.ts?worker';
import type { BakerAnswer, BakerRequests } from '../../src/patina/Baker.worker';
import { MaterialGraph, PinColors } from '../../src/patina/Graph';
import { Parts, type Part } from '../../src/patina/Parts';
import { PartView, Shown, type Finish } from '../../src/patina/PartView';
import wasmUrl from '../../src/patina/package/patina.wasm?url';

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const status = $('patina-status');

// ---- the worker that bakes

const worker = new Worker(workerUrl);
const waiting = new Map<number, { resolve: (result: never) => void, reject: (error: Error) => void }>();
let requests = 0;
function Ask<K extends keyof BakerRequests>(method: K, ...args: Parameters<BakerRequests[K]>): Promise<ReturnType<BakerRequests[K]>> {
  return new Promise((resolve, reject) => {
    waiting.set(++requests, { resolve, reject });
    worker.postMessage({ id: requests, method, args });
  });
}
worker.addEventListener('message', ({ data }: MessageEvent<BakerAnswer>) => {
  const asked = waiting.get(data.id);
  waiting.delete(data.id);
  if ('error' in data)
    asked?.reject(new Error(data.error));
  else
    asked?.resolve(data.result as never);
});
worker.addEventListener('error', (e) => { status.textContent = `The baker stopped: ${e.message || 'its script did not load'}`; });

// ---- the page

async function Start() {
  const view = new PartView($<HTMLCanvasElement>('patina-canvas'));
  AttachFullscreenButton($<HTMLButtonElement>('canvas-fullscreen'), $('patina-root'), $('patina-canvas'));
  const library = await Ask('open', new URL(wasmUrl, location.href).href);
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
type Library = ReturnType<BakerRequests['open']>;
/** A slider, or a colour, with its name and what it is at. */
function Control(name: string, value: number | number[], set: (value: number | number[]) => void, least?: number, most?: number, about = '', unit = '') {
  const label = document.createElement('label'), text = document.createElement('span'), input = document.createElement('input'), output = document.createElement('output');
  text.textContent = Words(name);
  label.title = about;
  if (typeof value === 'number') {
    const to = most ?? (value >= 0.02 || value === 0 ? Math.max(1, 2 * value) : 4 * value), from = least ?? 0;
    Object.assign(input, { type: 'range', min: String(from), max: String(to), step: String((to - from) / 200), value: String(value) });
    const say = () => { output.textContent = String(Number(input.valueAsNumber.toPrecision(3))) + (unit && ` ${unit}`); };
    input.addEventListener('input', () => { say(); set(Number(input.valueAsNumber.toPrecision(6))); });
    say();
  } else {
    Object.assign(input, { type: 'color', value: ToHex(value) });
    input.addEventListener('input', () => set(FromHex(input.value)));
  }
  label.append(text, output, input);
  return label;
}

class Editor {
  private view: PartView;
  private why: string;
  private graph: MaterialGraph;
  private flow: FlowEditor;
  private part: Part;
  private library: Library;
  /** The built-in it began as: its light and its presets. */
  private name = '';
  /** What grows on it, if anything. */
  private growth: { settings: GrowthSettings, conditions: Conditions } | null = null;
  /** Snapshots of the graph, and which of them is shown. */
  private history: string[] = [];
  private at = -1;
  private settling = 0;
  private baking = false;
  private again = false;

  constructor(view: PartView, library: Library) {
    const { types, surface, why } = library;
    this.library = library;
    this.view = view;
    this.why = why;
    this.graph = new MaterialGraph(types, surface);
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
    this.growths();
    $('patina-detail').addEventListener('change', () => void this.bake());
    $('patina-shown').addEventListener('change', () => void this.bake());
    $('patina-material').addEventListener('change', (e) => void this.open((e.target as HTMLSelectElement).value));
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
    const material = await Ask('material', name);
    // A solid is best seen on something cut from one, and a film on something curved.
    const part = $<HTMLSelectElement>('patina-part'), kind = (part.selectedOptions[0].parentElement as HTMLOptGroupElement).label;
    const wanted = material.stock ? 'Cut from a solid' : material.film ? 'Sheets' : 'Parts';
    if (kind !== wanted) {
      part.value = material.stock ? 'Block, corner cut off' : material.film ? 'Curved strip' : 'Control box';
      part.dispatchEvent(new Event('change'));
    }
    this.load(material);
  }

  private presets(): Presets { return this.library.catalogue.materials?.[this.name]?.presets ?? {}; }

  /** The built-in again, with a preset's parameters. */
  private async preset(name: string) {
    const material = await Ask('material', this.name);
    const stock: Record<string, unknown> = { ...material.stock as object };
    for (const [key, value] of Object.entries(this.presets()[name]?.params ?? {}))
      if (key.startsWith('stock'))
        stock[key.slice(5).toLowerCase()] = value;
      else
        material.params = { ...material.params, [key]: value };
    this.load(material.stock ? { ...material, stock } : material);
  }

  // ---- what grows on it

  private growths() {
    const { catalogue, growths: { conditions, growths } } = this.library;
    const picker = $<HTMLSelectElement>('patina-growth'), amount = $<HTMLInputElement>('patina-amount');
    picker.append(...growths.map(({ name }) => Group(name, Object.keys(catalogue.growths?.[name]?.presets ?? { [name]: 0 }).map((p) => [Words(p), `${name}/${p}`]))));
    const say = () => { amount.previousElementSibling!.textContent = `${Math.round(100 * amount.valueAsNumber)}%`; };
    amount.addEventListener('input', () => {
      say();
      this.view.amount = amount.valueAsNumber;
      this.view.draw();
    });
    /** The amount to what the conditions make of it. */
    const reached = (look: { amount: number } | null) => {
      amount.value = String(look?.amount ?? 0);
      this.view.amount = amount.valueAsNumber;
      say();
    };
    let settling = 0;
    const changed = () => {
      clearTimeout(settling);
      settling = window.setTimeout(() => {
        if (!this.growth)
          return;
        void Ask('growthLook', this.growth.settings, this.growth.conditions).then(reached);
        void this.bake();
      }, 150);
    };
    picker.addEventListener('change', () => {
      const [name, preset] = picker.value.split('/'), known = catalogue.growths?.[name], definition = growths.find((g) => g.name === name);
      $('patina-amount-label').hidden = $('patina-conditions').hidden = !definition;
      if (!definition) {
        this.growth = null;
        void this.bake();
        return;
      }
      const settings: GrowthSettings = { growth: name, ...known?.presets[preset]?.params }, now: Conditions = { ...known?.sample };
      this.growth = { settings, conditions: now };
      $('patina-growth-about').textContent = definition.description ?? '';
      $('patina-conditions-form').replaceChildren(
        ...conditions.map((c) => {
          // (days run from hours to decades: no slider holds both, so each goes to four times what the sample has)
          const value = (now[c.name] as number | undefined) ?? c.default, most = c.name === 'days' ? 4 * Math.max(1, value) : c.name === 'airflow' ? 8 : c.name.endsWith('Temperature') ? 60 : c.most;
          return Control(c.name, value, (v) => { now[c.name] = v; changed(); }, c.name.endsWith('Temperature') ? -40 : c.least, most, c.description);
        }),
        ...Object.entries(definition.params ?? {}).map(([key, standard]) => Control(key, (settings[key] as number | undefined) ?? standard, (v) => { settings[key] = v; changed(); })));
      changed();
    });
  }

  /** Where a solid's part is in what it was cut from. */
  private stock() {
    const stock = this.graph.material.stock as { description?: string, at?: number[], axis?: number[], along?: number[], scale?: number } | undefined;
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
    this.fit();
    this.parameters();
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
    this.settled();
  }

  private step(by: number) {
    this.settle();
    if (!this.history[this.at + by])
      return;
    this.at += by;
    this.graph.restore(this.history[this.at]);
    this.refresh();
    this.parameters();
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

  /** A control for each of the material's parameters: a slider, or a colour. */
  private parameters() {
    const { params = {} } = this.graph.material;
    const set = (name: string, value: number | number[]) => {
      this.graph.material = { ...this.graph.material, params: { ...this.graph.material.params, [name]: value } };
      clearTimeout(this.settling);
      this.settling = window.setTimeout(() => this.settle(), 120);
    };
    // (three numbers that aren't a colour -- a place, a size -- stay in the JSON)
    const colour = (name: string, value: number | number[]) => typeof value === 'number' || !/(At|Size|bent|seam|cold)$/.test(name);
    const unit = (name: string) => this.graph.material.film && /^(thinnest|thickest|thickness)$/.test(name) ? 'nm' : '';
    $('patina-parameters').replaceChildren(...Object.entries(params).filter(([name, value]) => colour(name, value)).map(([name, value]) => Control(name, value, (v) => set(name, v), undefined, undefined, '', unit(name))));
    $('patina-description').textContent = this.graph.material.description ?? '';
    this.stock();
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
    const { detail: _, ...material } = this.graph.toMaterial();   // (the runtime detail layer is a renderer's: not shown here)
    if (chosen.startsWith('=')) {
      material.debug = [chosen.slice(1)];
      this.view.shown = Shown.indexOf('Value');
    }
    const { part } = this;
    status.textContent = 'Baking…';
    try {
      const texel = Number($<HTMLSelectElement>('patina-detail').value), { growth } = this;
      const baked = await Ask('bake', material, part, texel);
      const over = growth && await Ask('growth', material, part, texel, growth.settings, growth.conditions);
      const { ior, scatter } = this.library.catalogue.materials?.[this.name] ?? {} as NonNullable<Catalogue['materials']>[string];
      const finish: Finish = { ior, scatter, film: baked.film, growth: over && { baked: over, soft: over.look.soft } };
      this.view.show(part, baked, finish);
      this.flow.update({ issues: [] });
      status.textContent = this.report({ ...baked, ms: baked.ms + (over?.ms ?? 0) });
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

  private report({ images: { albedo }, webgl2, ms }: BakedPart & { ms: number }) {
    return `${albedo.width} × ${albedo.height} texels in ${Math.round(ms)} ms, ${webgl2 ? 'WebGL 2' : `on the processor${this.why ? ` (${this.why})` : ''}`}`;
  }
}

/** A linear colour as the browser's colour well has it, and back. */
function ToHex(rgb: number[]) {
  return '#' + rgb.map((c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055))).toString(16).padStart(2, '0')).join('');
}
function FromHex(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => Number((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).toFixed(4)));
}

Start().catch((error: unknown) => { status.textContent = (error as Error).message; });
