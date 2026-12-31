import { createTracer, type Commit, type FlowGraph, type Issue } from 'flowgraph';
import { FlowEditor } from 'flowgraph/editor';
import AttachFullscreenButton from '../../src/core/FullscreenButton';
import workerUrl from '../../src/csggraph/Evaluator.worker.ts?worker';
import type { EvaluatorAnswer, EvaluatorRequests } from '../../src/csggraph/Evaluator.worker';
import { Examples } from '../../src/csggraph/Examples';
import { Finish } from '../../src/csggraph/Formulas';
import { CsgFlow, PartId, PinColors, Placing, Words, type CsgFile, type Json } from '../../src/csggraph/Graph';
import { ColourOf, View } from '../../src/csggraph/View';
import wasmUrl from '../../src/csggraph/package/csggraph.wasm.gz?url';
import licencesUrl from '../../src/csggraph/package/licences.txt?url';

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const status = $('csg-status');

// ---- the worker that makes the parts

let worker: Worker;
let opened: Promise<EvaluatorAnswerOf<'open'>>;
type EvaluatorAnswerOf<K extends keyof EvaluatorRequests> = ReturnType<EvaluatorRequests[K]>;
const waiting = new Map<number, { resolve: (result: never) => void, reject: (error: Error) => void }>();
let requests = 0;
function Ask<K extends keyof EvaluatorRequests>(method: K, ...args: Parameters<EvaluatorRequests[K]>): Promise<EvaluatorAnswerOf<K>> {
  return new Promise((resolve, reject) => {
    waiting.set(++requests, { resolve, reject });
    worker.postMessage({ id: requests, method, args });
  });
}
function Drop(why: string) {
  for (const { reject } of waiting.values())
    reject(new Error(why));
  waiting.clear();
}
/** A new worker, in place of one that is at work or has failed. */
function Restart(why: string) {
  worker?.terminate();
  Drop(why);
  worker = new Worker(workerUrl);
  worker.addEventListener('message', ({ data }: MessageEvent<EvaluatorAnswer>) => {
    const asked = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data)
      asked?.reject(new Error(data.error));
    else
      asked?.resolve(data.result as never);
  });
  worker.addEventListener('error', (e) => Drop(e.message || 'its script did not load'));
  opened = Ask('open', new URL(wasmUrl, location.href).href);
  opened.catch(() => {});   // (whoever waits for it says so)
}

// ---- the page

async function Start() {
  $<HTMLAnchorElement>('csg-licences').href = licencesUrl;
  const view = new View($<HTMLCanvasElement>('csg-canvas'));
  AttachFullscreenButton($<HTMLButtonElement>('canvas-fullscreen'), $('csg-root'), $('csg-canvas'));
  Restart('');
  new Editor(view, new CsgFlow(await opened)).open($<HTMLSelectElement>('csg-example').value);
}

function Make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (string | Node)[]): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...children);
  return made;
}

class Editor {
  private view: View;
  private graph: CsgFlow;
  private flow: FlowEditor;
  /** Snapshots of the graph, and which of them is shown. */
  private history: string[] = [];
  private at = -1;
  private settling = 0;
  private working = false;
  private again = false;
  private stopped = false;
  /** Whether the next part is another one, to be seen whole. */
  private another = false;
  /** The node that is selected. */
  private chosen: string | undefined;

