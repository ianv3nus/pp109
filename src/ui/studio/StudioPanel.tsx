import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../../engine/AudioEngine';
import { detectPitchHz, noteFromHz } from '../../audio/pitchDetect';
import { SHORTCUTS, MANUAL } from './studioHelp';
import type { RescueEntry } from './useTakeRescue';

export type StudioTab = 'toma' | 'metronomo' | 'afinador' | 'marcas' | 'ayuda';

interface Props {
  engine: AudioEngine;
  open: boolean;
  tab: StudioTab;
  onTab: (tab: StudioTab) => void;
  onOpen: () => void;
  onClose: () => void;
  onChanged: () => void;
  onDirty: () => void;
  onRecord: () => void;
  rescue: {
    pending: RescueEntry[];
    recover: (entry: RescueEntry) => Promise<string | null>;
    discard: (entries: RescueEntry[]) => void;
  };
}

const TABS: Array<[StudioTab, string]> = [
  ['toma', 'Toma'],
  ['metronomo', 'Metrónomo'],
  ['afinador', 'Afinador'],
  ['marcas', 'Marcas'],
  ['ayuda', 'Ayuda'],
];

const btn = 'case-drawn-btn px-2 py-0.5 text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap disabled:opacity-40';
const field = 'border rounded-sm px-1 py-0.5 text-[11px] bg-transparent w-16';

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const stored = <T,>(key: string, fallback: T): T => {
  try {
    const value = window.localStorage.getItem(key);
    return value ? ({ ...fallback, ...JSON.parse(value) } as T) : fallback;
  } catch {
    return fallback;
  }
};

