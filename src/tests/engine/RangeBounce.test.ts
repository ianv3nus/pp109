import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';
import { renderRangeMixAsync } from '../../engine/AudioEngineOfflineMixdownService';
import { prepareChannelsForBounce } from '../../session/stereoBounce';

const SR = 44100;
const make = () => new AudioEngine(undefined, { machineId: 'teac-144', sampleRate: SR });
const inner = (e: AudioEngine) => e as any;

/** Graba 3 s de seno de 500 Hz en la pista 1. */
function record(engine: AudioEngine) {
  const tone = Float32Array.from({ length: SR * 3 }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 500 * i) / SR));
  engine.importFloat32ToTrack(0, tone, SR, 'tono', { setInputSelectTape: true });
  return engine.getRecordedExtentMeters()!;
}
const rms = (d: Float32Array) => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
const crossings = (d: Float32Array) => d.reduce((n, v, i) => n + (i > 0 && d[i - 1] < 0 && v >= 0 ? 1 : 0), 0);

describe('Bounce estéreo de un tramo a dos pistas del mismo cassette', () => {
  for (const pitch of [0, -0.07]) {
    it(`graba la mezcla en el punto elegido a la velocidad del pitch ${pitch}`, async () => {
      const engine = make();
      try {
        const { start, end } = record(engine);
        inner(engine).teacTapeColorEnabled = false;
        engine.setPitch(pitch);
        // Con el canal en MIC/LINE la pista grabada igual entra en la mezcla.
        engine.updateChannel(0, { ...engine.getSnapshot().session.mixer.channels[0], inputSelect: 'mic-line', pan: -1 });
        const res = await engine.bounceRangeToStereoPair({
          startMeters: start, endMeters: end, destMeters: end * 2, tracks: [2, 3],
        });
        expect(res.error).toBeUndefined();
        expect(res.pitch).toBeCloseTo(pitch);
        const speed = (end - start) / 3;
        const seconds = (res.endMeters! - res.startMeters!) / speed;
        expect(seconds).toBeGreaterThan(3 / (1 + pitch) - 0.05);
        expect(seconds).toBeLessThan(3 / (1 + pitch) + 1);
        const from = Math.round((res.startMeters! / speed) * SR) + SR;
        const left = engine.readTapeRange(2, from, from + SR);
        const right = engine.readTapeRange(3, from, from + SR);
        expect(rms(left)).toBeGreaterThan(0.003);
        expect(rms(right)).toBeLessThan(rms(left) * 0.1);
        // La altura queda impresa: con -7 % el tono de 500 Hz baja a 465 Hz.
        expect(Math.abs(crossings(left) - 500 * (1 + pitch))).toBeLessThan(6);
        expect(engine.canUndoLastTake()).toBe(true);
        expect((await engine.undoLastTake()).ok).toBe(true);
        expect(rms(engine.readTapeRange(2, from, from + SR))).toBeLessThan(1e-4);
      } finally {
        engine.dispose();
      }
    });
  }

  it('en el mismo tramo no imprime el pitch: queda alineado con las otras pistas', async () => {
    const engine = make();
    try {
      const { start, end } = record(engine);
      inner(engine).teacTapeColorEnabled = false;
      engine.setPitch(-0.07);
      const res = await engine.bounceRangeToStereoPair({ startMeters: start, endMeters: end, destMeters: start, tracks: [2, 3] });
      expect(res.error).toBeUndefined();
      expect(res.samePlace).toBe(true);
      const mixed = engine.readTapeRange(2, SR, SR * 2);
      expect(rms(mixed)).toBeGreaterThan(0.002);
      expect(Math.abs(crossings(mixed) - 500)).toBeLessThan(6);
    } finally {
      engine.dispose();
    }
  });

  it('el bounce mono sigue sin imprimir el pitch', () => {
    const engine = make();
    try {
      record(engine);
      inner(engine).teacTapeColorEnabled = false;
      engine.setPitch(-0.07);
      expect(engine.bounceTracks([0], 3).ok).toBe(true);
      expect(Math.abs(crossings(engine.readTapeRange(3, SR, SR * 2)) - 500)).toBeLessThan(6);
    } finally {
      engine.dispose();
    }
  });

  it('no deja pisar el tramo que se está mezclando ni pasarse de la cinta', async () => {
    const engine = make();
    try {
      const { start, end } = record(engine);
      const base = { startMeters: start, endMeters: end, tracks: [0, 1] as [number, number] };
      expect((await engine.bounceRangeToStereoPair({ ...base, destMeters: end / 2 })).ok).toBe(false);
      expect((await engine.bounceRangeToStereoPair({ ...base, destMeters: 100000 })).ok).toBe(false);
    } finally {
      engine.dispose();
    }
  });
});

describe('Escuchar el bounce estéreo', () => {
  it('con los canales preparados suena al mismo nivel que la mezcla original', async () => {
    const engine = make();
    try {
      const { start, end } = record(engine);
      inner(engine).teacTapeColorEnabled = false;
      const level = async (a: number, b: number) => {
        const r = await renderRangeMixAsync(inner(engine).getOfflineMixdownHost(), a, b);
        return rms(r.left.subarray(SR, SR * 2));
      };
      const original = await level(start, end);
      const res = await engine.bounceRangeToStereoPair({ startMeters: start, endMeters: end, destMeters: end * 2, tracks: [2, 3] });
      prepareChannelsForBounce(engine, [2, 3]);
      const played = await level(res.startMeters!, res.endMeters!);
      const db = 20 * Math.log10(played / original);
      expect(Math.abs(db)).toBeLessThan(2);
    } finally {
      engine.dispose();
    }
  });

  it('el mixdown exportado dura lo que dura escuchado con el pitch actual', () => {
    const engine = make();
    try {
      record(engine);
      engine.setPitch(-0.07);
      const mix = engine.renderStereoMixdown();
      expect(mix.versionRecord.leftChannel.length / SR).toBeGreaterThan(3 / 0.93 - 0.05);
    } finally {
      engine.dispose();
    }
  });
});
