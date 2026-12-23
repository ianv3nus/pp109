import React, { useMemo, useState } from 'react';
import { FX_VISUAL_IDENTITIES, FxVisualIdentity } from './fxVisualRegistry';

const FINISH_COLORS: Record<FxVisualIdentity['finish'], string> = {
  brushed: 'linear-gradient(145deg,#9da3a6,#555d62 55%,#30373b)',
  crinkle: 'linear-gradient(145deg,#34383b,#15191c 65%,#090b0d)',
  enamel: 'linear-gradient(145deg,#d5d8d8,#8c969b 48%,#4d565c)',
  hammertone: 'linear-gradient(145deg,#727d76,#34443d 60%,#202b26)',
  rack: 'linear-gradient(145deg,#42484c,#202529 58%,#111518)',
  bakelite: 'linear-gradient(145deg,#59483a,#2c211b 60%,#17110e)',
  walnut: 'linear-gradient(145deg,#805b38,#4c301d 58%,#26180f)',
};
const FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'active-reference', label: 'Referencias' },
  { id: 'active-studio', label: 'Studio / utilidades' },
  { id: 'legacy', label: 'Legacy (archivo)' },
] as const;

const FxFaceplate: React.FC<{ item: FxVisualIdentity; selected: boolean; onClick: () => void }> = ({ item, selected, onClick }) => (
  <button type="button" onClick={onClick} aria-pressed={selected}
    data-testid={`fx-visual-card-${item.id}`}
    className={`case-fx-surface case-fx-panel text-left rounded-[5px] p-3 flex flex-col gap-3 min-w-0 transition-transform ${selected ? 'ring-2 ring-amber-400' : 'hover:-translate-y-0.5'}`}
    data-finish={item.finish}
    style={{ backgroundColor: '#30363a', color: '#f0eee7', minHeight: 166 }}>
    <div className="flex items-center justify-between gap-2">
      <span className="case-fx-silkscreen text-[9px] tracking-[0.16em] uppercase opacity-75">{item.family}</span>
      <span className="case-fx-screw" aria-hidden="true" />
    </div>
    <div className="flex items-center justify-between gap-2">
      <span className="font-display font-black tracking-wider text-sm">{item.badge}</span>
      <span className="case-fx-led" style={{ background: item.reference ? '#d7a34d' : '#6e8790' }} aria-hidden="true" />
    </div>
    <div className="case-fx-well rounded-[3px] px-2 py-2 flex items-center justify-around gap-2" style={{ background: 'rgba(0,0,0,.42)' }}>
      {[0,1,2].map((n) => <span key={n} className="case-fx-knob-outer rounded-full border flex items-center justify-center" style={{ width: 35, height: 35, background: '#171a1d', borderColor: '#090b0c' }}>
        <span className="case-fx-knob-cap rounded-full border relative" data-shape={item.cap} style={{ width: 27, height: 27, background: FINISH_COLORS[item.finish], borderColor: '#101214', display: 'block' }}>
          <span className="absolute top-[3px] left-1/2 -translate-x-1/2 w-[2px] h-[9px] rounded-full" style={{ background: '#f4e7c5' }} />
        </span>
      </span>)}
    </div>
    <div className="flex items-center justify-between text-[9px] font-mono opacity-75">
      <span>{item.finish.toUpperCase()}</span>
      <span>{item.cap.toUpperCase()} CAP</span>
      <span>{item.reference ? 'REF.' : item.group === 'legacy' ? 'ARCHIVE' : 'STUDIO'}</span>
    </div>
  </button>
);

export const FxHardwareGallery: React.FC = () => {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('geloso-g257-tape');
  const items = useMemo(() => FX_VISUAL_IDENTITIES.filter((item) =>
    (filter === 'all' || item.group === filter) &&
    (item.family + ' ' + item.badge + ' ' + item.id).toLowerCase().includes(query.trim().toLowerCase())
  ), [filter, query]);
  const selected = FX_VISUAL_IDENTITIES.find((item) => item.id === selectedId) ?? FX_VISUAL_IDENTITIES[0];
  return <div className="flex flex-col gap-3" data-testid="fx-hardware-gallery">
    <div className="case-panel p-3 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-display font-bold">Identidad visual de hardware FX</h3>
        <p className="text-[10px] font-mono mt-1" style={{ color: 'var(--case-ink-muted)' }}>
          73 diseños documentados · catálogo visual independiente del motor DSP · sin instancias ni carga de audio
        </p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <input aria-label="Buscar hardware FX" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar modelo..." className="case-input px-2 py-1 text-xs min-w-[180px]" />
        <span className="text-[10px] font-mono tabular-nums" style={{ color: 'var(--case-accent)' }}>{items.length} / 73</span>
      </div>
      <div className="flex gap-1 flex-wrap w-full">
        {FILTERS.map((f) => <button key={f.id} type="button" onClick={() => setFilter(f.id)}
          className="case-drawn-btn px-2.5 py-1 text-[10px] font-mono"
          style={filter === f.id ? { background: 'var(--case-accent)', color: 'var(--case-accent-ink)' } : undefined}>{f.label}</button>)}
      </div>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
      {items.map((item) => <FxFaceplate key={item.id} item={item} selected={selectedId === item.id} onClick={() => setSelectedId(item.id)} />)}
      {items.length === 0 && <div className="case-panel p-5 text-xs font-mono">No hay diseños que coincidan con la búsqueda.</div>}
    </div>
    <div className="case-panel p-3 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--case-ink-muted)' }}>Diseño seleccionado</div>
        <div className="text-sm font-bold">{selected.family} <span className="font-mono text-xs opacity-70">· {selected.badge}</span></div>
        <div className="text-[10px] font-mono opacity-70">{selected.id} · acabado {selected.finish} · capuchón {selected.cap}</div>
      </div>
      <span className="text-[10px] font-mono" style={{ color: 'var(--case-ink-muted)' }}>Previsualización estética solamente — no crea ni activa un procesador.</span>
    </div>
  </div>;
};
