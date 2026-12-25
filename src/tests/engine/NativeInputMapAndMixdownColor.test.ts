import { describe, expect, it } from 'vitest';
import { SparseTapeMedium, createCassetteState } from '../../cassette/Cassette';
import { createColoredTapeForMixdown } from '../../engine/teacMixdownColor';
import { WorkletProcessorCore } from '../../engine/WorkletProcessorCore';
import { createMachineTapePrintChannel } from '../../machines/MachineTapeContract';
import { TEAC_144_HARDWARE_CONFIG as cfg } from '../../machines/teac144/Teac144Config';

const tone = (n: number) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 48000));

describe('mapa de entradas ASIO', () => {
  it('entrega a cada canal la entrada física elegida', () => {
    const core = new WorkletProcessorCore(48000, () => {});
    const inputs = [0, 1, 2, 3, 4, 5].map((n) => Float32Array.of(n));
    core.handleMessage({ type: 'nativeInputMap', map: [0, 0, 1, 0] });
    const mapped = (core as any).applyNativeInputMap(inputs);
    expect(mapped.slice(0, 4).map((b: Float32Array) => b[0])).toEqual([0, 0, 1, 0]);
  });
});

describe('color del TEAC 144', () => {
  const profile = { formulationId: 'tdk-sa' as const, biasOffset: 0.5 };
  const run = (color: boolean) => {
    const src = tone(4800);
    const dst = new Float32Array(4800);
    createMachineTapePrintChannel(48000, cfg, 0, profile, color).processBlockWithEncoder(src, dst, 4800, null, 1);
    return { src, dst };
  };

  it('no altera la señal en tiempo real', () => {
    const { src, dst } = run(false);
    expect(dst).toEqual(src);
  });

  it('colorea una copia para el mixdown y deja intacta la cinta', () => {
    const tape = new SparseTapeMedium(10, 1, 48000, 4);
    tape.writeBlock(0, 0, tone(4800));
    const colored = createColoredTapeForMixdown(tape, cfg, createCassetteState({ id: 't', label: 't', hardwareConfig: cfg }));
    const original = new Float32Array(4800);
    const printed = new Float32Array(4800);
    tape.readBlock(0, 0, original);
    colored.readBlock(0, 0, printed);
    expect(original).toEqual(tone(4800));
    expect(printed).not.toEqual(original);
    expect(colored.totalSamplesPerTrack).toBe(tape.totalSamplesPerTrack);
  });
});
