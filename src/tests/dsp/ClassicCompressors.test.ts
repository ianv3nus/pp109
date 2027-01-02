import { describe, expect, it } from 'vitest';
import { Dbx160Dsp, DynaMiteDsp, LevelLocDsp, MxrDualLimiterDsp, type DynaMiteParams } from '../../dsp/effects/ClassicCompressors';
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
    const p = { thresholdDb: -10, ratio: 4, outputDb: 0, voicing: 0 };
    expect(level(new Dbx160Dsp(SR), p, -20)).toBeCloseTo(-20, 0);
    expect(level(new Dbx160Dsp(SR), p, 10)).toBeCloseTo(-5, 0);
  });

  it('Level-Loc: la salida queda casi constante sobre el umbral', () => {
    const p = { inputDb: 0, distance: 1, outputDb: 0, voicing: 0 };
    const a = level(new LevelLocDsp(SR), p, -8);
    const b = level(new LevelLocDsp(SR), p, 12);
    expect(Math.abs(b - a)).toBeLessThan(2);
  });

  it('Level-Loc: cada distancia mueve 6 dB el nivel fijado y no la ganancia bajo el umbral', () => {
    const at = (distance: number, inDb: number) =>
      level(new LevelLocDsp(SR), { inputDb: 0, distance, outputDb: 0, voicing: 0 }, inDb);
    expect(at(0, 10) - at(1, 10)).toBeCloseTo(6, 0);
    expect(at(1, 10) - at(2, 10)).toBeCloseTo(6, 0);
    expect(at(0, -40)).toBeCloseTo(at(2, -40), 1);
  });

  it('Level-Loc Vintage: más cuerpo en 100 Hz y agudos más suaves que Fábrica', () => {
    const gain = (hz: number, voicing: number) => {
      const fx = new LevelLocDsp(SR);
      const out = { left: 0, right: 0 };
      let peak = 0;
      for (let i = 0; i < SR * 2; i++) {
        const x = 0.002 * Math.sin((2 * Math.PI * hz * i) / SR);
        fx.process(x, x, { inputDb: 0, distance: 1, outputDb: 0, voicing }, out);
        if (i > SR) peak = Math.max(peak, Math.abs(out.left));
      }
      return 20 * Math.log10(peak / 0.002);
    };
    const diff = (hz: number) => gain(hz, 1) - gain(hz, 0);
    expect(diff(100)).toBeCloseTo(1.5, 0);
    expect(diff(1000)).toBeCloseTo(0, 0);
    expect(diff(10000)).toBeCloseTo(-2, 0);
  });

  it('Level-Loc: tiempos de la hoja y distorsión dentro del 3 %', () => {
    const p = { inputDb: 0, distance: 1, outputDb: 0, voicing: 0 };
    const fx = new LevelLocDsp(SR);
    const out = { left: 0, right: 0 };
    const cycle: number[] = [];
    const run = (inDb: number, seconds: number) => {
      const n = Math.round(SR * seconds);
      for (let i = 0; i < n; i++) {
        const x = 0.1 * Math.pow(10, inDb / 20) * Math.sin((2 * Math.PI * 1000 * i) / SR);
        fx.process(x, x, p, out);
        if (i >= n - SR / 10) cycle.push(out.left);
      }
    };
    const thd = (y: number[]) => {
      let s = 0;
      let c = 0;
      let power = 0;
      y.forEach((v, i) => {
        s += v * Math.sin((2 * Math.PI * 1000 * i) / SR);
        c += v * Math.cos((2 * Math.PI * 1000 * i) / SR);
        power += v * v;
      });
      const fundamental = (2 * (s * s + c * c)) / (y.length * y.length);
      return Math.sqrt(Math.max(0, power / y.length - fundamental) / fundamental);
    };
    const peak = (y: number[]) => Math.max(...y.map(Math.abs));
    for (const inDb of [-6, 6, 18]) {
      cycle.length = 0;
      run(inDb, 1);
      expect(thd(cycle)).toBeLessThan(0.03);
    }
    // Recuperación: 700 ms después de bajar 20 dB ya está a menos de 2 dB del valor final.
    cycle.length = 0;
    run(-2, 0.8);
    const recovered = peak(cycle);
    cycle.length = 0;
    run(-2, 1);
    expect(20 * Math.log10(peak(cycle) / recovered)).toBeLessThan(2);
  });

  it('Dyna-mite: limita en Limit y atenúa lo bajo en Expand', () => {
    expect(level(new DynaMiteDsp(SR), mite, 6) - level(new DynaMiteDsp(SR), mite, -6)).toBeLessThan(1);
    const expand = { ...mite, mode: 1, detector: 2, outputDb: 0, voicing: 0 };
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

  it('MXR 136: reproduce las curvas de la figura 3 del manual', () => {
    // Figura 3: Output en +10, umbral en -5 (marcas), entrada en dB del panel (0 VU = +4).
    const out = (inMark: number, ratio: number) =>
      level(
        new MxrDualLimiterDsp(SR),
        { inputMarkDb: -5, outputMarkDb: 10, attackMs: 5, releaseMs: 500, ratio, link: 0 },
        inMark - 4
      ) + 4;
    expect(out(-20, 1)).toBeCloseTo(-5, 0);
    expect(out(5, 1)).toBeCloseTo(10, 0);
    expect(out(15, 1)).toBeCloseTo(10, 0);
    expect(out(0, 0)).toBeCloseTo(10, 0);
    expect(out(20, 0)).toBeCloseTo(15, 0);
  });
});
