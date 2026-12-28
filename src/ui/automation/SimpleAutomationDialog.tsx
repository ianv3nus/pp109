import React from 'react';
import type { AutomationLane } from '../../session/CaseAutomation';

interface Props {
  lanes: readonly AutomationLane[];
  onRemove: (target: AutomationLane['target']) => void;
  onRemoveAll: () => void;
  onClose: () => void;
}

/** Dibujo fijo del recorrido (valor contra tiempo): no se anima ni se redibuja al reproducir. */
function curve(lane: AutomationLane, endMeters: number): string {
  const span = Math.max(1e-6, lane.max - lane.min);
  return lane.points
    .map((p) => `${((p.positionMeters / endMeters) * 300).toFixed(1)},${(28 - ((p.value - lane.min) / span) * 26).toFixed(1)}`)
    .join(' ');
}

export const SimpleAutomationDialog: React.FC<Props> = ({ lanes, onRemove, onRemoveAll, onClose }) => {
  const used = lanes.filter((l) => l.points.length > 0);
  const end = Math.max(0.1, ...used.map((l) => l.points[l.points.length - 1].positionMeters));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Automatización"
        data-testid="simple-automation-dialog"
        className="case-panel w-full max-w-xl max-h-[80vh] overflow-auto p-4 flex flex-col gap-3 text-sm"
        style={{ color: 'var(--case-ink)' }}
      >
        <h2 className="font-display font-bold text-base">Movimientos grabados</h2>
        <p className="text-xs" style={{ color: 'var(--case-ink-muted)' }}>
          Para grabar: elegí GRABAR MOVIMIENTOS, dale PLAY y mové faders o perillas. Después pasá a REPRODUCIR.
        </p>
        {used.length === 0 && <p className="text-xs">Todavía no hay nada grabado.</p>}
        {used.map((lane) => (
          <div key={lane.target} className="flex items-center gap-3">
            <span className="w-44 shrink-0 truncate text-xs font-semibold">{lane.label}</span>
            <svg viewBox="0 0 300 30" preserveAspectRatio="none" className="flex-1 h-8 case-well">
              <polyline points={curve(lane, end)} fill="none" stroke="var(--case-accent)" strokeWidth="1.5" />
            </svg>
            <button type="button" data-testid={`auto-remove-${lane.target}`} className="case-drawn-btn px-2 py-1 text-xs cursor-pointer" onClick={() => onRemove(lane.target)}>
              Borrar
            </button>
          </div>
        ))}
        <div className="flex justify-between">
          <button
            type="button"
            disabled={used.length === 0}
            className="case-drawn-btn px-3 py-1 text-xs cursor-pointer disabled:opacity-40"
            onClick={() => {
              if (window.confirm('¿Borrar todos los movimientos grabados?')) onRemoveAll();
            }}
          >
            Borrar todo
          </button>
          <button type="button" className="case-drawn-btn-accent px-4 py-1 text-xs font-bold cursor-pointer" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
