import { describe, expect, it } from 'vitest';
import { Dbx160Dsp, DynaMiteDsp, LevelLocDsp, type DynaMiteParams } from '../../dsp/effects/ClassicCompressors';
import { isEffectOfferedInSlot } from '../../dsp/effects/teac144SlotMenu';
import { getDefaultParamsForProcessor, UniversalDspProcessorInstance } from '../../dsp/effects/UniversalProcessorCatalog';

const SR = 48000;
type Dsp = { process: (l: number, r: number, p: any, out: { left: number; right: number }) => void };

/** Nivel de salida en régimen (dB, 0 = 0 VU) para un seno de 1 kHz a `inDb`. */
function level(dsp: Dsp, params: object, inDb: number): number {
  const out = { left: 0, right: 0 };
  let peak = 0;
  for (let i = 0; i < SR * 2; i++) {
    const x = 0.1 * Math.pow(10, inDb / 20) * Math.sin((2 * Math.PI * 1000 * i) / SR);
    dsp.process(x, x, params, out);
    if (i > SR * 1.9) peak = Math.max(peak, Math.abs(out.left));
  }
  return 20 * Math.log10(peak / 0.1);
}

const mite: DynaMiteParams = {
  mode: 0, detector: 1, source: 0, thresholdDb: -12, releaseSec: 0.25, rangeDb: 60, outputDb: -12,
};

describe('Compresores clásicos', () => {
  it('dbx 160: 4:1 sobre el umbral y sin cambios por debajo', () => {
    const p = { thresholdDb: -10, ratio: 4, outputDb: 0 };
    expect(level(new Dbx160Dsp(SR), p, -20)).toBeCloseTo(-20, 0);
    expect(level(new Dbx160Dsp(SR), p, 10)).toBeCloseTo(-5, 0);
  });

  it('Level-Loc: la salida queda casi constante sobre el umbral', () => {
    const p = { inputDb: 0, distance: 1, outputDb: 0 };
    const a = level(new LevelLocDsp(SR), p, -8);
    const b = level(new LevelLocDsp(SR), p, 12);
    expect(Math.abs(b - a)).toBeLessThan(2);
  });

  it('Level-Loc: cada distancia mueve 6 dB el nivel fijado y no la ganancia bajo el umbral', () => {
    const at = (distance: number, inDb: number) =>
      level(new LevelLocDsp(SR), { inputDb: 0, distance, outputDb: 0 }, inDb);
    expect(at(0, 10) - at(1, 10)).toBeCloseTo(6, 0);
    expect(at(1, 10) - at(2, 10)).toBeCloseTo(6, 0);
    expect(at(0, -40)).toBeCloseTo(at(2, -40), 1);
  });

  it('Dyna-mite: limita en Limit y atenúa lo bajo en Expand', () => {
    expect(level(new DynaMiteDsp(SR), mite, 6) - level(new DynaMiteDsp(SR), mite, -6)).toBeLessThan(1);
    const expand = { ...mite, mode: 1, detector: 2, outputDb: 0 };
    expect(level(new DynaMiteDsp(SR), expand, 0)).toBeCloseTo(0, 0);
    expect(level(new DynaMiteDsp(SR), expand, -30)).toBeLessThan(-80);
  });

  it('cada uno está donde corresponde y procesa desde el catálogo', () => {
    const channelOnly = ['dbx-160', 'be-cle-500'] as const;
    const masterOnly = ['dbx-166', 'mxr-dual-limiter'] as const;
    const both = ['shure-level-loc', 'valley-dynamite'] as const;
    for (const type of [...channelOnly, ...masterOnly, ...both]) {
      expect(isEffectOfferedInSlot('slot-ch1-access', type)).toBe(!masterOnly.includes(type as any));
      expect(isEffectOfferedInSlot('slot-master-eq', type)).toBe(!channelOnly.includes(type as any));
      const fx = new UniversalDspProcessorInstance(SR);
      fx.configure(type, getDefaultParamsForProcessor(type), false, true);
      let energy = 0;
      for (let i = 0; i < 4800; i++) {
        const x = 0.1 * Math.sin((2 * Math.PI * 1000 * i) / SR);
        const out = { left: 0, right: 0 };
        fx.processStereo(x, x, out);
        expect(Number.isFinite(out.left)).toBe(true);
        energy += Math.abs(out.left);
      }
      expect(energy).toBeGreaterThan(10);
    }
  });
});
