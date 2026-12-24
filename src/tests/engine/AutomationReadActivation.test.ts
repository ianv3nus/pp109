import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';

function createMockAudioContext(): AudioContext {
  const makeNode = () => ({ connect: () => {}, disconnect: () => {} });
  const ctx = {
    sampleRate: 44100,
    currentTime: 0,
    state: 'running' as AudioContextState,
    destination: makeNode(),
    resume: async () => {},
    close: async () => {},
    createChannelMerger: () => ({ ...makeNode(), channelInterpretation: 'discrete' }),
    createGain: () => ({
      ...makeNode(),
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'discrete',
    }),
    createScriptProcessor: () => ({ ...makeNode(), onaudioprocess: null }),
  };
  return ctx as unknown as AudioContext;
}

describe('TEAC 144 automation activation', () => {
  it('arms READ when selected globally, per channel, or per lane', () => {
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      createAudioContext: createMockAudioContext,
    });

    expect(engine.getSnapshot().automation.enabled).toBe(false);
    engine.setAutomationMode('read');
    expect(engine.getSnapshot().automation.enabled).toBe(true);
    expect(engine.getSnapshot().automation.globalMode).toBe('read');

    engine.setAutomationEnabled(false);
    engine.setAutomationChannelConfig(1, { mode: 'read' });
    expect(engine.getSnapshot().automation.enabled).toBe(true);

    engine.setAutomationEnabled(false);
    engine.setAutomationLaneConfig('ch:1:fader', { mode: 'read' });
    expect(engine.getSnapshot().automation.enabled).toBe(true);

    engine.dispose();
  });
});
