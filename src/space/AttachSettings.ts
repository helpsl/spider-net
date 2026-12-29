import { ChangeSetting, Settings, type GameSettings } from "./Settings";

type SwitchKey = { [K in keyof GameSettings]: GameSettings[K] extends boolean ? K : never }[keyof GameSettings];

/** The settings shown as switches: their labels and what they do. */
const Switches: { key: SwitchKey, label: string, detail: string }[] = [
  {
    key: 'SmoothFoliage', label: 'Smooth leaf edges',
    detail: 'Softens the edges of leaves and grass in the distance. Slower, especially on phones.',
  },
  {
    key: 'FoliagePrepass', label: 'Tree pictures: depth first',
    detail: 'Draws the trees\' leaf pictures twice, their outlines first, so each pixel is coloured once. Off draws them once, colouring every overlapping layer. Which is quicker depends on the device.',
  },
  {
    key: 'TreePictures', label: 'Tree pictures',
    detail: 'Off draws no pictures at all: trees within 250 m in 3D with their real leaves, fewer and larger the further off, and none beyond. For comparing speed on a device. Takes effect when the game is next loaded.',
  },
  {
    key: 'TreeBudget', label: 'Detail limits',
    detail: 'Keeps the near trees within a triangle budget (by Tree detail), leaves out the smallest leaves and twigs as they get further away (the rest drawn larger to fill in), draws the finest twigs of the nearest trees only from inside them, and gives limbs at most six sides. Off lifts all of these: every leaf and twig as far as it shows, many times the work, for a fast GPU.',
  },
  {
    key: 'CompressLeafPictures', label: 'Compress leaf pictures',
    detail: 'Keeps the near trees\' leaf pictures compressed on the GPU, about a quarter of the memory, each compressed in the background once made. Off keeps them as made. Takes effect when the game is next loaded.',
  },
  {
    key: 'LeafLitter', label: 'Leaf litter',
    detail: 'The fallen leaves and fruit lying under the trees drawn whole and among the small plants, as Verdant grows them. Many triangles under a big tree. Takes effect when the game is next loaded.',
  },
  {
    key: 'TreeWind', label: 'Wind in the trees',
    detail: 'The nearest trees\' branches and leaves sway. Off: they stand still, and nothing is worked out for the wind. For comparing speed on a device.',
  },
];

/** The settings shown as a choice of a few: their labels, what they do, and the choices (value, name). */
const Choices: { key: 'TreeDetail' | 'TreeDistance3D' | 'LeafPictureSize' | 'WholeTreesWithin' | 'LeavesWithin' | 'GrassDistance', label: string, detail: string, options: [GameSettings['TreeDetail'] | number, string][] }[] = [
  {
    key: 'TreeDetail', label: 'Tree detail',
    detail: 'How many branches and leaves each tree has. Lower is lighter on the GPU and quicker to load. Takes effect when the game is next loaded.',
    options: [['Low', 'Low'], ['Normal', 'Normal'], ['High', 'High'], ['Ultra', 'Ultra']],
  },
  {
    key: 'TreeDistance3D', label: '3D trees within',
    detail: 'Trees nearer than this are drawn in 3D, the nearest every leaf and twig; further ones as pictures. Nearer is lighter on the GPU; Off draws every tree as a picture.',
    options: [[0, 'Off'], [25, '25 m'], [40, '40 m'], [70, '70 m'], [100, '100 m'], [150, '150 m'], [250, '250 m']],
  },
  {
    key: 'WholeTreesWithin', label: 'Whole trees within',
    detail: 'Trees this near (to their branches\' reach) are drawn whole, every leaf and twig; further ones keep their trunk and limbs in 3D with their foliage as pictures. Each whole tree is up to a few million triangles: further is much heavier on the GPU.',
    options: [[1.5, '1.5 m'], [5, '5 m'], [15, '15 m']],
  },
  {
    key: 'LeavesWithin', label: '3D leaves within',
    detail: 'Of the other trees, the clusters of leaves this near are drawn leaf by leaf instead of as pictures, which look blurred close up. Further is heavier on the GPU.',
    options: [[0, 'Off'], [5, '5 m'], [10, '10 m'], [20, '20 m']],
  },
  {
    key: 'GrassDistance', label: '3D grass within',
    detail: 'Grass nearer than this is drawn as 3D tussocks, further as pictures. Further is heavier on the GPU (the tussocks grow with the square of the distance). Takes effect when the game is next loaded.',
    options: [[12, '12 m'], [20, '20 m'], [30, '30 m']],
  },
  {
    key: 'LeafPictureSize', label: 'Leaf picture size',
    detail: 'How sharp the near trees\' leaf pictures are. Larger looks better close up but takes much more GPU memory and longer to make: about the total shown for all twelve kinds of tree as they are made, a quarter of that once compressed, and more for a while as the season changes. Takes effect when the game is next loaded.',
    options: [[32, '32 px (~55 MB)'], [48, '48 px (~120 MB)'], [64, '64 px (~215 MB)'], [96, '96 px (~530 MB)'], [128, '128 px (~950 MB)']],
  },
];

