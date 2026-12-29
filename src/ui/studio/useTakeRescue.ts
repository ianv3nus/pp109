import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../../engine/AudioEngine';

export interface RescueEntry {
  id: string;
  trackIndex: number;
  startSample: number;
  sampleRate: number;
  projectName: string;
  savedAtIso: string;
  samples: number;
}

interface StudioBridge {
  rescueWrite: (meta: Omit<RescueEntry, 'samples'>, offset: number, data: Float32Array) => Promise<void>;
  rescueList: () => Promise<RescueEntry[]>;
  rescueRead: (id: string) => Promise<Float32Array | null>;
  rescueRemove: (ids: string[]) => Promise<void>;
  setRecording: (recording: boolean) => void;
}

export const studioBridge = (): StudioBridge | undefined =>
  (window as unknown as { teac144Desktop?: { studio?: StudioBridge } }).teac144Desktop?.studio;

/**
 * Copia a disco lo grabado mientras se graba (cada 2 s, sin tocar el hilo de audio)
 * y lo borra cuando el proyecto queda guardado.
 */
export function useTakeRescue(engine: AudioEngine, projectName: string) {
  const [pending, setPending] = useState<RescueEntry[]>([]);
  const projectRef = useRef(projectName);
  projectRef.current = projectName;
  const live = useRef(new Map<number, { id: string; startSample: number; saved: number }>());
  const sessionIds = useRef(new Set<string>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const write = useCallback(
    (trackIndex: number, startSample: number, data: Float32Array, final: boolean) => {
      const bridge = studioBridge();
      if (!bridge || data.length === 0) return;
      let entry = live.current.get(trackIndex);
      if (!entry || startSample < entry.startSample) {
        entry = {
          id: entry?.id ?? `toma-${Date.now()}-${trackIndex}-${Math.random().toString(36).slice(2, 6)}`,
          startSample,
          saved: startSample,
        };
        live.current.set(trackIndex, entry);
      }
      entry.saved = startSample + data.length;
      sessionIds.current.add(entry.id);
      const meta = {
        id: entry.id,
        trackIndex,
        startSample: entry.startSample,
        sampleRate: engine.getSnapshot().session.sampleRate,
        projectName: projectRef.current,
        savedAtIso: new Date().toISOString(),
      };
      const offset = startSample - entry.startSample;
      chain.current = chain.current.then(() => bridge.rescueWrite(meta, offset, data)).catch(() => {});
      if (final) live.current.delete(trackIndex);
    },
    [engine]
  );

  useEffect(() => {
    const bridge = studioBridge();
    if (!bridge) return;
    void bridge.rescueList().then(setPending).catch(() => {});
    engine.onRawTake = (track, start, data) => write(track, start, data, true);
    let wasRecording = false;
    let ticks = 0;
    const timer = window.setInterval(() => {
      const take = engine.getLiveTake();
      if (Boolean(take) !== wasRecording) {
        wasRecording = Boolean(take);
        bridge.setRecording(wasRecording);
        ticks = 0;
      }
      ticks += 1;
      if (!take || ticks % 2 !== 0) return;
      // Medio segundo de margen: el audio llega del motor con algo de atraso.
      const to = take.endSample - Math.floor(take.sampleRate / 2);
      for (const track of take.tracks) {
        const known = live.current.get(track);
        const from = known && known.startSample === take.startSample ? known.saved : take.startSample;
        if (to > from) {
          if (known && known.startSample !== take.startSample) live.current.delete(track);
          write(track, from, engine.readTapeRange(track, from, to), false);
        }
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      engine.onRawTake = null;
    };
  }, [engine, write]);

  /** El proyecto quedó guardado en disco: el respaldo de esta sesión ya no hace falta. */
  const markSaved = useCallback(() => {
    const ids = [...sessionIds.current];
    if (ids.length === 0 || engine.getLiveTake()) return;
    sessionIds.current.clear();
    chain.current = chain.current.then(() => studioBridge()?.rescueRemove(ids)).catch(() => {});
  }, [engine]);

  const recover = useCallback(
    async (entry: RescueEntry): Promise<string | null> => {
      const bridge = studioBridge();
      const data = await bridge?.rescueRead(entry.id);
      if (!bridge || !data) return 'No se pudo leer el respaldo.';
      if (entry.sampleRate !== engine.getSnapshot().session.sampleRate) {
        return `La toma es de ${entry.sampleRate / 1000} kHz: abrí una sesión con esa frecuencia.`;
      }
      // La toma recuperada reutiliza su mismo respaldo: no se duplica en la lista.
      live.current.set(entry.trackIndex, { id: entry.id, startSample: entry.startSample, saved: entry.startSample });
      const result = await engine.restoreRescuedTake(entry.trackIndex, entry.startSample, data);
      if (!result.ok) return result.errorMessage ?? 'No se pudo recuperar la toma.';
      // Se borra recién cuando el proyecto se guarde.
      sessionIds.current.add(entry.id);
      setPending((list) => list.filter((item) => item.id !== entry.id));
      return null;
    },
    [engine]
  );

  const discard = useCallback((entries: RescueEntry[]) => {
    void studioBridge()?.rescueRemove(entries.map((e) => e.id));
    setPending((list) => list.filter((item) => !entries.some((e) => e.id === item.id)));
  }, []);

  return { pending, recover, discard, markSaved };
}
