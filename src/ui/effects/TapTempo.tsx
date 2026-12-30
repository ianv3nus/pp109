import React, { useRef, useState } from 'react';
import type { getProcessorDescriptor } from '../../dsp/effects/UniversalProcessorCatalog';

type Param = ReturnType<typeof getProcessorDescriptor>['params'][number];

/** Parámetro que sigue al pulso: tiempo de delay o velocidad de modulación. */
export const tempoParam = (params: readonly Param[]): Param | undefined =>
  params.find((p) => p.key === 'timeMs') ?? params.find((p) => ['rateHz', 'speedHz', 'lfoRateHz'].includes(p.key));

/** Lleva el pulso al rango del control dividiéndolo o duplicándolo (sigue en ritmo). */
export function tapValue(param: Param, beatMs: number): number {
  let value = param.key === 'timeMs' ? beatMs : 1000 / beatMs;
  while (value > param.max) value /= 2;
  while (value < param.min && value * 2 <= param.max) value *= 2;
  return Math.min(param.max, Math.max(param.min, Number(value.toFixed(param.key === 'timeMs' ? 0 : 2))));
}

export const TapTempoButton: React.FC<{ param: Param; onValue: (value: number) => void; style?: React.CSSProperties }> = ({ param, onValue, style }) => {
  const taps = useRef<number[]>([]);
  const [bpm, setBpm] = useState<number | null>(null);
  const tap = () => {
    const now = performance.now();
    const last = taps.current[taps.current.length - 1];
    if (last !== undefined && now - last > 2500) taps.current = [];
    taps.current = [...taps.current, now].slice(-5);
    if (taps.current.length < 2) return;
    const beat = (now - taps.current[0]) / (taps.current.length - 1);
    setBpm(Math.round(60000 / beat));
    onValue(tapValue(param, beat));
  };
  return (
    <button type="button" data-testid="fx-tap-tempo" onPointerDown={tap} style={style}
      title="Tocá al pulso de la canción (dos o más veces)"
      className="case-fx-pushbtn px-3 py-1 rounded-[3px] border text-[10.5px] font-mono font-bold cursor-pointer">
      TAP{bpm ? ` · ${bpm} BPM` : ''}
    </button>
  );
};