  constructor(view: View, graph: CsgFlow) {
    this.view = view;
    this.graph = graph;
    this.flow = new FlowEditor($('csg-flow'), {
      graph: { nodes: [], edges: [] }, specs: [], issues: [], tracer: createTracer(), pinColors: PinColors,
      onChange: (changed, commit) => this.changed(changed, commit),
    });
    // (the editor doesn't say what is selected: it is looked up after what may have changed it)
    for (const event of ['pointerup', 'keyup'])
      window.addEventListener(event, () => this.select());
    $('csg-example').addEventListener('change', (e) => this.open((e.target as HTMLSelectElement).value));
    $('csg-detail').addEventListener('change', () => void this.make());
    $('csg-only').addEventListener('change', () => { this.another = true; void this.make(); });
    $('csg-tags').addEventListener('change', (e) => {
      view.byTag = (e.target as HTMLInputElement).checked;
      $('csg-tag-list').hidden = !view.byTag;
      view.colour();
    });
    $('csg-frame').addEventListener('click', () => view.frame());
    $('csg-stop').addEventListener('click', () => {
      this.again = false;
      this.stopped = true;
      Restart('Stopped');
    });
    $('csg-undo').addEventListener('click', () => this.step(-1));
    $('csg-redo').addEventListener('click', () => this.step(1));
    $('csg-arrange').addEventListener('click', () => {
      this.graph.arrange();
      this.refresh();
      this.fit();
      this.settle();
    });
    $('csg-root').addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
        return;
      const key = e.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        e.preventDefault();
        this.step(key === 'y' || e.shiftKey ? 1 : -1);
      }
    });
    $('csg-parameters').addEventListener('submit', (e) => e.preventDefault());
    $('csg-add').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = $<HTMLInputElement>('csg-add-name'), name = field.value.trim(), { parameters = {} } = this.graph.head;
      if (!/^[A-Za-z_]\w*$/.test(name) || name in parameters) {
        status.textContent = name in parameters ? `There is a "${name}" already` : 'A parameter’s name has letters, digits and _ only';
        return;
      }
      field.value = '';
      this.graph.head = { ...this.graph.head, parameters: { ...parameters, [name]: 10 } };
      this.parameters();
      this.settle();
    });
    $('csg-json').addEventListener('toggle', () => this.writeJson());
    $('csg-json-apply').addEventListener('click', () => {
      try {
        this.load(JSON.parse($<HTMLTextAreaElement>('csg-json-text').value) as CsgFile);
      } catch (error) {
        status.textContent = `That isn't a graph: ${(error as Error).message}`;
      }
    });
  }

  open(name: string) {
    this.history = [];
    this.at = -1;
    this.load(structuredClone(Examples[name]));
  }
  private load(file: CsgFile) {
    this.graph.load(file);
    this.another = true;
    this.redraw();
    this.fit();
    this.settle();
  }

  // ---- changes

  private changed(graph: FlowGraph, commit: Commit) {
    const refused = this.graph.accept(graph, commit);
    this.refresh();
    if (commit === 'none')   // a node or a wire on its way
      return;
    if (refused)
      status.textContent = refused;
    this.later(commit === 'now' ? 0 : 350);
  }
  private later(ms: number) {
    clearTimeout(this.settling);
    this.settling = window.setTimeout(() => this.settle(), ms);
  }

  /** A change made for good: to undo, and made into a part. */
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
    this.redraw();
    this.settled();
  }
  private settled() {
    $<HTMLButtonElement>('csg-undo').disabled = this.at <= 0;
    $<HTMLButtonElement>('csg-redo').disabled = this.at >= this.history.length - 1;
    this.writeJson();
    void this.make();
  }

  // ---- what is shown of the graph

  private redraw() {
    this.refresh();
    this.parameters();
    this.select(true);
  }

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
  }

  /** The whole graph in view. The editor's own Fit takes a node to be 120 high: it is given one more, at the lowest
   * one's foot, and one above the rest, for its toolbar. */
  private fit() {
    const graph = this.graph.graph();
    const foot = Math.max(...[...this.flow.element.querySelectorAll<HTMLElement>('.flow-node')].map((n) => n.offsetTop + n.offsetHeight));
    this.flow.update({ graph: { ...graph, nodes: [...graph.nodes, { ...graph.nodes[0], id: 'foot', y: foot - 120 }, { ...graph.nodes[0], id: 'head', y: Math.min(...graph.nodes.map((n) => n.y)) - 60 }] } });
    [...this.flow.element.querySelectorAll('button')].find((b) => b.textContent === 'Fit')?.click();
    this.flow.update({ graph });
  }

  private writeJson() {
    if (!$<HTMLDetailsElement>('csg-json').open)
      return;
    $<HTMLTextAreaElement>('csg-json-text').value = JSON.stringify(this.graph.toFile() ?? {}, null, 2);
  }

  /** The node that is selected now, with its panel (`anew`: also if it is the same one). */
  private select(anew = false) {
    const id = this.flow.element.querySelector<HTMLElement>('.flow-node.selected')?.dataset.nodeId;
    const now = id && this.graph.node(id) ? id : undefined, other = now !== this.chosen;
    if (!other && !anew)
      return;
    this.chosen = now;
    this.panel();
    if (other && $<HTMLInputElement>('csg-only').checked) {
      this.another = true;
      void this.make();
    }
  }

  /** Where the selected node's shape goes, its name in the library, and what its node has no field for. */
  private panel() {
    const panel = $('csg-node'), id = this.chosen, node = id && this.graph.node(id);
    panel.hidden = !node;
    if (!node)
      return;
    const input = (value: string, placeholder: string, set: (text: string) => void) => {
      const field = Make('input', { value, placeholder, spellcheck: false });
      field.addEventListener('input', () => {
        set(field.value);
        this.refresh();
        this.later(350);
      });
      return field;
    };
    const place = (label: string, name: string, placeholder: string) =>
      Make('label', {}, Make('span', { textContent: label }), input(String(node.fields[name] ?? ''), placeholder, (text) => this.graph.setField(id, name, text)));
    const larger = this.graph.larger(id).map((p) => {
      const value = node.more[p.name], field = Make('textarea', { rows: value === undefined ? 1 : Math.min(8, Array.isArray(value) ? value.length + 2 : 3), spellcheck: false, value: Written(value) });
      const wrong = Make('span', { className: 'csg-wrong' });
      field.placeholder = { rows: '[[x, y], …]', curves: '[{"from": 0, "to": 3}]', tagMap: `{"${(this.graph.operations.get(node.kind)![p.name === 'edgeTags' ? 'edgeTags' : 'faceTags'][0]) ?? 'old'}": "new"}`, tagRules: `[{"${p.choices?.[0]}": "", "${p.choices?.[1]}": ""}]` }[p.kind as string] ?? '';
      field.addEventListener('input', () => {
        try {
          this.graph.setMore(id, p.name, field.value.trim() ? JSON.parse(field.value) as Json : undefined);
          wrong.textContent = '';
          this.refresh();
          this.later(350);
        } catch {
          wrong.textContent = ' not JSON yet';
        }
      });
      return Make('label', { title: p.description ?? '' }, Make('span', {}, Words(p.name), wrong), field);
    });
    const { name, description } = this.graph.operations.get(node.kind)!;
    panel.replaceChildren(
      Make('h2', { textContent: Words(name.replace(/^Make/, '')) }),
      ...description ? [Make('p', { className: 'text2', textContent: description })] : [],
      place('at (x, y, z)', Placing.at, '0, 0, 0'),
      place('turned by (degrees)', Placing.turn, '0'),
      place('about the axis', Placing.axis, '0, 0, 1'),
      ...larger);
  }

  /** A control for each of the graph's parameters: a slider for a number. */
  private parameters() {
    const { parameters = {} } = this.graph.head;
    const set = (name: string, value: Json | undefined) => {
      const { [name]: _, ...others } = this.graph.head.parameters ?? {};
      this.graph.head = { ...this.graph.head, parameters: value === undefined ? others : { ...this.graph.head.parameters, [name]: value } };
      this.later(120);
    };
    $('csg-parameters').replaceChildren(...Object.entries(parameters).map(([name, value]) => {
      const field = Make('input', { spellcheck: false, value: Written(value) }), text = Make('span', { textContent: name });
      field.setAttribute('aria-label', name);
      const gone = Make('button', { type: 'button', textContent: '×', title: `Takes ${name} away` });
      gone.addEventListener('click', () => { set(name, undefined); this.parameters(); });
      const row = Make('div', {}, text);
      if (typeof value === 'number') {
        const whole = Number.isInteger(value) && value < 30, most = Math.max(value * 2, 1);
        const slider = Make('input', { type: 'range', min: '0', max: String(most), step: whole ? '1' : String(most / 200), value: String(value) });
        slider.setAttribute('aria-label', name);
        slider.addEventListener('input', () => {
          const now = Number(slider.valueAsNumber.toPrecision(4));
          field.value = String(now);
          set(name, now);
        });
        field.addEventListener('input', () => { slider.value = field.value; });
        row.append(slider);
      }
      field.addEventListener('input', () => {
        const typed = field.value.trim();
        if (!typed)
          return;
        try {
          set(name, JSON.parse(typed) as Json);
        } catch {
          set(name, typed);
        }
      });
      row.append(field, gone);
      return row;
    }));
  }

  // ---- the part

  /** Makes the part as the graph is now; while one is being made, once more after it. */
  private async make(): Promise<void> {
    if (this.working) {
      this.again = true;
      return;
    }
    this.working = true;
    this.stopped = false;
    const stop = window.setTimeout(() => { $('csg-stop').hidden = false; }, 1000);
    try {
      await this.evaluate();
    } catch (error) {
      if (this.stopped) {
        status.textContent = 'Stopped: change something to try again';
      } else {
        status.textContent = `Not made: ${(error as Error).message}`;
        Restart('');   // (after a failure of its own the module isn't to be used again)
      }
    }
    clearTimeout(stop);
    $('csg-stop').hidden = true;
    this.working = false;
    if (this.again) {
      this.again = false;
      return this.make();
    }
  }

  private async evaluate() {
    const only = $<HTMLInputElement>('csg-only').checked ? this.chosen : undefined, file = this.graph.toFile(only), loose = this.graph.loose();
    if (!file) {
      this.flow.update({ issues: [{ level: 'warning', message: 'Wire a shape to the part', node: PartId }, ...loose] });
      this.view.show(null);
      status.textContent = 'Nothing is wired to the part';
      return;
    }
    status.textContent = 'Working…';
    await opened;
    const [linear, angular] = $<HTMLSelectElement>('csg-detail').value.split(' ').map(Number);
    const { graph, messages: wrong } = Finish(file);
    const { mesh, messages, ms } = graph ? await Ask('evaluate', graph, { name: 'graph', linear, angular }) : { mesh: null, messages: wrong, ms: 0 };
    const issues: Issue[] = this.graph.issues(messages);
    this.flow.update({ issues: [...issues, ...loose] });
    if (!mesh) {   // (the last one stays in view)
      status.textContent = `Not made: ${issues[0]?.message ?? 'no reason given'}`;
      return;
    }
    this.view.show(mesh, this.another);
    this.another = false;
    this.tags(mesh.faceTags);
    const size = [0, 1, 2].map((k) => Number((mesh.max[k] - mesh.min[k]).toPrecision(4))).join(' × ');
    status.textContent = [`${size} mm`, `${mesh.faceTags.length} faces`, `${(mesh.indices.length / 3).toLocaleString('en')} triangles`, `${Math.round(ms)} ms`, ...issues.length ? [`${issues.length} warning${issues.length > 1 ? 's' : ''}`] : []].join(' · ');
  }

  private tags(faces: string[][]) {
    const names = new Map(faces.filter((tags) => tags.length).map((tags) => [tags.join(' '), tags]));
    $('csg-tag-list').replaceChildren(...[...names].map(([text, tags]) => {
      const swatch = Make('i');
      swatch.style.background = `rgb(${ColourOf(tags).map((c) => Math.round(255 * c ** (1 / 2.2))).join(' ')})`;
      return Make('li', {}, swatch, text);
    }));
  }
}

/** JSON with a point or a rule to a line. */
function Written(value: Json | undefined): string {
  if (value === undefined)
    return '';
  const one = (v: Json) => JSON.stringify(v).replace(/,(?=\S)/g, ', ');
  return typeof value === 'string' ? value : Array.isArray(value) && value.some((v) => typeof v === 'object') ? `[\n${value.map((v) => `  ${one(v)}`).join(',\n')}\n]` : one(value);
}

Start().catch((error: unknown) => { status.textContent = `CsgGraph did not load: ${(error as Error).message}`; });
