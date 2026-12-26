import { describe, expect, it, vi } from 'vitest';
import { AudioEngine, type MediaDevicesLike } from '../../engine/AudioEngine';
import type {
  CaseNativeAudioBridgeGlobal,
  NativeAudioEngineStatus,
} from '../../audio/AudioBackendManager';
import { WorkletProcessorCore } from '../../engine/WorkletProcessorCore';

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


/** Puente de prueba que hace de worker ASIO: entrega los mensajes a un núcleo DSP real. */
function createLoopedBridge() {
  let listener: (msg: any) => void = () => {};
  const core = new WorkletProcessorCore(44100, (msg) => listener(structuredClone(msg)), undefined, 'teac-144', { projectSampleRate: 44100 });
  const maps: number[][] = [];
  const bridge: any = {
    ...createNativeBridge(),
    enumerateDevices: async () => [
      {
        id: 'asio:audiobox-go', name: 'AudioBox ASIO Driver', driverName: 'AudioBox ASIO Driver',
        manufacturerHint: 'PreSonus', available: true, isDefault: false,
        maxInputChannels: 2, maxOutputChannels: 2,
      },
    ],
    sendDspMessage: (msg: any) => {
      if (msg.type === 'nativeInputMap') maps.push(msg.map);
      core.handleMessage(structuredClone(msg));
    },
    onDspOutbound: (cb: (msg: any) => void) => {
      listener = cb;
      return () => {};
    },
  };
  return { core, bridge, maps };
}

describe('TEAC 144 con ASIO: conectar, asignar y grabar', () => {
  it('graba la entrada 1 en dos pistas cuando ambos canales la eligen', async () => {
    const harness = createNativeIsolationHarness();
    const { core, bridge, maps } = createLoopedBridge();
    (globalThis as any).__CASE_NATIVE_AUDIO_BRIDGE__ = bridge;
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      sampleRate: 44100,
      createAudioContext: harness.createAudioContext,
      createWorkletNode: harness.createWorkletNode,
      workletModuleUrl: '/mock/teac144.js',
      mediaDevices: harness.mediaDevices,
    });
    // Como en la aplicación real: al conectar la placa la app ya va por otra época de cinta
    // y el worker ya recibió mensajes, así que conserva su cinta en vez de reiniciarla.
    core.handleMessage({ type: 'eraseTrackRange', trackIndex: 0, startSample: 0, endSample: 1 });
    (engine as any).workletTapeEpoch.primary = 3;
    try {
      const connected = await engine.connectMicrophone();
      expect(connected.ok).toBe(true);
      expect(engine.isNativeAudioEngaged()).toBe(true);
      expect(harness.mediaDevices.getUserMedia).not.toHaveBeenCalled();

      for (const i of [0, 1]) {
        const ch = engine.getSnapshot().session.mixer.channels[i];
        engine.updateChannel(i, {
          ...ch,
          inputSelect: 'mic-line',
          audioInputChannel: 1,
          recArmed: true,
          busLAssign: i === 0 ? 1 : 'off',
          busRAssign: i === 1 ? 2 : 'off',
          panBalance: i === 0 ? -1 : 1,
        } as any);
      }
      expect((await engine.setChannelAudioInput(1, 'default', 1)).ok).toBe(true);
      expect(maps.at(-1)?.slice(0, 2)).toEqual([0, 0]);

      const started = await engine.startOrPunchInRecord(true);
      expect(started, JSON.stringify(started)).toMatchObject({ ok: true });
      const signal = Float32Array.from({ length: 256 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * i) / 64));
      const silence = new Float32Array(256);
      const inputs = [signal, silence, silence, silence, silence, silence];
      const l = new Float32Array(256);
      const r = new Float32Array(256);
      for (let b = 0; b < 400; b++) core.process(inputs, l, r, 256);

      const tape = core.getTape();
      for (const track of [0, 1]) {
        const data = new Float32Array(48000);
        tape.readBlock(track, 0, data);
        expect(Math.max(...data.map(Math.abs)), `pista ${track + 1}`).toBeGreaterThan(0.01);
      }
      const dry = new Float32Array(48000);
      tape.readBlock(0, 0, dry);
      engine.stop();
      for (let b = 0; b < 100; b++) core.process(inputs, l, r, 256);
      await new Promise((done) => setTimeout(done, 300));
      for (let b = 0; b < 20; b++) core.process(inputs, l, r, 256);
      // La toma vuelve del worker a la cinta de la aplicación (la que se guarda y se mezcla).
      const appTake = new Float32Array(48000);
      (engine as any).tape.readBlock(0, 0, appTake);
      expect(Math.max(...appTake.map(Math.abs)), 'cinta de la aplicación').toBeGreaterThan(0.01);

      // Color de cabezal y cinta impreso en la toma, y enviado también al motor ASIO.
      await engine.whenTeacColorIdle();
      const printed = new Float32Array(48000);
      (engine as any).tape.readBlock(0, 0, printed);
      const change = printed.reduce((acc, v, i) => acc + Math.abs(v - dry[i]), 0);
      expect(change, 'la toma quedó coloreada').toBeGreaterThan(1);
      expect(Math.max(...printed.map(Math.abs))).toBeGreaterThan(0.01);
      const workerTake = new Float32Array(48000);
      core.getTape().readBlock(0, 0, workerTake);
      const drift = workerTake.reduce((max, v, i) => Math.max(max, Math.abs(v - printed[i])), 0);
      expect(drift, 'motor y aplicación tienen la misma cinta').toBeLessThan(1e-6);
    } finally {
      engine.dispose();
      delete (globalThis as any).__CASE_NATIVE_AUDIO_BRIDGE__;
    }
  });

  it('el DSP que conserva su cinta adopta la época de la aplicación', async () => {
    const harness = createNativeIsolationHarness();
    const out: any[] = [];
    const core = new WorkletProcessorCore(44100, (msg) => out.push(structuredClone(msg)), undefined, 'teac-144', { projectSampleRate: 44100 });
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      sampleRate: 44100,
      createAudioContext: harness.createAudioContext,
      createWorkletNode: harness.createWorkletNode,
      workletModuleUrl: '/mock/teac144.js',
      mediaDevices: harness.mediaDevices,
    });
    try {
      (engine as any).workletTapeEpoch.primary = 3;
      const init = (engine as any).buildInitStateMessage(true, true);
      // El worker ya recibió algo antes, así que no reinicia su cinta al llegar initState.
      core.handleMessage({ type: 'eraseTrackRange', trackIndex: 0, startSample: 0, endSample: 1 });
      core.handleMessage(structuredClone(init));
      core.handleMessage({ type: 'requestTapeSync', requestId: 'r1' });
      expect(out.filter((m) => m.type === 'tapeSync').map((m) => m.tapeEpoch)).toEqual([3]);
    } finally {
      engine.dispose();
    }
  });
});
