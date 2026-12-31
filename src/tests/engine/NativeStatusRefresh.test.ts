import { describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';

describe('avisos de estado de la placa', () => {
  it('solo refresca la pantalla cuando cambia algo más que los contadores', () => {
    let emit: (status: any) => void = () => {};
    const status = { connected: true, state: 'running', activeBackend: 'native-asio', bufferFrames: 256, underruns: 0 };
    (globalThis as any).__CASE_NATIVE_AUDIO_BRIDGE__ = {
      isConnected: () => true,
      getStatus: () => status,
      onStatusChange: (cb: (s: any) => void) => { emit = cb; return () => {}; },
      onDspOutbound: () => () => {},
      sendDspMessage: () => {},
      getCapabilities: () => null,
      configureAndStart: async () => ({ ok: true, status }),
      stopStream: async () => status,
    };
    const onUpdate = vi.fn();
    const engine = new AudioEngine(onUpdate, { machineId: 'teac-144', sampleRate: 44100 });
    try {
      (engine as any).bindNativeBridgeListenersIfAvailable();
      onUpdate.mockClear();
      for (let i = 0; i < 20; i++) emit({ ...status, underruns: i, callbackAvgUs: i });
      expect(onUpdate).toHaveBeenCalledTimes(1);
      emit({ ...status, bufferFrames: 128 });
      expect(onUpdate).toHaveBeenCalledTimes(2);
    } finally {
      engine.dispose();
      delete (globalThis as any).__CASE_NATIVE_AUDIO_BRIDGE__;
    }
  });
});
