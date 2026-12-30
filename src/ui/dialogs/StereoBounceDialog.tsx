import React, { useState } from 'react';
import type { AudioEngine } from '../../engine/AudioEngine';
import { getPhysicalTapeGeometry } from '../../cassette/CassetteFormat';
import { applyMixer, captureMixer, type MixerSettings } from '../../session/mixerClipboard';
import { prepareChannelsForBounce } from '../../session/stereoBounce';

const PAIRS: Array<[number, number]> = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]];

export const formatTapeTime = (seconds: number): string => {
  const tenths = Math.max(0, Math.round(seconds * 10));
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`;
};

/** Acepta "2:30", "2:30.5" o segundos sueltos. */
export const parseTapeTime = (text: string): number => {
  const m = /^\s*(?:(\d+):)?(\d+(?:[.,]\d+)?)\s*$/.exec(text);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2].replace(',', '.')) : Number.NaN;
};

interface Props {
  engine: AudioEngine;
  onClose: () => void;
  onChanged: () => void;
  onSwitchMode: () => void;
}

export const StereoBounceDialog: React.FC<Props> = ({ engine, onClose, onChanged, onSwitchMode }) => {
  const snapshot = engine.getSnapshot();
  const { cassette, session } = snapshot;
  const speed = cassette.recordedSpeedMetersPerSec ?? getPhysicalTapeGeometry(cassette.format).nominalSpeedCmPerSec / 100;
  const toMeters = (text: string) => parseTapeTime(text) * speed;
  const cursor = () => formatTapeTime(engine.getAudioClockPositionMeters() / speed);

  const [initial] = useState(() => {
    const extent = engine.getRecordedExtentMeters();
    const loop = session.loop;
    const start = loop?.inMeters ?? extent?.start ?? 0;
    const end = loop?.outMeters ?? extent?.end ?? 0;
    const at = engine.getAudioClockPositionMeters();
    return {
      start: formatTapeTime(start / speed),
      end: formatTapeTime(end / speed),
      dest: formatTapeTime((at >= end ? at : end + 5 * speed) / speed),
    };
  });
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [dest, setDest] = useState(initial.dest);
  const [pair, setPair] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [printed, setPrinted] = useState<{ tracks: [number, number]; startMeters: number; samePlace: boolean } | null>(null);
  const [before, setBefore] = useState<MixerSettings | null>(null);
  const [replace, setReplace] = useState(false);
  const [done, setDone] = useState('');

  const pitch = session.transport.pitchEnabled === false ? 0 : session.transport.pitchFraction;
  const pitchLabel = `${pitch > 0 ? '+' : ''}${(pitch * 100).toFixed(1)} %`;
  const startM = toMeters(start);
  const endM = toMeters(end);
  const destM = toMeters(dest);
  const valid = endM > startM && destM >= 0;
  const samePlace = Math.abs(parseTapeTime(dest) - parseTapeTime(start)) < 0.06;
  const length = valid ? (endM - startM) / (samePlace ? 1 : 1 + pitch) : 0;
  const tracks = PAIRS[pair];
  const request = `${start}|${end}|${dest}|${pair}`;
  const alreadyPrinted = done === request;
  const covers = valid && !alreadyPrinted && tracks.some((t) =>
    session.tracks[t]?.recordings.some((r) => r.startPosition < destM + length && r.endPosition > destM)
  );

  const run = async () => {
    setBusy(true);
    setPrinted(null);
    setMessage({ text: 'Mezclando y grabando…' });
    try {
      const res = await engine.bounceRangeToStereoPair({ startMeters: startM, endMeters: endM, destMeters: destM, tracks });
      if (!res.ok) {
        setMessage({ text: res.error ?? 'No se pudo hacer el bounce.', error: true });
      } else {
        setPrinted({ tracks, startMeters: res.startMeters!, samePlace: Boolean(res.samePlace) });
        setReplace(false);
        setDone(request);
        setMessage({
          text: `Listo: grabado de ${formatTapeTime(res.startMeters! / speed)} a ${formatTapeTime(res.endMeters! / speed)} en las pistas ${tracks[0] + 1} (L) y ${tracks[1] + 1} (R). ${res.samePlace ? 'Sigue el pitch igual que las otras pistas.' : `Pitch impreso: ${pitchLabel}.`}`,
        });
      }
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  const listen = () => {
    if (!printed) return;
    setBefore((current) => current ?? captureMixer(engine, { kind: 'mixer' }));
    prepareChannelsForBounce(engine, printed.tracks, printed.samePlace);
    engine.seekToMeters(printed.startMeters);
    onChanged();
    setMessage({ text: `Canales ${printed.tracks[0] + 1} y ${printed.tracks[1] + 1} neutros, ${printed.samePlace ? 'los demás en mute' : 'pitch en 0'} y cinta en el inicio de la mezcla. Cerrá y apretá PLAY.` });
  };

  const restore = () => {
    if (!before) return;
    applyMixer(engine, before, { kind: 'mixer' });
    setBefore(null);
    onChanged();
    setMessage({ text: 'Volvieron los ajustes de tu mezcla.' });
  };

  const field = (label: string, value: string, set: (v: string) => void, testId: string) => (
    <label className="flex items-center gap-2 text-xs font-mono">
      <span className="w-16 font-display font-bold">{label}</span>
      <input
        data-testid={testId}
        value={value}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        style={{ backgroundColor: 'var(--case-panel)', color: 'var(--case-ink)', borderColor: 'var(--case-border-muted)' }}
        className="w-24 border rounded-[3px] px-2 py-1 tabular-nums"
      />
      <button type="button" className="case-drawn-btn px-2 py-1 text-[11px] cursor-pointer" onClick={() => set(cursor())}>
        Usar cursor
      </button>
    </label>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Bounce estéreo" style={{ backgroundColor: 'var(--case-modal-backdrop)' }} className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div style={{ color: 'var(--case-ink)' }} className="case-chassis w-full max-w-lg p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-display font-bold">Bounce estéreo en este cassette</h2>
          <button type="button" className="case-drawn-btn px-2 py-1 text-[11px] cursor-pointer" onClick={onSwitchMode} disabled={busy}>
            Bounce a 1 pista (mono)
          </button>
        </div>
        <p style={{ color: 'var(--case-ink-muted)' }} className="text-xs leading-relaxed">
          Mezcla el tramo con EQ, efectos, envíos, faders y paneos, y lo graba en dos pistas desde el punto de destino.
          {samePlace
            ? 'Destino igual al inicio: queda junto a las otras pistas y sigue el pitch como ellas.'
            : `En otro lugar de la cinta se imprime el pitch actual (${pitchLabel}).`}{' '}
          El master no se imprime porque sigue actuando al escuchar.
        </p>
        {field('Inicio', start, setStart, 'sb-start')}
        {field('Final', end, setEnd, 'sb-end')}
        {field('Destino', dest, setDest, 'sb-dest')}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-16 text-xs font-display font-bold">Pistas</span>
          {PAIRS.map(([a, b], i) => (
            <button
              key={`${a}${b}`}
              type="button"
              data-testid={`sb-pair-${a + 1}${b + 1}`}
              aria-pressed={pair === i}
              onClick={() => setPair(i)}
              style={pair === i ? { backgroundColor: 'var(--case-ok)', color: 'var(--case-ok-ink)', borderColor: 'var(--case-border)' } : undefined}
              className={`${pair === i ? 'border-[1.5px] rounded-[3px]' : 'case-drawn-btn'} px-2 py-1 text-xs font-mono cursor-pointer`}
            >
              {a + 1} y {b + 1}
            </button>
          ))}
        </div>
        {covers && (
          <label style={{ color: 'var(--case-danger)' }} className="flex items-center gap-2 text-xs font-mono">
            <input type="checkbox" data-testid="sb-replace" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            En el destino ya hay audio en esas pistas. Reemplazarlo.
          </label>
        )}
        {message && (
          <p data-testid="sb-message" role="status" style={{ color: message.error ? 'var(--case-danger)' : 'var(--case-ink)' }} className="text-xs font-mono leading-snug">
            {message.text}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {printed && (
            <button type="button" data-testid="sb-listen" className="case-drawn-btn px-3 py-1.5 text-xs cursor-pointer" onClick={listen}>
              Preparar para escucharlo
            </button>
          )}
          {before && (
            <button type="button" data-testid="sb-restore" className="case-drawn-btn px-3 py-1.5 text-xs cursor-pointer" onClick={restore}>
              Volver a mis ajustes
            </button>
          )}
          <button type="button" className="case-drawn-btn px-3 py-1.5 text-xs cursor-pointer" onClick={onClose} disabled={busy}>
            Cerrar
          </button>
          <button
            type="button"
            data-testid="sb-run"
            disabled={busy || !valid || alreadyPrinted || (covers && !replace)}
            onClick={() => void run()}
            className="case-drawn-btn px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Grabar mezcla
          </button>
        </div>
      </div>
    </div>
  );
};
