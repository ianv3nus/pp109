/** Detección de altura (método YIN) para el afinador. */
export function detectPitchHz(samples: Float32Array, sampleRate: number): number | null {
  const size = samples.length >> 1;
  const minLag = Math.floor(sampleRate / 1200);
  const maxLag = Math.min(size - 1, Math.floor(sampleRate / 35));
  let energy = 0;
  for (let i = 0; i < size; i++) energy += samples[i] * samples[i];
  if (energy / size < 1e-5) return null;

  const diff = new Float32Array(maxLag + 1);
  let running = 0;
  let found = -1;
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < size; i++) {
      const d = samples[i] - samples[i + lag];
      sum += d * d;
    }
    running += sum;
    diff[lag] = running > 0 ? (sum * lag) / running : 1;
    if (lag > minLag + 1 && diff[lag - 1] < 0.15 && diff[lag] >= diff[lag - 1]) {
      found = lag - 1;
      break;
    }
  }
  if (found < 0) return null;
  const a = diff[found - 1];
  const b = diff[found];
  const c = diff[found + 1];
  const denom = a - 2 * b + c;
  const offset = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return sampleRate / (found + offset);
}

const NAMES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

export function noteFromHz(hz: number, a4 = 440): { name: string; octave: number; cents: number } {
  const midi = 69 + 12 * Math.log2(hz / a4);
  const nearest = Math.round(midi);
  return {
    name: NAMES[((nearest % 12) + 12) % 12],
    octave: Math.floor(nearest / 12) - 1,
    cents: Math.round((midi - nearest) * 100),
  };
}
