import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioEngine } from '../../engine/AudioEngine';
import type { ChannelMixerState } from '../../session/Session';

export const armedChannels = (channels: readonly ChannelMixerState[]): number[] =>
  channels
    .map((ch, i) => ({ ch, i }))
    .filter(({ ch }) => ch.recArmed !== false && ch.inputSelect !== 'off' && (ch.busLAssign !== 'off' || ch.busRAssign !== 'off'))
    .map(({ i }) => i);

/**
 * Punch con pre-roll: retrocede, reproduce y entra a grabar en el punto marcado.
 * Durante el pre-roll los canales armados escuchan la cinta y vuelven a su entrada al entrar.
 */
export function usePreRollPunch(engine: AudioEngine, onChanged: () => void) {
  const [status, setStatus] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const borrowed = useRef<Array<{ index: number; input: ChannelMixerState['inputSelect'] }>>([]);

  const restoreInputs = useCallback(() => {
    for (const { index, input } of borrowed.current) {
      const current = engine.getSnapshot().session.mixer.channels[index];
      if (current) engine.updateChannel(index, { ...current, inputSelect: input });
    }
    borrowed.current = [];
  }, [engine]);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    restoreInputs();
  }, [restoreInputs]);
  useEffect(() => cancel, [cancel]);

  const start = useCallback(
    async (seconds: number) => {
      cancel();
      const channels = engine.getSnapshot().session.mixer.channels;
      const armed = armedChannels(channels);
      if (armed.length === 0) {
        setStatus('Armá primero una pista: botón L → P1 (o P2, P3, P4) debajo del paneo.');
        return;
      }
      const onTape = armed.find((i) => channels[i].inputSelect === 'tape');
      if (onTape !== undefined) {
        setStatus(`El canal ${onTape + 1} está en TAPE: elegí MIC/LINE para grabar tu señal.`);
        return;
      }
      const { meters, speedMps } = engine.getStudioTransport();
      if (meters <= 0.01) {
        setStatus('Ubicá la cinta donde querés empezar a grabar (no al principio).');
        return;
      }
      engine.stop();
      engine.seekToMeters(Math.max(0, meters - seconds * speedMps));
      borrowed.current = armed.map((index) => ({ index, input: channels[index].inputSelect }));
      for (const index of armed) engine.updateChannel(index, { ...channels[index], inputSelect: 'tape' });
      await engine.play();
      onChanged();
      setStatus('Pre-roll: escuchá la cinta y preparate…');
      timer.current = window.setInterval(() => {
        const now = engine.getStudioTransport();
        if (now.state !== 'PLAY') {
          cancel();
          setStatus('Punch cancelado.');
          onChanged();
        } else if (now.meters >= meters) {
          cancel();
          void engine.togglePunchInOut().then((result) => {
            setStatus(result.ok ? 'GRABANDO. Apretá P para salir.' : (result.errorMessage ?? 'No se pudo entrar a grabar.'));
            onChanged();
          });
        }
      }, 4);
    },
    [engine, cancel, onChanged]
  );

  return { status, setStatus, start, cancel };
}
