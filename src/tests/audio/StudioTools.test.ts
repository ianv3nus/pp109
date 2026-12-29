import { describe, expect, it } from 'vitest';
import { SparseTapeMedium } from '../../cassette/Cassette';
import { Metronome } from '../../engine/Metronome';
import { detectPitchHz, noteFromHz } from '../../audio/pitchDetect';

describe('herramientas de estudio', () => {
  it('el registro de la cinta deshace escrituras y borrados', () => {
    const tape = new SparseTapeMedium(100, 0.09525, 48000);
    tape.writeBlock(0, 10, new Float32Array([0.5, 0.5]));
    tape.beginJournal();
    tape.writeBlock(0, 10, new Float32Array([0.9, 0.9]));
    tape.writeSample(0, 200000, 0.3);
    tape.eraseRange(0, 0, 20);
    expect(tape.restoreJournal().length).toBeGreaterThan(0);
    expect(tape.readSample(0, 10)).toBeCloseTo(0.5);
    expect(tape.readSample(0, 200000)).toBe(0);
  });

  it('el metrónomo marca un clic por tiempo y calla con la cinta detenida', () => {
    const metronome = new Metronome();
    metronome.configure({ enabled: true, bpm: 120, level: 1 });
    const left = new Float32Array(48000);
    metronome.process(left, new Float32Array(48000), 48000, 48000, 0);
    const audible = (from: number) => left.subarray(from, from + 480).some((v) => Math.abs(v) > 0.1);
    expect([audible(0), audible(12000), audible(24000)]).toEqual([true, false, true]);
    const silent = new Float32Array(48000);
    new Metronome().process(silent, new Float32Array(48000), 48000, 48000, null);
    expect(silent.every((v) => v === 0)).toBe(true);
  });

  it('el afinador reconoce el La y la cuerda Mi grave', () => {
    for (const [hz, name] of [[440, 'La'], [82.41, 'Mi']] as const) {
      const wave = Float32Array.from({ length: 4096 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * hz * i) / 48000));
      const found = detectPitchHz(wave, 48000)!;
      expect(Math.abs(found - hz)).toBeLessThan(0.5);
      expect(noteFromHz(found).name).toBe(name);
    }
  });
});
