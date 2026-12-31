import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';
import { applyMixer, captureMixer, parseMixerFile, serializeMixerFile } from '../../session/mixerClipboard';

const make = () => new AudioEngine(undefined, { machineId: 'teac-144', sampleRate: 44100 });
const mixer = (engine: AudioEngine) => engine.getSnapshot().session.mixer;

describe('Copiar y pegar ajustes del mezclador', () => {
  it('mixer completo: faders, paneos y master pasan a otra sesión', () => {
    const source = make();
    source.updateChannel(2, { ...mixer(source).channels[2], fader: 0.31, pan: -0.5 });
    source.setMasterFader(0.42);
    const copy = captureMixer(source, { kind: 'mixer' });

    const target = make();
    expect(applyMixer(target, copy, { kind: 'mixer' })).toBe(true);
    expect(mixer(target).channels[2].fader).toBeCloseTo(0.31);
    expect(mixer(target).channels[2].pan).toBeCloseTo(-0.5);
    expect(mixer(target).masterFader).toBeCloseTo(0.42);
  });

  it('master: solo toca el master, y no se pega sobre un canal', () => {
    const source = make();
    source.setMasterFader(0.2);
    const copy = captureMixer(source, { kind: 'master' });

    const target = make();
    const before = mixer(target).channels.map((c) => c.fader);
    expect(applyMixer(target, copy, { kind: 'channel', index: 0 })).toBe(false);
    expect(applyMixer(target, copy, { kind: 'master' })).toBe(true);
    expect(mixer(target).masterFader).toBeCloseTo(0.2);
    expect(mixer(target).channels.map((c) => c.fader)).toEqual(before);
  });

  it('canal guardado en archivo: se abre en otro canal con su efecto y sus perillas', () => {
    const source = make();
    source.updateChannel(0, { ...mixer(source).channels[0], fader: 0.27, pan: 0.6, trimDb: 0.8 });
    source.setChannelAccessInsert(0, 'studio-compressor');
    const file = serializeMixerFile(captureMixer(source, { kind: 'channel', index: 0 }));

    const target = make();
    const parsed = parseMixerFile(file)!;
    expect(applyMixer(target, parsed, { kind: 'channel', index: 2 })).toBe(true);
    expect(mixer(target).channels[2].fader).toBeCloseTo(0.27);
    expect(mixer(target).channels[2].pan).toBeCloseTo(0.6);
    expect(mixer(target).channels[2].trimDb).toBeCloseTo(0.8);
    const routing = target.getSnapshot().universalRouting;
    expect(routing.processorSlots.find((s) => s.id === 'slot-ch3-access')?.processorType).toBe('studio-compressor');
    expect(routing.connections.some((c) => c.sourceNodeId.startsWith('ch-3:'))).toBe(true);
    expect(parseMixerFile('{"otra":1}')).toBeNull();
  });
});
