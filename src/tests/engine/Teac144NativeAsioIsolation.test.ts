import { describe, expect, it, vi } from 'vitest';
import { AudioEngine, type MediaDevicesLike } from '../../engine/AudioEngine';
import type {
  CaseNativeAudioBridgeGlobal,
  NativeAudioEngineStatus,
} from '../../audio/AudioBackendManager';

function createNativeIsolationHarness() {
  const basicNode = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const fakeCtx = {
    sampleRate: 44100,
    state: 'running' as AudioContextState,
    destination: basicNode(),
    audioWorklet: { addModule: vi.fn(async () => {}) },
    resume: vi.fn(async () => {
      fakeCtx.state = 'running';
    }),
    suspend: vi.fn(async () => {
      fakeCtx.state = 'suspended';
    }),
    close: vi.fn(async () => {}),
    createChannelMerger: vi.fn(() => basicNode()),
    createGain: vi.fn(() => ({ ...basicNode(), gain: { value: 1 } })),
    createChannelSplitter: vi.fn(() => ({ ...basicNode(), channelInterpretation: 'discrete' })),
    createMediaStreamSource: vi.fn(() => ({ ...basicNode(), channelCount: 2 })),
    createScriptProcessor: vi.fn(() => ({ ...basicNode(), onaudioprocess: null })),
  };
  const createWorkletNode = vi.fn(() => ({
    port: { onmessage: null as ((event: MessageEvent) => void) | null, postMessage: vi.fn() },
    onprocessorerror: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
  }) as unknown as AudioWorkletNode);
  const mediaDevices: MediaDevicesLike = {
    enumerateDevices: vi.fn(async (): Promise<MediaDeviceInfo[]> => [
      {
        deviceId: 'default',
        groupId: 'audiobox-go-group',
        kind: 'audioinput',
        label: 'Predeterminada - PreSonus AudioBox GO',
        toJSON: () => ({}),
      },
      {
        deviceId: 'audiobox-go-usb',
        groupId: 'audiobox-go-group',
        kind: 'audioinput',
        label: 'PreSonus AudioBox GO (2-In / 2-Out)',
        toJSON: () => ({}),
      },
    ]),
    getUserMedia: vi.fn(async () => {
      throw new Error('Web Audio no debe abrir una captura paralela mientras ASIO está activo.');
    }),
  };
  return {
    fakeCtx: fakeCtx as unknown as AudioContext,
    createAudioContext: () => fakeCtx as unknown as AudioContext,
    createWorkletNode,
    mediaDevices,
  };
}

function createNativeBridge(): CaseNativeAudioBridgeGlobal {
  const stopped: NativeAudioEngineStatus = {
    connected: true,
    hostProcessRunning: true,
    platform: 'windows',
    buildPlatformSupported: true,
    asioSdkCompiled: true,
    state: 'stopped',
    selectionMode: 'auto',
    activeBackend: 'web-audioworklet',
    deviceId: null,
    deviceName: null,
    driverName: null,
    sampleRateHz: 44100,
    bufferFrames: 256,
    exclusiveMode: false,
    synchronizedAdcDacCallback: false,
    reportedInputLatencyMs: null,
    reportedOutputLatencyMs: null,
    callbackAvgUs: 0,
    callbackMaxUs: 0,
    cpuLoadPercent: 0,
    underruns: 0,
    overruns: 0,
    xrunRecoveryCount: 0,
    deviceDisconnectCount: 0,
    dspSynced: false,
    lastError: null,
  };
  let current = { ...stopped };
  return {
    isConnected: () => true,
    getStatus: () => ({ ...current }),
    getCapabilities: () => ({
      backend: 'native-asio-bridge',
      driverName: 'PreSonus AudioBox ASIO',
      deviceName: 'PreSonus AudioBox GO',
      deviceId: 'asio:audiobox-go',
      sampleRateHz: 44100,
      bufferFrames: 256,
      exclusiveMode: true,
      synchronizedAdcDacCallback: true,
      reportedInputLatencyMs: 5.8,
      reportedOutputLatencyMs: 5.8,
    }),
    configureAndStart: async (params) => {
      current = {
        ...stopped,
        state: 'running',
        selectionMode: params.backendPreference ?? 'native-asio-bridge',
        activeBackend: 'native-asio-bridge',
        deviceId: 'asio:audiobox-go',
        deviceName: 'PreSonus AudioBox GO',
        driverName: 'PreSonus AudioBox ASIO',
        sampleRateHz: params.sampleRateHz,
        bufferFrames: params.preferredBufferFrames,
        exclusiveMode: true,
        synchronizedAdcDacCallback: true,
        reportedInputLatencyMs: 5.8,
        reportedOutputLatencyMs: 5.8,
      };
      return { ok: true, status: { ...current } };
    },
    stopStream: async () => {
      current = { ...stopped };
      return { ...current };
    },
    sendDspMessage: () => {},
    onDspOutbound: () => () => {},
    onStatusChange: () => () => {},
  };
}

describe('TEAC 144 native ASIO input isolation', () => {
  it('does not resume Web Audio or open getUserMedia when assigning and arming tracks 1 and 2', async () => {
    const harness = createNativeIsolationHarness();
    const bridge = createNativeBridge();
    (globalThis as { __CASE_NATIVE_AUDIO_BRIDGE__?: CaseNativeAudioBridgeGlobal })
      .__CASE_NATIVE_AUDIO_BRIDGE__ = bridge;
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      sampleRate: 44100,
      createAudioContext: harness.createAudioContext,
      createWorkletNode: harness.createWorkletNode,
      workletModuleUrl: '/mock/teac144-native-asio-isolation.js',
      mediaDevices: harness.mediaDevices,
    });

    try {
      await engine.ensureAudioContext();
      await engine.refreshAudioInputDevices();
      const started = await engine.configureNativeAudioBackend({
        backendPreference: 'native-asio-bridge',
        sampleRateHz: 44100,
        preferredBufferFrames: 256,
        channelCount: 2,
      });
      expect(started.ok).toBe(true);
      expect(engine.isNativeAudioEngaged()).toBe(true);
      expect(harness.fakeCtx.state).toBe('suspended');

      const track1 = engine.getSnapshot().session.mixer.channels[0];
      engine.updateChannel(0, {
        ...track1,
        inputSelect: 'mic-line',
        audioInputDeviceId: 'audiobox-go-usb',
        audioInputChannel: 1,
        recArmed: true,
      });

      const assigned = await engine.setChannelAudioInput(1, 'audiobox-go-usb', 2);
      expect(assigned.ok).toBe(true);
      const track2 = engine.getSnapshot().session.mixer.channels[1];
      engine.updateChannel(1, {
        ...track2,
        inputSelect: 'mic-line',
        recArmed: true,
      });

      expect(engine.getSnapshot().session.mixer.channels[0].recArmed).toBe(true);
      expect(engine.getSnapshot().session.mixer.channels[1].recArmed).toBe(true);
      expect(harness.mediaDevices.getUserMedia).not.toHaveBeenCalled();
      expect(harness.fakeCtx.resume).not.toHaveBeenCalled();
      expect(harness.fakeCtx.state).toBe('suspended');
    } finally {
      engine.dispose();
      delete (globalThis as { __CASE_NATIVE_AUDIO_BRIDGE__?: CaseNativeAudioBridgeGlobal })
        .__CASE_NATIVE_AUDIO_BRIDGE__;
    }
  });
});