/**
 * Makes `button` open the game's settings: a panel over the game (inside
 * `frame`, so it shows in full screen too). Changes apply at once and are
 * kept (see Settings).
 */
export default function AttachSettings(button: HTMLButtonElement, frame: HTMLElement, canvas: HTMLElement) {
  const panel = document.createElement('div');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Settings');
  Object.assign(panel.style, {
    position: 'absolute', inset: '0', display: 'none', placeItems: 'center', background: 'rgba(0, 0, 0, 0.55)', zIndex: '2',
  });
  const box = document.createElement('div');
  Object.assign(box.style, {
    background: '#1b2130', color: '#eee', borderRadius: '12px', padding: '16px 20px', maxWidth: 'min(440px, calc(100% - 32px))',
    maxHeight: 'calc(100% - 32px)', overflow: 'auto', font: '15px/1.4 system-ui, sans-serif',
  });
  const heading = document.createElement('h2');
  heading.textContent = 'Settings';
  Object.assign(heading.style, { margin: '0 0 12px', fontSize: '18px' });
  box.append(heading);
  for (const { key, label, detail } of Switches) {
    const row = document.createElement('label');
    Object.assign(row.style, { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 10px', alignItems: 'start', cursor: 'pointer', margin: '0 0 12px' });
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = Settings[key];
    Object.assign(input.style, { width: '20px', height: '20px', margin: '1px 0 0' });
    input.addEventListener('change', () => ChangeSetting(key, input.checked));
    const name = document.createElement('span');
    name.textContent = label;
    name.style.fontWeight = '600';
    const note = document.createElement('span');
    note.textContent = detail;
    Object.assign(note.style, { gridColumn: '2', fontSize: '13px', opacity: '0.8' });
    row.append(input, name, note);
    box.append(row);
  }
  for (const { key, label, detail, options } of Choices) {
    const row = document.createElement('label');
    Object.assign(row.style, { display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 10px', alignItems: 'center', margin: '0 0 12px' });
    const name = document.createElement('span');
    name.textContent = label;
    name.style.fontWeight = '600';
    const select = document.createElement('select');
    for (const [value, text] of options) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = text;
      option.selected = Settings[key] === value;
      select.append(option);
    }
    select.addEventListener('change', () => {
      const [value] = options[select.selectedIndex];
      (ChangeSetting as (key: string, value: unknown) => void)(key, value);
    });
    const note = document.createElement('span');
    note.textContent = detail;
    Object.assign(note.style, { gridColumn: '1 / span 2', fontSize: '13px', opacity: '0.8' });
    row.append(name, select, note);
    box.append(row);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Done';
  box.append(close);
  panel.append(box);
  frame.append(panel);

  const isOpen = () => panel.style.display !== 'none';
  const show = (open: boolean) => {
    panel.style.display = open ? 'grid' : 'none';
    button.setAttribute('aria-expanded', String(open));
    if (open)
      (box.querySelector('input') as HTMLElement | null)?.focus();
    else
      canvas.focus({ preventScroll: true });
  };
  button.addEventListener('click', () => show(!isOpen()));
  close.addEventListener('click', () => show(false));
  // Outside the box, or Escape, closes it too.
  panel.addEventListener('click', (e) => { if (e.target === panel) show(false); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });
  // The game's own keys and touches don't reach it while it's open.
  for (const type of ['keydown', 'keyup', 'pointerdown', 'touchstart'])
    panel.addEventListener(type, (e) => e.stopPropagation());
}
