import type { LayerFlat, BlendMode } from './types';
import { BLEND_MODES } from './tools';

interface State {
  layers: LayerFlat[];
  setLayers: (layers: LayerFlat[]) => void;
  activeLayerId: string;
  setActiveLayerId: (id: string) => void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * The layers list beside the map. Returns the function that brings the list
 * up to date with the layers as they now are: rows are built again only when
 * the list's shape changes (a layer added, moved, opened or chosen), so a
 * name being typed or a slider being dragged keeps its place.
 */
export function AttachLayersPanel(panel: HTMLElement, state: () => State): () => void {
  const list = panel.querySelector('.layer-list') as HTMLElement;

  const addLayer = (type: 'layer' | 'group') => {
    const { layers, activeLayerId, setLayers, setActiveLayerId } = state();
    const newId = `layer-${Date.now()}`;
    const activeIdx = layers.findIndex(l => l.id === activeLayerId);
    let parentId = null;
    if (activeIdx >= 0 && type === 'layer') {
        const parent = layers[activeIdx].type === 'group' ? layers[activeIdx].id : layers[activeIdx].parentId;
        parentId = parent;
    }
    const newLayer: LayerFlat = {
      id: newId,
      name: type === 'layer' ? 'New Layer' : 'New Group',
      type,
      opacity: 1,
      blendMode: 'source-over',
      visible: true,
      expanded: true,
      parentId
    };
    const newLayers = [...layers];
    if (activeIdx >= 0) {
       newLayers.splice(activeIdx, 0, newLayer);
    } else {
       newLayers.unshift(newLayer);
    }
    setLayers(newLayers);
    setActiveLayerId(newId);
  };

  const deleteLayer = (id: string) => {
    const { layers, activeLayerId, setLayers, setActiveLayerId } = state();
    const toDelete = new Set<string>([id]);
    // Cascade delete children if group
    layers.forEach(l => {
      if (l.parentId && toDelete.has(l.parentId)) toDelete.add(l.id);
    });
    const newLayers = layers.filter(l => !toDelete.has(l.id));
    setLayers(newLayers);
    if (activeLayerId === id && newLayers.length > 0) {
      setActiveLayerId(newLayers[0].id);
    }
  };

  const moveLayer = (id: string, dir: -1 | 1) => {
    const { layers, setLayers } = state();
    const idx = layers.findIndex(l => l.id === id);
    if (idx < 0) return;
    const siblingIdx = idx + dir;
    if (siblingIdx < 0 || siblingIdx >= layers.length) return;
    const newLayers = [...layers];
    [newLayers[idx], newLayers[siblingIdx]] = [newLayers[siblingIdx], newLayers[idx]];
    setLayers(newLayers);
  };

  const updateLayer = (id: string, updates: Partial<LayerFlat>) => {
    const { layers, setLayers } = state();
    setLayers(layers.map(l => l.id === id ? { ...l, ...updates } : l));
  };

  (panel.querySelector('[data-add="layer"]') as HTMLElement).onclick = () => addLayer('layer');
  (panel.querySelector('[data-add="group"]') as HTMLElement).onclick = () => addLayer('group');

  /** What each row shows that can change without the list changing shape. */
  const rows = new Map<string, (layer: LayerFlat) => void>();

  const renderTree = (into: HTMLElement, parentId: string | null, depth: number) => {
    const { layers, activeLayerId, setActiveLayerId } = state();
    for (const layer of layers.filter(l => l.parentId === parentId)) {
      const id = layer.id;
      const node = make('div', depth > 0 ? 'layer-node nested' : 'layer-node');
      const row = make('div', activeLayerId === id ? 'layer-row active' : 'layer-row');
      row.onclick = () => setActiveLayerId(id);

      const eye = make('button', 'layer-eye');
      const eyeIcon = make('span', undefined, '👁');
      eye.append(eyeIcon);
      eye.onclick = (e) => { e.stopPropagation(); updateLayer(id, { visible: !eye.classList.contains('shown') }); };
      row.append(eye);

      if (layer.type === 'group') {
        const fold = make('button', 'layer-fold', layer.expanded ? '▼' : '▶');
        fold.onclick = (e) => { e.stopPropagation(); updateLayer(id, { expanded: !layer.expanded }); };
        row.append(fold);
      }

      const name = make('input', layer.type === 'group' ? 'layer-name group' : 'layer-name');
      name.type = 'text';
      name.setAttribute('aria-label', 'Layer name');
      name.oninput = () => updateLayer(id, { name: name.value });
      name.onclick = (e) => e.stopPropagation();
      row.append(name);

      const order = make('div', 'layer-order');
      const up = make('button', undefined, '▲');
      up.onclick = (e) => { e.stopPropagation(); moveLayer(id, -1); };
      const down = make('button', undefined, '▼');
      down.onclick = (e) => { e.stopPropagation(); moveLayer(id, 1); };
      order.append(up, down);
      row.append(order);

      const remove = make('button', 'layer-delete', '×');
      remove.onclick = (e) => { e.stopPropagation(); deleteLayer(id); };
      row.append(remove);
      node.append(row);

      let opacity: HTMLInputElement | undefined;
      let blend: HTMLSelectElement | undefined;
      if (activeLayerId === id) {
        const options = make('div', 'layer-options');
        const label = make('label', undefined, 'Op: ');
        opacity = make('input');
        opacity.type = 'range'; opacity.min = '0'; opacity.max = '1'; opacity.step = '0.05';
        const slider = opacity;
        slider.oninput = () => updateLayer(id, { opacity: Number(slider.value) });
        label.append(slider);
        blend = make('select');
        blend.setAttribute('aria-label', 'Blend mode');
        for (const m of BLEND_MODES) blend.append(new Option(m, m));
        const select = blend;
        select.onchange = () => updateLayer(id, { blendMode: select.value as BlendMode });
        options.append(label, select);
        node.append(options);
      }

      rows.set(id, (l) => {
        eye.classList.toggle('shown', l.visible);
        if (name.value !== l.name) name.value = l.name;
        if (opacity && Number(opacity.value) !== l.opacity) opacity.value = String(l.opacity);
        if (blend) blend.value = l.blendMode;
      });

      if (layer.type === 'group' && layer.expanded) {
        const children = make('div', 'layer-children');
        renderTree(children, id, depth + 1);
        node.append(children);
      }
      into.append(node);
    }
  };

  let shape = '';
  return () => {
    const { layers, activeLayerId } = state();
    const now = JSON.stringify([activeLayerId, layers.map(l => [l.id, l.parentId, l.type, l.expanded])]);
    if (now !== shape) {
      shape = now;
      rows.clear();
      list.replaceChildren();
      renderTree(list, null, 0);
    }
    for (const layer of layers) rows.get(layer.id)?.(layer);
  };
}
