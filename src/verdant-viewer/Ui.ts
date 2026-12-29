import { Applies } from './Applies';
import { RangeText, RangeValue, Sections } from './Controls';
import type { PlantParams } from '@helpsl/verdant';
import { DEFAULTS, paramsToFlat } from './host/params';
import { Regenerate, RegenerateIfPending, RegenerateLive } from './Plant';
import { AlbedoText, ApplyPreset, HeldColour, PresetParams } from './Preset';
import { cam, scene, state, type ViewerState } from './Scene';
import { ThumbOf, ValueAt } from './Sliders';
import { SetTime, TimeFromState, TimeMax } from './Time';

/**
 * The page's controls bound to the viewer. The controls are the page's own
 * HTML (pages/verdant/page.tsx renders Controls.ts's sections when the site
 * is built: native sliders, drop-downs, checkboxes and colour wells, each
 * row marked data-item="section.item"); this only carries their values to
 * the parameters and back, and builds nothing.
 */

/** The shown values by key, for the controls' own keys. */
const values = state as unknown as Record<string, unknown>;

const TimeKeys = new Set<string>(['timeYears', 'ontogenyAge', 'season']);
/** What sets each control from the shown values; the Time controls' among them; what greys out controls that do nothing. */
const uiBindings: (() => void)[] = [];
const timeBindings: (() => void)[] = [];
const uiApplies: (() => void)[] = [];

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Every control set from the shown values. */
export function SyncUi() {
  uiBindings.forEach((fn) => fn());
  UpdateGravBadge();
  RefreshApplies();
}

/** The Time controls alone (as growth plays). */
export function SyncTimeUi() {
  timeBindings.forEach((fn) => fn());
}

/** Greys out the controls that do nothing for the shown values, each saying why. */
export function RefreshApplies() {
  uiApplies.forEach((fn) => fn());
}

