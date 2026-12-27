import { describe, expect, it } from 'vitest';
import { SparseTapeMedium } from '../../cassette/Cassette';
import { getCassettePhysicalLengthMeters, TEAC_144_CASSETTE_FORMAT } from '../../cassette/CassetteFormat';
import { getDefaultParamsForRoute } from '../../dsp/effects/UniversalProcessorCatalog';
import { CHANNEL_SLOT_EFFECTS, MASTER_FX_EFFECTS } from '../../dsp/effects/teac144SlotMenu';
import { universalProcessorRegistry } from '../../dsp/effects/ProcessorRegistry';
import { Tascam244DspKernel } from '../../dsp/tape/TapeCoreKernel';
import { TransportEngine } from '../../engine/TransportEngine';
import { dspForensicCounters, dspForensicFlags } from '../../engine/ForensicInstrumentation';
import { TEAC_144_CAPABILITIES } from '../../machines/Machine';
import { TEAC_144_HARDWARE_CONFIG } from '../../machines/teac144/Teac144Config';
import { createDefaultUniversalRoutingConfig } from '../../routing/UniversalRoutingEngine';
import { ChannelMixerState } from '../../session/Session';

const SR = 48000;
const N = 256;

const channel = (id: 1 | 2 | 3 | 4): ChannelMixerState => ({
  id, inputSelect: 'tape', trimDb: 0, eqLowMidFreqHz: 100, eqLowMidGainDb: 4,
  eqMidHighFreqHz: 10000, eqMidHighGainDb: -3, auxMode: 'off', auxGain: 0, auxPan: 0,
  fader: 0.8, pan: id % 2 ? -0.5 : 0.5, busLAssign: 'off', busRAssign: 'off',
  busAssignGroup: 'off', tapeCueGain: 0.7, tapeCuePan: 0,
});

function play(effects: string[], level: number, forceSampleBySample: boolean) {
  const length = getCassettePhysicalLengthMeters('C-60', TEAC_144_CASSETTE_FORMAT);
  const tape = new SparseTapeMedium(length, TEAC_144_CASSETTE_FORMAT.nominalSpeedMetersPerSec, SR);
  for (let t = 0; t < 4; t++) {
    for (let i = 0; i < SR; i++) tape.writeSample(t, i, level * Math.sin((2 * Math.PI * (110 * (t + 1)) * i) / SR));
  }
  const transport = new TransportEngine(length, TEAC_144_HARDWARE_CONFIG.transport, TEAC_144_CASSETTE_FORMAT, { hasZeroReturn: false });
  const kernel = new Tascam244DspKernel(SR, tape, transport, TEAC_144_HARDWARE_CONFIG);
  const routing = createDefaultUniversalRoutingConfig(TEAC_144_CAPABILITIES);
  effects.forEach((type, i) => {
    const slot = routing.processorSlots.find((s) => s.id === `slot-ch${i + 1}-access`)!;
    slot.processorType = type;
    slot.bypassed = false;
    slot.params = getDefaultParamsForRoute(type, 'insert');
  });
  kernel.setUniversalRoutingConfig(routing, true);
  for (let ch = 0; ch < 4; ch++) kernel.setChannelState(ch, channel((ch + 1) as 1 | 2 | 3 | 4), true);
  transport.pressPlay();

  const out: number[] = [];
  const outputs: [Float32Array, Float32Array] = [new Float32Array(N), new Float32Array(N)];
  const trackOutputs: [Float32Array, Float32Array, Float32Array, Float32Array] = [
    new Float32Array(N), new Float32Array(N), new Float32Array(N), new Float32Array(N),
  ];
  const silence = new Float32Array(N);
  dspForensicFlags.enabled = true;
  dspForensicCounters.sampleBySampleFallbacks = 0;
  for (let b = 0; b < 120; b++) {
    kernel.processBlock({
      inputs: [silence, silence, silence, silence],
      outputs,
      blockSize: N,
      ...(forceSampleBySample ? { trackOutputs } : {}),
    });
    out.push(...outputs[0], ...outputs[1]);
  }
  dspForensicFlags.enabled = false;
  return { out, fallbacks: dspForensicCounters.sampleBySampleFallbacks };
}

const maxDifference = (a: number[], b: number[]) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
const peak = (a: number[]) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('Slots de efectos del TEAC 144', () => {
  it('todos los efectos del menú existen en el catálogo y admiten su formato', () => {
    for (const type of CHANNEL_SLOT_EFFECTS) expect(universalProcessorRegistry.isCompatibleWithFormat(type, 'mono') && universalProcessorRegistry.has(type)).toBe(true);
    for (const type of MASTER_FX_EFFECTS) expect(universalProcessorRegistry.isCompatibleWithFormat(type, 'stereo') && universalProcessorRegistry.has(type)).toBe(true);
  });

  it.each([0.05, 0.9])('reproducir con efectos suena igual por bloques que muestra a muestra (nivel %s)', (level) => {
    const effects = ['geloso-g257-tube-amp', 'boss-dm2', 'studio-compressor'];
    const fast = play(effects, level, false);
    const slow = play(effects, level, true);
    const dry = play([], level, false);
    expect(peak(fast.out)).toBeGreaterThan(0.001);
    expect(maxDifference(fast.out, dry.out)).toBeGreaterThan(0.001);
    expect(maxDifference(fast.out, slow.out)).toBeLessThan(1e-6);
    // Con nivel bajo no abandona el camino por bloques; con los buses saturando repite el bloque.
    if (level < 0.1) expect(fast.fallbacks).toBe(0);
    else expect(fast.fallbacks).toBeGreaterThan(0);
  });
});
