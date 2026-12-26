import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';

describe('duración del cassette TEAC 144', () => {
  it('pasa de C-60 a C-90 conservando las tomas y no deja acortar si se perderían', () => {
    const engine = new AudioEngine(undefined, { machineId: 'teac-144', sampleRate: 44100 });
    try {
      const take = Float32Array.from({ length: 4410 }, (_, i) => 0.2 * Math.sin(i / 9));
      (engine as any).tape.writeBlock(0, 1000, take);
      expect(engine.setCassetteLength('C-90')).toEqual({ ok: true });
      expect(engine.getSnapshot().cassette.totalLengthMeters).toBeCloseTo(128.5875, 3);
      const copy = new Float32Array(4410);
      (engine as any).tape.readBlock(0, 1000, copy);
      expect(copy).toEqual(take);

      engine.getSnapshot().session.tracks[0].recordings.push({ startPosition: 90, endPosition: 100 } as any);
      expect(engine.setCassetteLength('C-60').ok).toBe(false);
      expect(engine.getSnapshot().cassette.lengthCode).toBe('C-90');
    } finally {
      engine.dispose();
    }
  });
});
