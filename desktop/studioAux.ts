import { Metronome } from '../src/engine/Metronome';

/** Herramientas de estudio del hilo de audio: metrónomo y toma de señal para el afinador. */
export function createStudioAux(
  sampleRate: number,
  post: (message: { type: 'studioInput'; samples: Float32Array; sampleRate: number }) => void
) {
  const metronome = new Metronome();
  const window = new Float32Array(4096);
  let filled = 0;
  let skip = 0;
  let tunerInput: number | null = null;

  return {
    handle(message: any): boolean {
      if (message?.type === 'studioMetronome') {
        metronome.configure(message.settings ?? {});
        if (message.countInBeats) metronome.startCountIn(message.countInBeats);
        return true;
      }
      if (message?.type === 'studioTuner') {
        tunerInput = typeof message.input === 'number' ? message.input : null;
        filled = 0;
        skip = 0;
        return true;
      }
      return false;
    },
    process(
      inputs: Float32Array[],
      left: Float32Array,
      right: Float32Array,
      frames: number,
      tapeSeconds: () => number | null
    ): void {
      const input = tunerInput === null ? undefined : inputs[tunerInput];
      if (input) {
        if (skip > 0) {
          skip -= frames;
        } else {
          const n = Math.min(frames, window.length - filled);
          window.set(input.subarray(0, n), filled);
          filled += n;
          if (filled === window.length) {
            post({ type: 'studioInput', samples: window.slice(), sampleRate });
            filled = 0;
            skip = Math.floor(sampleRate * 0.05);
          }
        }
      }
      if (metronome.isActive()) metronome.process(left, right, frames, sampleRate, tapeSeconds());
    },
  };
}
