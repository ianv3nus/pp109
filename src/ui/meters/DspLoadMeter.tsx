import React, { useEffect, useRef, useState } from 'react';
import { readGlobalNativeAudioBridge } from '../../audio/AudioBackendManager';

interface Reading {
  load: number;
  peak: number;
  dropouts: number;
}

/**
 * Carga del procesador de audio (tiempo de cálculo respecto del tiempo de un bloque) y cortes.
 * Lee el estado que el puente ASIO ya publica; clic para poner a cero el pico y los cortes.
 */
export const DspLoadMeter: React.FC = React.memo(() => {
  const [reading, setReading] = useState<Reading | null>(null);
  const baseline = useRef<number | null>(null);
  const peakRef = useRef(0);
  const startedAt = useRef(0);

  useEffect(() => {
    const read = () => {
      const status = readGlobalNativeAudioBridge()?.getStatus?.() as unknown as
        | Record<string, unknown>
        | undefined;
      if (!status || status.state !== 'running') {
        baseline.current = null;
        peakRef.current = 0;
        startedAt.current = 0;
        setReading(null);
        return;
      }
      const num = (key: string) => Number(status[key]) || 0;
      const total = num('underruns') + num('overruns') + num('captureSabStaleDrops') + num('renderSabOverflowDrops');
      const now = Date.now();
      if (!startedAt.current) startedAt.current = now;
      // Los primeros segundos tras conectar no cuentan: la placa todavía se está estabilizando.
      const warmingUp = now - startedAt.current < 2000;
      if (warmingUp || baseline.current === null || total < baseline.current) baseline.current = total;
      const budget = num('dspBudgetUs');
      if (!warmingUp && budget > 0) {
        peakRef.current = Math.max(peakRef.current, (num('dspWindowMaxUs') / budget) * 100);
      }
      setReading({
        load: Math.round(num('dspCpuLoadPercent')),
        peak: Math.round(peakRef.current),
        dropouts: total - baseline.current,
      });
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, []);

  if (!reading) return null;
  const alert = reading.dropouts > 0 || reading.peak >= 90;
  const warn = reading.load >= 60 || reading.peak >= 70;
  return (
    <button
      type="button"
      data-testid="dsp-load-meter"
      onClick={() => {
        baseline.current = null;
        peakRef.current = 0;
      }}
      title="Carga del audio: cuánto del tiempo disponible usa el procesamiento (promedio y pico). Si llega a 100 % hay cortes. Clic para poner a cero."
      style={{
        backgroundColor: alert ? 'var(--case-danger)' : 'var(--case-well)',
        color: alert ? 'var(--case-danger-ink)' : warn ? 'var(--case-accent)' : 'var(--case-well-muted)',
        borderColor: 'var(--case-border)',
      }}
      className="border rounded-[2px] px-1 py-0 text-[8.5px] font-mono font-bold whitespace-nowrap leading-tight cursor-pointer"
    >
      Carga {reading.load}% · pico {reading.peak}% · cortes {reading.dropouts}
    </button>
  );
});
