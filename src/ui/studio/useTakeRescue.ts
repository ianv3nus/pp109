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
 * Copia a disco cada toma al terminar de grabarla y la borra cuando el proyecto queda guardado.
 */
export function useTakeRescue(engine: AudioEngine, projectName: string) {
  const [pending, setPending] = useState<RescueEntry[]>([]);
  const projectRef = useRef(projectName);
  projectRef.current = projectName;
  const sessionIds = useRef(new Set<string>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const write = useCallback(
    (trackIndex: number, startSample: number, data: Float32Array) => {
      const bridge = studioBridge();
      if (!bridge || data.length === 0) return;
      const id = `toma-${Date.now()}-${trackIndex}-${Math.random().toString(36).slice(2, 6)}`;
      sessionIds.current.add(id);
      const meta = {
        id,
        trackIndex,
        startSample,
        sampleRate: engine.getSnapshot().session.sampleRate,
        projectName: projectRef.current,
        savedAtIso: new Date().toISOString(),
      };
      chain.current = chain.current.then(() => bridge.rescueWrite(meta, 0, data)).catch(() => {});
    },
    [engine]
  );

  useEffect(() => {
    const bridge = studioBridge();
    if (!bridge) return;
    void bridge.rescueList().then(setPending).catch(() => {});
    engine.onRawTake = write;
    let wasRecording = false;
    const timer = window.setInterval(() => {
      const recording = Boolean(engine.getLiveTake());
      if (recording !== wasRecording) {
        wasRecording = recording;
        bridge.setRecording(recording);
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