export const StudioPanel: React.FC<Props> = (props) => {
  const { engine, open, tab, onTab, onOpen, onClose, onChanged, onDirty, onRecord, rescue } = props;
  const [, setTick] = useState(0);
  const redraw = () => setTick((n) => n + 1);
  const [message, setMessage] = useState<string | null>(null);
  const [metro, setMetro] = useState(() =>
    stored('teac144-metronomo', { bpm: 100, beatsPerBar: 4, level: 0.5, countIn: 4 })
  );
  const [metroOn, setMetroOn] = useState(false);
  const [preRoll, setPreRoll] = useState(3);
  const [tunerInput, setTunerInput] = useState(0);
  const [pitch, setPitch] = useState<ReturnType<typeof noteFromHz> & { hz: number } | null>(null);
  const [loopFrom, setLoopFrom] = useState(0);
  const [loopTo, setLoopTo] = useState(1);
  const timers = useRef<number[]>([]);
  const native = engine.isStudioAudioAvailable();

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(redraw, 300);
    return () => window.clearInterval(timer);
  }, [open]);

  const cancelTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearInterval(id));
    timers.current = [];
  }, []);
  useEffect(() => cancelTimers, [cancelTimers]);

  // ---- Metrónomo ----
  useEffect(() => {
    try {
      window.localStorage.setItem('teac144-metronomo', JSON.stringify(metro));
    } catch {
      // Sin almacenamiento: se usan los valores de esta sesión.
    }
    engine.setStudioMetronome({ enabled: metroOn, bpm: metro.bpm, beatsPerBar: metro.beatsPerBar, level: metro.level });
  }, [engine, metro, metroOn, native]);

  const recordWithCountIn = () => {
    cancelTimers();
    const beats = metro.countIn;
    if (engine.getStudioTransport().state === 'PLAY' || beats <= 0) {
      onRecord();
      return;
    }
    engine.setStudioMetronome({ anchorSeconds: engine.getStudioTransport().seconds }, beats);
    setMessage(`Cuenta previa: ${beats} tiempos…`);
    timers.current.push(
      window.setTimeout(() => {
        setMessage(null);
        onRecord();
      }, (beats * 60000) / metro.bpm)
    );
  };

  // ---- Deshacer ----
  const undo = useCallback(async () => {
    cancelTimers();
    const result = await engine.undoLastTake();
    setMessage(result.ok ? 'Se deshizo la última toma.' : (result.errorMessage ?? null));
    if (result.ok) onDirty();
    onChanged();
  }, [engine, cancelTimers, onChanged, onDirty]);

  // ---- Punch con pre-roll ----
  const punchWithPreRoll = async () => {
    cancelTimers();
    const { meters, speedMps } = engine.getStudioTransport();
    engine.stop();
    engine.seekToMeters(Math.max(0, meters - preRoll * speedMps));
    await engine.play();
    onChanged();
    setMessage('Tocá: entra a grabar en el punto marcado. [P] para salir.');
    const timer = window.setInterval(() => {
      const now = engine.getStudioTransport();
      if (now.state !== 'PLAY') {
        cancelTimers();
      } else if (now.meters >= meters) {
        cancelTimers();
        void engine.togglePunchInOut().then((result) => {
          setMessage(result.ok ? 'Grabando.' : (result.errorMessage ?? 'No se pudo entrar a grabar.'));
          onChanged();
        });
      }
    }, 4);
    timers.current.push(timer);
  };

  // ---- Afinador ----
  useEffect(() => {
    if (!open || tab !== 'afinador' || !native) return;
    let seenAt = 0;
    engine.setStudioTuner(tunerInput, (samples, sampleRate) => {
      const hz = detectPitchHz(samples, sampleRate);
      if (hz) {
        seenAt = Date.now();
        setPitch({ ...noteFromHz(hz), hz });
      } else if (Date.now() - seenAt > 1200) {
        setPitch(null);
      }
    });
    return () => {
      engine.setStudioTuner(null);
      setPitch(null);
    };
  }, [engine, open, tab, tunerInput, native]);

  // ---- Marcas ----
  const markers = open && tab === 'marcas' ? (engine.getSnapshot().session.markers ?? []) : [];
  const speed = engine.getStudioTransport().speedMps;

  const setMarkers = useCallback(
    (next: Array<{ name: string; meters: number }>) => {
      engine.getSnapshot().session.markers = [...next].sort((a, b) => a.meters - b.meters);
      onDirty();
      redraw();
    },
    [engine, onDirty]
  );
  const addMarker = useCallback(() => {
    const list = engine.getSnapshot().session.markers ?? [];
    setMarkers([...list, { name: `Marca ${list.length + 1}`, meters: engine.getStudioTransport().meters }]);
    setMessage('Marca agregada.');
  }, [engine, setMarkers]);
  const goTo = useCallback(
    (meters: number) => {
      cancelTimers();
      engine.seekToMeters(meters);
      onChanged();
    },
    [engine, cancelTimers, onChanged]
  );

  const repeatBetween = () => {
    const a = markers[loopFrom];
    const b = markers[loopTo];
    if (!a || !b || a.meters >= b.meters) {
      setMessage('Elegí una marca de inicio anterior a la de fin.');
      return;
    }
    engine.setLoopEnabled(false);
    engine.setLoopInMeters(null);
    engine.setLoopOutMeters(null);
    engine.setLoopInMeters(a.meters);
    engine.setLoopOutMeters(b.meters);
    const result = engine.setLoopEnabled(true);
    if (result.ok) goTo(a.meters);
    setMessage(result.ok ? `Repitiendo ${a.name} → ${b.name}.` : (result.error ?? null));
    onChanged();
  };

  // ---- Atajos ----
  const keys = useRef({ undo, addMarker, goTo });
  keys.current = { undo, addMarker, goTo };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.altKey || e.repeat) return;
      // Con un diálogo abierto los atajos no mueven la cinta.
      if (document.querySelector('[role="dialog"]')) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        void keys.current.undo();
        return;
      }
      if (e.ctrlKey || e.metaKey) return;
      const now = engine.getStudioTransport();
      const list = engine.getSnapshot().session.markers ?? [];
      let handled = true;
      if (e.code === 'Space') {
        cancelTimers();
        if (now.state === 'STOP' || now.state === 'PAUSE') void engine.play().then(onChanged);
        else engine.stop();
      } else if (e.code === 'Home') {
        keys.current.goTo(0);
      } else if (e.code === 'KeyM') {
        keys.current.addMarker();
      } else if (e.code === 'Comma' || e.code === 'Period') {
        const target =
          e.code === 'Comma'
            ? [...list].reverse().find((m) => m.meters < now.meters - 0.05)
            : list.find((m) => m.meters > now.meters + 0.05);
        if (target) keys.current.goTo(target.meters);
      } else if (e.code === 'KeyT') {
        setMetroOn((on) => !on);
      } else if (e.code === 'F1') {
        onTab('ayuda');
        onOpen();
      } else {
        handled = false;
      }
      if (handled) {
        e.preventDefault();
        onChanged();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, cancelTimers, onChanged, onOpen, onTab]);

  const rescueBox = rescue.pending.length > 0 && (
    <div
      data-testid="studio-rescue"
      className="case-drawn-box fixed left-1/2 top-16 -translate-x-1/2 z-[70] p-3 text-[12px] w-[420px] max-w-[95vw]"
      style={{ background: 'var(--case-btn-bg)', color: 'var(--case-ink)' }}
    >
      <p className="font-bold">Hay tomas que no llegaron a guardarse</p>
      <p className="mb-2">Abrí primero el proyecto al que pertenecen y después recuperalas.</p>
      {rescue.pending.map((entry) => (
        <div key={entry.id} className="flex items-center justify-between gap-2 py-0.5">
          <span>
            {entry.projectName} · pista {entry.trackIndex + 1} · {clock(entry.samples / entry.sampleRate)} ·{' '}
            {new Date(entry.savedAtIso).toLocaleString()}
          </span>
          <button type="button" className={btn} onClick={() => void rescue.recover(entry).then((error) => {
            if (error) setMessage(error);
            else onDirty();
            onChanged();
          })}>
            Recuperar
          </button>
        </div>
      ))}
      {message && <p className="mt-1 font-bold">{message}</p>}
      <button type="button" className={`${btn} mt-2`} onClick={() => rescue.discard(rescue.pending)}>
        Descartar todo
      </button>
    </div>
  );

  if (!open) return <>{rescueBox}</>;

  const needsAsio = <p>Disponible con la placa conectada por ASIO.</p>;

  return (
    <>
      {rescueBox}
      <div
        data-testid="studio-panel"
        className="case-drawn-box fixed right-3 bottom-3 z-[60] w-[360px] max-w-[95vw] max-h-[75vh] overflow-auto p-2 text-[11px]"
        style={{ background: 'var(--case-btn-bg)', color: 'var(--case-ink)' }}
      >
        <div className="flex flex-wrap items-center gap-1 mb-2">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" data-testid={`studio-tab-${id}`} className={btn}
              style={tab === id ? { backgroundColor: 'var(--case-accent)', color: 'var(--case-accent-ink)' } : undefined}
              onClick={() => onTab(id)}>
              {label}
            </button>
          ))}
          <button type="button" data-testid="studio-close" className={`${btn} ml-auto`} onClick={onClose}>✕</button>
        </div>

        {tab === 'toma' && (
          <div className="flex flex-col gap-2">
            <button type="button" data-testid="studio-undo" className={btn} disabled={!engine.canUndoLastTake()} onClick={() => void undo()}>
              ↶ Deshacer última toma (Ctrl+Z)
            </button>
            <button type="button" data-testid="studio-record-countin" className={btn} disabled={!native} onClick={recordWithCountIn}>
              ● Grabar con cuenta previa
            </button>
            <div className="flex items-center gap-2">
              <button type="button" data-testid="studio-preroll" className={btn} onClick={() => void punchWithPreRoll()}>
                ● Punch con pre-roll
              </button>
              <label>
                <input type="number" min={1} max={20} value={preRoll} className={field}
                  onChange={(e) => setPreRoll(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} /> segundos
              </label>
            </div>
            <p>Ubicá la cinta donde querés empezar a grabar y apretá el botón.</p>
          </div>
        )}

        {tab === 'metronomo' && (
          <div className="flex flex-col gap-2">
            {!native && needsAsio}
            <button type="button" data-testid="studio-metronome-toggle" className={btn} disabled={!native} onClick={() => setMetroOn(!metroOn)}>
              {metroOn ? 'Apagar (T)' : 'Encender (T)'}
            </button>
            <label>Tempo <input type="number" min={30} max={300} value={metro.bpm} className={field}
              onChange={(e) => setMetro({ ...metro, bpm: Number(e.target.value) })} /> BPM</label>
            <label>Tiempos por compás <input type="number" min={1} max={12} value={metro.beatsPerBar} className={field}
              onChange={(e) => setMetro({ ...metro, beatsPerBar: Number(e.target.value) })} /></label>
            <label>Cuenta previa <input type="number" min={0} max={16} value={metro.countIn} className={field}
              onChange={(e) => setMetro({ ...metro, countIn: Number(e.target.value) })} /> tiempos</label>
            <label className="flex items-center gap-2">Volumen <input type="range" min={0} max={1} step={0.05} value={metro.level}
              onChange={(e) => setMetro({ ...metro, level: Number(e.target.value) })} /></label>
            <p>Suena mientras la cinta anda. Va solo a la salida: no se graba.</p>
          </div>
        )}

        {tab === 'afinador' && (
          <div className="flex flex-col gap-2 items-center">
            {!native && needsAsio}
            <label>Entrada <select value={tunerInput} className="border rounded-sm bg-transparent" onChange={(e) => setTunerInput(Number(e.target.value))}>
              {[0, 1, 2, 3].map((i) => <option key={i} value={i}>{i + 1}</option>)}
            </select></label>
            <div data-testid="studio-tuner-note" className="text-[44px] font-bold leading-none">
              {pitch ? `${pitch.name}${pitch.octave}` : '—'}
            </div>
            <div className="relative w-full h-3 border rounded-sm">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-current" />
              {pitch && (
                <div className="absolute top-0 bottom-0 w-2 -ml-1" style={{
                  left: `${50 + pitch.cents}%`,
                  background: Math.abs(pitch.cents) <= 5 ? '#22c55e' : 'var(--case-danger)',
                }} />
              )}
            </div>
            <div>{pitch ? `${pitch.hz.toFixed(1)} Hz · ${pitch.cents > 0 ? '+' : ''}${pitch.cents} cents` : 'Tocá una cuerda (La = 440 Hz)'}</div>
          </div>
        )}

        {tab === 'marcas' && (
          <div className="flex flex-col gap-2">
            <button type="button" data-testid="studio-add-marker" className={btn} onClick={addMarker}>
              + Marca en la posición actual (M)
            </button>
            {markers.map((marker, i) => (
              <div key={i} className="flex items-center gap-1">
                <input className="border rounded-sm px-1 bg-transparent flex-1 min-w-0" value={marker.name}
                  onChange={(e) => setMarkers(markers.map((m, j) => (j === i ? { ...m, name: e.target.value } : m)))} />
                <span>{clock(marker.meters / speed)}</span>
                <button type="button" className={btn} onClick={() => goTo(marker.meters)}>Ir</button>
                <button type="button" className={btn} onClick={() => setMarkers(markers.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
            {markers.length >= 2 && (
              <div className="flex flex-wrap items-center gap-1">
                Repetir de
                <select className="border rounded-sm bg-transparent" value={loopFrom} onChange={(e) => setLoopFrom(Number(e.target.value))}>
                  {markers.map((m, i) => <option key={i} value={i}>{m.name}</option>)}
                </select>
                a
                <select className="border rounded-sm bg-transparent" value={loopTo} onChange={(e) => setLoopTo(Number(e.target.value))}>
                  {markers.map((m, i) => <option key={i} value={i}>{m.name}</option>)}
                </select>
                <button type="button" data-testid="studio-loop" className={btn} onClick={repeatBetween}>Repetir</button>
                <button type="button" className={btn} onClick={() => { engine.setLoopEnabled(false); setMessage('Repetición apagada.'); onChanged(); }}>Parar</button>
              </div>
            )}
          </div>
        )}

        {tab === 'ayuda' && (
          <div data-testid="studio-help" className="flex flex-col gap-2">
            <table>
              <tbody>
                {SHORTCUTS.map(([key, what]) => (
                  <tr key={key}><td className="font-bold pr-2 whitespace-nowrap">{key}</td><td>{what}</td></tr>
                ))}
              </tbody>
            </table>
            {MANUAL.map(([title, body]) => (
              <section key={title}>
                <h3 className="font-bold">{title}</h3>
                <p>{body}</p>
              </section>
            ))}
          </div>
        )}

        {message && <p data-testid="studio-message" className="mt-2 font-bold">{message}</p>}
      </div>
    </>
  );
};