export function ShowToast(msg: string) {
  const toast = element('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 1800);
}

export function ShowError(msg: string) {
  const banner = element('error-banner');
  banner.hidden = false;
  banner.textContent = msg;
}

const stats = new Map<string, HTMLElement | null>();
/** One of the readouts under the canvas (st-<id>). */
export function SetStat(id: string, text: string) {
  let stat = stats.get(id);
  if (stat === undefined)
    stats.set(id, stat = document.getElementById('st-' + id));
  if (stat)
    stat.textContent = text;
}

/** The Play button's label. */
export function SetPlaying(playing: boolean) {
  const button = document.getElementById('play-age');
  if (button)
    button.textContent = playing ? 'Pause' : 'Play';
}

function UpdateGravBadge() {
  const g = state.gravity;
  element('grav-dot').className = 'dot' + (g < 0.05 ? ' zero-g' : (g < 6 ? ' low-g' : ''));
  element('grav-label').textContent = g < 0.05 ? 'Microgravity (0.00 m/s² — 0g)' : `Gravity (${g.toFixed(2)} m/s² — ${(g / 9.81).toFixed(2)}g)`;
}

/** Binds the controls in `form` (the page's) to the viewer. */
export function InitUi(form: HTMLElement) {
  // The presets: a click shows one.
  const presetButtons = [...form.querySelectorAll<HTMLButtonElement>('[data-preset]')];
  for (const button of presetButtons) {
    button.addEventListener('click', () => {
      ApplyPreset(button.dataset.preset!);
      SyncUi();
      Regenerate();
    });
  }
  uiBindings.push(() => presetButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.preset === scene.activePreset))));

  // Typing filters across every group (a group with no match hides; the others open);
  // cleared, the groups go back to how they were left.
  const filterIn = element<HTMLInputElement>('preset-filter');
  const groups = [...form.querySelectorAll<HTMLDetailsElement>('.preset-group')];
  let openBefore: boolean[] | null = null;
  filterIn.addEventListener('input', () => {
    const query = filterIn.value.trim().toLowerCase();
    if (query && !openBefore)
      openBefore = groups.map((group) => group.open);
    groups.forEach((group, index) => {
      let shown = 0;
      group.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((button) => {
        const match = !query || button.textContent!.toLowerCase().includes(query) || button.dataset.preset!.includes(query);
        button.hidden = !match;
        if (match)
          shown++;
      });
      group.hidden = shown === 0;
      group.open = query ? shown > 0 : openBefore ? openBefore[index] : group.open;
    });
    if (!query)
      openBefore = null;
  });

  const seedIn = element<HTMLInputElement>('i-seed');
  const seedVal = element('v-seed');
  seedIn.addEventListener('input', () => {
    state.seed = +seedIn.value;
    seedVal.textContent = String(state.seed);
    RegenerateLive();
  });
  seedIn.addEventListener('change', RegenerateIfPending);
  element('reseed').addEventListener('click', () => {
    state.seed = Math.floor(Math.random() * 99998) + 1;
    SyncUi();
    Regenerate();
  });
  uiBindings.push(() => {
    seedIn.value = String(state.seed);
    seedVal.textContent = String(state.seed);
  });

  const gravButtons = [...form.querySelectorAll<HTMLButtonElement>('[data-g]')];
  for (const button of gravButtons) {
    button.addEventListener('click', () => {
      state.gravity = +button.dataset.g!;
      SyncUi();
      Regenerate();
    });
  }
  uiBindings.push(() => gravButtons.forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(state.gravity - +b.dataset.g!) < 0.08))));

  Sections.forEach((sec, s) => sec.items.forEach((it, i) => {
    if (it.type === 'head')
      return;
    const row = form.querySelector<HTMLElement>(`[data-item="${s}.${i}"]`);
    if (!row)
      return;
    if (it.type === 'range') {
      const inp = row.querySelector('input')!;
      const val = row.querySelector('output')!;
      inp.addEventListener('input', () => {
        if (it.set) {
          it.set(ValueAt(it, +inp.value));
          SyncTimeUi();
        } else
          values[it.k] = ValueAt(it, +inp.value);
        val.textContent = RangeText(it, RangeValue(it, state));
        if (it.k === 'gravity')
          UpdateGravBadge();
        if (it.k === 'ontogenyAge' || it.k === 'season') {
          TimeFromState();
          SyncTimeUi();
        }
        if (it.k === 'yearsToMaturity') {
          TimeFromState();
          SyncUi();
        }
        if (typeof it.regen === 'function' ? it.regen() : it.regen !== false)
          RegenerateLive();
      });
      // (a live-only drag rebuilds on release)
      inp.addEventListener('change', () => {
        if (TimeKeys.has(it.k))
          SyncUi();
        RegenerateIfPending();
      });
      if (it.playBtn) {
        element('play-age').addEventListener('click', () => {
          scene.ontogenyPlaying = !scene.ontogenyPlaying;
          if (scene.ontogenyPlaying && scene.timeYears >= TimeMax() - 0.01)
            SetTime(0);
          SetPlaying(scene.ontogenyPlaying);
          if (!scene.ontogenyPlaying)
            SyncUi();
        });
      }
      const bind = () => {
        if (it.maxFn)
          inp.max = String(it.maxFn());
        const v = RangeValue(it, state);
        inp.value = v == null ? '' : String(ThumbOf(it, v));
        val.textContent = RangeText(it, v);
      };
      uiBindings.push(bind);
      if (TimeKeys.has(it.k))
        timeBindings.push(bind);
    } else if (it.type === 'select') {
      const sel = row.querySelector('select')!;
      sel.addEventListener('change', () => {
        if (it.set)
          it.set(sel.value);
        else
          values[it.k] = it.num ? +sel.value : sel.value;
        if (it.regen !== false)
          Regenerate();
      });
      uiBindings.push(() => { sel.value = it.get ? it.get() : String(values[it.k]); });
    } else if (it.type === 'colors') {
      const wells = [...row.querySelectorAll<HTMLInputElement>('input[type="color"]')];
      const shown = (name: string) => row.querySelector<HTMLOutputElement>(`output[data-for="${name}"]`)!;
      for (const well of wells) {
        well.addEventListener('input', () => {
          values[well.name] = HeldColour(well.name, well.value);
          shown(well.name).textContent = AlbedoText(well.name, values[well.name] as string);
          RegenerateLive();
        });
        // the pick as held: within the range measured for that tissue
        well.addEventListener('change', () => { well.value = values[well.name] as string; RegenerateIfPending(); });
      }
      // (null: the core's own)
      uiBindings.push(() => {
        for (const well of wells) {
          well.value = (values[well.name] as string | null) || '#808080';
          shown(well.name).textContent = AlbedoText(well.name, values[well.name] as string | null);
        }
      });
    } else if (it.type === 'check') {
      const box = row.querySelector('input')!;
      box.addEventListener('change', () => {
        values[it.k] = box.checked;
        Regenerate();
      });
      uiBindings.push(() => { box.checked = !!values[it.k]; });
    } else if (it.type === 'json') {
      // it.k 'perOrder': orders[1…] of the structs (state.perOrder); null: the whole preset
      // as parameter structs (the values that differ from the defaults)
      const area = row.querySelector('textarea')!;
      const msg = row.querySelector<HTMLElement>('.json-msg')!;
      row.querySelector('button')!.addEventListener('click', () => {
        try {
          const v: unknown = JSON.parse(area.value || (it.k ? 'null' : '{}'));
          if (it.k) {
            if (v != null && !Array.isArray(v))
              throw new Error('expected an array');
            // order 0's values stay with the controls; these are orders 1, 2, …
            const po = v == null ? [] : (paramsToFlat({ orders: [null, ...v] } as unknown as PlantParams).perOrder || []);
            state.perOrder = [(state.perOrder || [])[0] || null, ...po.slice(1)] as ViewerState['perOrder'];
            if (!state.perOrder![0] && state.perOrder!.length === 1)
              state.perOrder = [];
          } else {
            if (typeof v !== 'object' || Array.isArray(v) || v == null)
              throw new Error('expected an object');
            const flat = paramsToFlat(v as PlantParams) as Partial<ViewerState>;   // throws on an unknown field or value
            const keep = { camDist: state.camDist, camTargetY: state.camTargetY, debugMode: state.debugMode, showCollider: state.showCollider, showLightDirection: state.showLightDirection };
            Object.assign(state, DEFAULTS, keep, flat);
            if (flat.camDist != null)
              cam.dist = flat.camDist;
            if (flat.camTargetY != null)
              cam.targetY = flat.camTargetY;
          }
          msg.textContent = 'applied';
          msg.dataset.state = 'ok';
          TimeFromState();
          SyncUi();
          Regenerate();
        } catch (err) {
          msg.textContent = (err as Error).message;
          msg.dataset.state = 'error';
        }
      });
      uiBindings.push(() => {
        if (document.activeElement === area)
          return;
        area.value = it.k ? JSON.stringify((PresetParams().orders || []).slice(1), null, 0) : JSON.stringify(PresetParams(), null, 1);
      });
    }
    const applies = 'k' in it && it.k ? Applies[it.k] : undefined;
    if (applies) {
      uiApplies.push(() => {
        const why = applies[0](state) ? '' : applies[1];
        row.classList.toggle('na', !!why);
        row.title = why;
        row.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((x) => { x.disabled = !!why; });
      });
    }
  }));
}
