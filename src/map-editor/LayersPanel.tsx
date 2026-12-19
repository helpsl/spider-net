import React from 'react';
import type { LayerFlat, BlendMode } from './types';

interface Props {
  layers: LayerFlat[];
  setLayers: (layers: LayerFlat[]) => void;
  activeLayerId: string;
  setActiveLayerId: (id: string) => void;
}

const BLEND_MODES: BlendMode[] = [
  'source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 
  'exclusion', 'hue', 'saturation', 'color', 'luminosity'
];

export const LayersPanel: React.FC<Props> = ({ layers, setLayers, activeLayerId, setActiveLayerId }) => {

  const addLayer = (type: 'layer' | 'group') => {
    const newId = `layer-${crypto.randomUUID()}`;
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
    // Cascade through every level of nested groups, regardless of array order.
    const toDelete = new Set<string>([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const l of layers) {
        if (l.parentId && toDelete.has(l.parentId) && !toDelete.has(l.id)) { toDelete.add(l.id); grew = true; }
      }
    }
    const newLayers = layers.filter(l => !toDelete.has(l.id));
    // Keep at least one paintable layer.
    if (!newLayers.some(l => l.type === 'layer')) return;
    setLayers(newLayers);
    if (toDelete.has(activeLayerId)) {
      setActiveLayerId((newLayers.find(l => l.type === 'layer') ?? newLayers[0]).id);
    }
  };

  // Reorders among siblings only; swapping with the adjacent array entry could
  // move a layer next to (or effectively into) a different group.
  const moveLayer = (id: string, dir: -1 | 1) => {
    const layer = layers.find(l => l.id === id);
    if (!layer) return;
    const siblings = layers.map((l, i) => ({ l, i })).filter(({ l }) => l.parentId === layer.parentId);
    const pos = siblings.findIndex(({ l }) => l.id === id);
    const other = siblings[pos + dir];
    if (!other) return;
    const idx = siblings[pos].i;
    const newLayers = [...layers];
    [newLayers[idx], newLayers[other.i]] = [newLayers[other.i], newLayers[idx]];
    setLayers(newLayers);
  };

  const updateLayer = (id: string, updates: Partial<LayerFlat>) => {
    setLayers(layers.map(l => l.id === id ? { ...l, ...updates } : l));
  };

  const renderTree = (parentId: string | null, depth: number) => {
    const children = layers.filter(l => l.parentId === parentId);
    return children.map((layer) => (
      <div key={layer.id} style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: depth > 0 ? 16 : 0 }}>
        <div style={{ 
          display: 'flex', alignItems: 'center', gap: 4, padding: '4px',
          background: activeLayerId === layer.id ? 'var(--accent-bg)' : 'transparent',
          border: '1px solid var(--border)', borderRadius: 4,
          color: activeLayerId === layer.id ? 'var(--accent)' : 'var(--text)'
        }} onClick={() => setActiveLayerId(layer.id)}>
          <button onClick={(e) => { e.stopPropagation(); updateLayer(layer.id, { visible: !layer.visible }); }} style={{ background: 'none', border: 'none', cursor: 'pointer', opacity: layer.visible ? 1 : 0.4 }}>
            <span style={{ filter: layer.visible ? 'none' : 'grayscale(100%) opacity(50%)' }}>👁</span>
          </button>
          {layer.type === 'group' && (
            <button onClick={(e) => { e.stopPropagation(); updateLayer(layer.id, { expanded: !layer.expanded }); }} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
              {layer.expanded ? '▼' : '▶'}
            </button>
          )}
          <input 
            type="text" 
            value={layer.name} 
            onChange={(e) => updateLayer(layer.id, { name: e.target.value })} 
            style={{ flex: 1, border: 'none', background: 'none', color: 'inherit', fontSize: 13, fontWeight: layer.type === 'group' ? 'bold' : 'normal' }} 
            onClick={e => e.stopPropagation()}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <button onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, -1) }} style={{ fontSize: 9, padding: '0 2px' }}>▲</button>
            <button onClick={(e) => { e.stopPropagation(); moveLayer(layer.id, 1) }} style={{ fontSize: 9, padding: '0 2px' }}>▼</button>
          </div>
          <button onClick={(e) => { e.stopPropagation(); deleteLayer(layer.id) }} style={{ fontSize: 11, padding: '0 4px', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' }}>×</button>
        </div>
        
        {activeLayerId === layer.id && (
          <div style={{ display: 'flex', gap: 4, padding: '4px 8px', background: 'var(--code-bg)', borderRadius: 4, fontSize: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              Op: 
              <input type="range" min="0" max="1" step="0.05" value={layer.opacity} 
                onChange={e => updateLayer(layer.id, { opacity: Number(e.target.value) })} style={{ width: 50 }} />
            </label>
            <select value={layer.blendMode} onChange={e => updateLayer(layer.id, { blendMode: e.target.value as BlendMode })} style={{ fontSize: 11, width: 80, background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 4 }}>
              {BLEND_MODES.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        )}

        {layer.type === 'group' && layer.expanded && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {renderTree(layer.id, depth + 1)}
          </div>
        )}
      </div>
    ));
  };

  return (
    <div className="layers-panel" style={{ width: 260, borderLeft: '2px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', display: 'flex', flexDirection: 'column', padding: 8, gap: 8, height: '100%', overflowY: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, color: 'var(--text-h)' }}>Layers</h3>
        <div style={{ display: 'flex', gap: 4 }}>
          <button onClick={() => addLayer('layer')} title="New Layer" style={{ padding: '4px 8px', background: 'var(--code-bg)', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: 4, cursor: 'pointer' }}>+ L</button>
          <button onClick={() => addLayer('group')} title="New Group" style={{ padding: '4px 8px', background: 'var(--code-bg)', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: 4, cursor: 'pointer' }}>+ G</button>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {renderTree(null, 0)}
      </div>
    </div>
  );
};
