import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import {
  ASIO_MAX_INPUT_CHANNELS,
  ASIO_RING_CAPACITY_FRAMES,
  ASIO_STEREO_OUTPUT_CHANNELS,
  SAB_CTRL,
  type AsioWorkerCommand,
  type AsioWorkerEvent,
  type AsioWorkerInitData,
  type AsioWorkerStats,
} from './asioSharedLayout';
import { AsioDiagnosticLogger, type AsioDiagnosticLogInfo } from './asioDiagnosticLogger';
import {
  estimateMessageBytes,
  type ForensicAsioNativeSnapshot,
  type ForensicWorkerSnapshot,
} from '../src/engine/ForensicInstrumentation';
import { collectTransferableBuffersFromMessage } from '../src/engine/workletTransfer';

export interface AsioHostInfo {
  platform: 'windows' | 'macos' | 'linux' | 'unknown';
  arch: string;
  buildPlatformSupported: boolean;
  asioSdkCompiled: boolean;
  unavailableReason: string | null;
  candidateBufferSizes: number[];
}

export interface AsioNativeAddon {
  getHostInfo(): AsioHostInfo;
  enumerateDrivers(): Promise<Array<Record<string, unknown>>>;
  attachSharedBuffers(
    ctrlView: Int32Array,
    captureView: Float32Array,
    renderView: Float32Array,
    inputChannels: number,
    outputChannels: number,
    capacityFrames: number
  ): boolean;
  start(config: {
    deviceId?: string;
    sampleRateHz: number;
    preferredBufferFrames: number;
    channelCount?: number;
  }): Promise<{
    ok: boolean;
    error?: string;
    status: Record<string, unknown>;
    capabilities?: Record<string, unknown>;
  }>;
  stop(): Promise<{ ok: boolean; error?: string; status: Record<string, unknown> }>;
  recover(): Promise<{
    ok: boolean;
    error?: string;
    status: Record<string, unknown>;
    capabilities?: Record<string, unknown>;
  }>;
  openControlPanel(): Promise<{ ok: boolean; error?: string; status: Record<string, unknown> }>;
  getCapabilities(): Record<string, unknown> | null;
  getStatus(): Record<string, unknown>;
  waitForCaptureBlock(lastSeq: number, timeoutMs: number): boolean;
  waitForCaptureBlockAsync?(lastSeq: number, timeoutMs: number): Promise<boolean>;
  consumeResetRequested(): boolean;
  refreshLatenciesIfNeeded?(): Promise<boolean>;
  armLoopbackProbe(req: {
    inputChannelIndex: number;
    outputChannelIndex: number;
    probeSignal: Float32Array;
    sampleRateHz: number;
    preSilenceSamples: number;
    totalCaptureSamples: number;
  }): boolean;
  pollLoopbackProbe(): {
    state: number;
    sampleRateHz: number;
    emitStartSampleIndex: number;
    underrunsDuringProbe: number;
    overrunsDuringProbe: number;
    activeCaptureQueueFrames?: number;
    activeRenderQueueFrames?: number;
    measurementScope?: string;
    captured: Float32Array | null;
  };
  dispose(): Promise<boolean>;
  setDiagnosticLogPath?(filePath: string): boolean;
  consumeDiagnosticEvents?(): string[];
}

export interface AsioManagerCallbacks {
  onDspOutbound: (msg: unknown) => void;
  onStatusChange: (status: Record<string, unknown>) => void;
}

function detectPlatform(): 'windows' | 'macos' | 'linux' | 'unknown' {
  switch (process.platform) {
    case 'win32':
      return 'windows';
    case 'darwin':
      return 'macos';
    case 'linux':
      return 'linux';
    default:
      return 'unknown';
  }
}

export class DesktopAsioManager {
  private readonly appPath: string;
  private readonly resourcesPath: string;
  private readonly callbacks: AsioManagerCallbacks;
  private readonly logger: AsioDiagnosticLogger;

  private addon: AsioNativeAddon | null = null;
  private addonPath: string | null = null;
  private addonLoadError: string | null = null;
  private addonLoadAttempted = false;

  private ctrlSab: SharedArrayBuffer | null = null;
  private captureSab: SharedArrayBuffer | null = null;
  private renderSab: SharedArrayBuffer | null = null;
  private ctrlView: Int32Array | null = null;
  private captureView: Float32Array | null = null;
  private renderView: Float32Array | null = null;

  private worker: Worker | null = null;
  private workerReady = false;
  private workerNativeWaitAvailable = false;
  private workerNativeWaitError: string | null = null;
  private captureWakeEnabled = false;
  private captureWakeInFlight = false;
  private pendingWorkerCommands: AsioWorkerCommand[] = [];
  private latestWorkerStats: AsioWorkerStats = {
    dspAvgUs: 0,
    dspP95Us: 0,
    dspP99Us: 0,
    dspMaxUs: 0,
    dspWindowMaxUs: 0,
    dspBudgetUs: 0,
    dspCpuLoadPercent: 0,
    dspJitterUs: 0,
    sabCaptureWaitAvgUs: 0,
    sabCaptureWaitP99Us: 0,
    sabCaptureWaitMaxUs: 0,
    processedBlocks: 0,
    captureSabStaleDrops: 0,
    renderSabOverflowDrops: 0,
    workerDeadlineMisses: 0,
    nativeWaitAvailable: false,
    nativeWaitError: null,
  };
  private monitorTimer: NodeJS.Timeout | null = null;
  private latencyRefreshInFlight = false;
  private recoveringFromReset = false;
  private dspNeedsResync = false;
  private stopAckWaiters: Array<() => void> = [];
  private inFlightEnumeratePromise: Promise<Array<Record<string, unknown>>> | null = null;
  private activeControlOp: 'enumerate' | 'start' | 'recover' | 'stop' | 'controlPanel' | null = null;
  private lastEnumerateError: string | null = null;
  private forensicEnabled = false;
  private forensicSeq = 0;
  private readonly forensicSnapshotWaiters = new Map<string, (snap: ForensicWorkerSnapshot | null) => void>();
  private ipcWorkerToMainCount = 0;
  private ipcWorkerToMainBytes = 0;
  private ipcMainToRendererCount = 0;
  private ipcMainToRendererBytes = 0;
  private ipcRendererToMainCount = 0;
  private ipcRendererToMainBytes = 0;

  constructor(
    appPath: string,
    resourcesPath: string,
    callbacks: AsioManagerCallbacks,
    userDataPath?: string
  ) {
    this.appPath = appPath;
    this.resourcesPath = resourcesPath;
    this.callbacks = callbacks;
    this.logger = new AsioDiagnosticLogger(userDataPath || process.cwd());
    this.logger.log('INFO', 'session', 'TEAC 144 Desktop ASIO manager created (lazy addon loading)', {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron ?? null,
      nodeVersion: process.versions.node,
      appPath,
      resourcesPath,
      logFilePath: this.logger.getLogFilePath(),
    });
  }

  private ensureAddonLoaded(): AsioNativeAddon | null {
    if (this.addon) return this.addon;
    if (this.addonLoadAttempted) return null;
    this.addonLoadAttempted = true;
    this.tryLoadAddon();
    return this.addon;
  }

  private resolveAddonCandidates(): string[] {
    return [
      path.join(this.resourcesPath, 'asio', 'teac144_asio.node'),
      path.join(this.appPath, 'native', 'asio', 'build', 'Release', 'teac144_asio.node'),
      path.join(process.cwd(), 'native', 'asio', 'build', 'Release', 'teac144_asio.node'),
    ];
  }

  private tryLoadAddon(): void {
    const req = createRequire(__filename);
    const candidates = this.resolveAddonCandidates();
    this.logger.log('INFO', 'addon-load', 'Scanning native addon candidates', { candidates });
    for (const candidate of candidates) {
      if (!fs.existsSync(candidate)) continue;
      try {
        const mod = req(candidate) as AsioNativeAddon;
        const requiredExports: Array<keyof AsioNativeAddon> = [
          'getHostInfo',
          'enumerateDrivers',
          'attachSharedBuffers',
          'start',
          'stop',
          'recover',
          'dispose',
        ];
        const missingExports = requiredExports.filter((fn) => typeof mod[fn] !== 'function');
        if (missingExports.length === 0) {
          this.addon = mod;
          this.addonPath = candidate;
          this.addonLoadError = null;
          if (typeof mod.setDiagnosticLogPath === 'function') {
            try {
              mod.setDiagnosticLogPath(this.logger.getLogFilePath());
            } catch (err) {
              this.logger.log('WARN', 'addon-load', 'setDiagnosticLogPath failed', {
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
          let hostInfo: AsioHostInfo | null = null;
          try {
            hostInfo = mod.getHostInfo();
          } catch (err) {
            this.logger.log('WARN', 'addon-load', 'getHostInfo threw', {
              error: err instanceof Error ? err.message : String(err),
            });
          }
          this.logger.log('INFO', 'addon-load', 'Native addon loaded successfully', {
            addonPath: candidate,
            hasDiagnosticHooks: typeof mod.setDiagnosticLogPath === 'function',
            nativeWaitAvailable: false,
            workerCaptureMode: 'bounded-sab-polling-1ms',
            hostInfo,
          });
          return;
        }
        this.addonLoadError = `Addon ASIO incompleto en ${candidate}: faltan funciones requeridas (${missingExports.join(', ')}).`;
        this.logger.log('ERROR', 'addon-load', this.addonLoadError, {
          candidate,
          missingExports,
        });
      } catch (err) {
        this.addonLoadError = err instanceof Error ? err.message : String(err);
        this.logger.log('ERROR', 'addon-load', 'Failed to load native addon candidate', {
          candidate,
          error: this.addonLoadError,
        });
      }
    }
    if (!this.addonLoadError) {
      this.addonLoadError =
        'Addon nativo teac144_asio.node no encontrado. Compilalo en Windows x64 con ASIO_SDK_DIR y "npm run build:asio".';
      this.logger.log('WARN', 'addon-load', this.addonLoadError);
    }
  }

  public getDiagnosticLogInfo(maxLines = 120): AsioDiagnosticLogInfo {
    return this.logger.getInfo(maxLines);
  }

  public getDiagnosticLogPath(): string {
    return this.logger.getLogFilePath();
  }

  public getDiagnosticLogsDir(): string {
    return this.logger.getLogsDir();
  }

  public logDiagnostic(
    level: 'INFO' | 'WARN' | 'ERROR',
    stage: string,
    message: string,
    details?: Record<string, unknown>
  ): void {
    this.logger.log(level, stage, message, details);
  }

  private ensureSharedBuffers(): boolean {
    if (!this.addon) return false;
    if (this.ctrlSab && this.captureSab && this.renderSab && this.ctrlView && this.captureView && this.renderView) {
      return true;
    }
    this.ctrlSab = new SharedArrayBuffer(SAB_CTRL.INT32_COUNT * Int32Array.BYTES_PER_ELEMENT);
    this.captureSab = new SharedArrayBuffer(
      ASIO_MAX_INPUT_CHANNELS * ASIO_RING_CAPACITY_FRAMES * Float32Array.BYTES_PER_ELEMENT
    );
    this.renderSab = new SharedArrayBuffer(
      ASIO_STEREO_OUTPUT_CHANNELS * ASIO_RING_CAPACITY_FRAMES * Float32Array.BYTES_PER_ELEMENT
    );
    this.ctrlView = new Int32Array(this.ctrlSab);
    this.captureView = new Float32Array(this.captureSab);
    this.renderView = new Float32Array(this.renderSab);

    return this.addon.attachSharedBuffers(
      this.ctrlView,
      this.captureView,
      this.renderView,
      ASIO_MAX_INPUT_CHANNELS,
      ASIO_STEREO_OUTPUT_CHANNELS,
      ASIO_RING_CAPACITY_FRAMES
    );
  }

  private ensureWorker(sampleRateHz: number, blockFrames: number): void {
    if (this.worker) {
      this.postWorker({ type: 'configure', sampleRateHz, blockFrames });
      return;
    }
    if (!this.ctrlSab || !this.captureSab || !this.renderSab) {
      return;
    }
    const rawWorkerEntry = path.join(__dirname, 'asioDspWorker.cjs');
    const unpackedWorkerEntry = rawWorkerEntry.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
    const workerEntry =
      unpackedWorkerEntry !== rawWorkerEntry && fs.existsSync(unpackedWorkerEntry)
        ? unpackedWorkerEntry
        : rawWorkerEntry;
    if (!fs.existsSync(workerEntry)) {
      throw new Error(`Falta worker DSP compilado: ${workerEntry}`);
    }
    const projectSampleRate: 44100 | 48000 = sampleRateHz === 44100 ? 44100 : 48000;
    const workerData: AsioWorkerInitData = {
      ctrlSab: this.ctrlSab,
      captureSab: this.captureSab,
      renderSab: this.renderSab,
      inputChannels: ASIO_MAX_INPUT_CHANNELS,
      outputChannels: ASIO_STEREO_OUTPUT_CHANNELS,
      capacityFrames: ASIO_RING_CAPACITY_FRAMES,
      deviceSampleRate: sampleRateHz,
      projectSampleRate,
      blockFrames,
      nativeWakeAvailable: typeof this.addon?.waitForCaptureBlockAsync === 'function',
    };

    const worker = new Worker(workerEntry, { workerData });
    this.workerReady = false;
    this.workerNativeWaitAvailable = false;
    this.workerNativeWaitError = null;
    worker.on('message', (ev: AsioWorkerEvent) => {
      if (ev.type === 'ready') {
        this.workerReady = true;
        this.workerNativeWaitAvailable = ev.nativeWaitAvailable;
        this.workerNativeWaitError = ev.nativeWaitError;
        this.latestWorkerStats = {
          ...this.latestWorkerStats,
          nativeWaitAvailable: ev.nativeWaitAvailable,
          nativeWaitError: ev.nativeWaitError,
        };
        if (!ev.nativeWaitAvailable && ev.nativeWaitError) {
          const reason = ev.nativeWaitError;
          this.pendingWorkerCommands = [];
          this.logger.log('ERROR', 'dsp-worker', reason);
          this.stopMonitorTimer();
          if (this.addon) {
            void this.addon.stop().catch((err) => {
              this.logger.log('ERROR', 'stop', 'Exception during addon.stop() after worker wait initialization failure', {
                error: err instanceof Error ? err.message : String(err),
              });
            });
          }
          const status = this.getStatus();
          status.state = 'error';
          status.nativeWaitAvailable = false;
          status.nativeWaitError = reason;
          status.lastError = reason;
          this.callbacks.onStatusChange(status);
          return;
        }
        if (!ev.nativeWaitAvailable) {
          this.logger.log('INFO', 'dsp-worker', 'Worker uses bounded 1 ms SAB polling; native addon remains loaded only in Electron Main.');
        }
        while (this.pendingWorkerCommands.length > 0) {
          const cmd = this.pendingWorkerCommands.shift();
          if (cmd) this.dispatchWorkerCommand(worker, cmd);
        }
      } else if (ev.type === 'outbound') {
        if (this.forensicEnabled) {
          const b = estimateMessageBytes(ev.message);
          this.ipcWorkerToMainCount += 1;
          this.ipcWorkerToMainBytes += b;
          this.ipcMainToRendererCount += 1;
          this.ipcMainToRendererBytes += b;
        }
        this.callbacks.onDspOutbound(ev.message);
      } else if (ev.type === 'stats') {
        if (this.forensicEnabled) {
          const b = estimateMessageBytes(ev);
          this.ipcWorkerToMainCount += 1;
          this.ipcWorkerToMainBytes += b;
        }
        this.latestWorkerStats = ev.stats;
        this.workerNativeWaitAvailable = ev.stats.nativeWaitAvailable;
        this.workerNativeWaitError = ev.stats.nativeWaitError;
      } else if (ev.type === 'forensicSnapshot') {
        const waiter = this.forensicSnapshotWaiters.get(ev.requestId);
        if (waiter) {
          this.forensicSnapshotWaiters.delete(ev.requestId);
          waiter((ev.snapshot as ForensicWorkerSnapshot) ?? null);
        }
      } else if (ev.type === 'stopAck') {
        while (this.stopAckWaiters.length > 0) {
          this.stopAckWaiters.shift()?.();
        }
      } else if (ev.type === 'coreReset') {
        this.dspNeedsResync = true;
        const status = this.getStatus();
        status.dspSynced = false;
        this.callbacks.onStatusChange(status);
      } else if (ev.type === 'error') {
        this.logger.log('ERROR', 'dsp-worker', ev.message);
        const status = this.getStatus();
        status.lastError = ev.message;
        this.callbacks.onStatusChange(status);
      }
    });
    worker.on('error', (err) => {
      this.logger.log('ERROR', 'dsp-worker', `Uncaught worker error: ${err.message}`);
      const status = this.getStatus();
      status.state = 'error';
      status.lastError = `Error en worker DSP ASIO: ${err.message}`;
      this.callbacks.onStatusChange(status);
    });
    worker.on('exit', (code) => {
      if (code !== 0) {
        this.logger.log('WARN', 'dsp-worker', `DSP worker exited with code ${code}`);
      }
      this.worker = null;
      this.workerReady = false;
      this.workerNativeWaitAvailable = false;
      while (this.stopAckWaiters.length > 0) {
        this.stopAckWaiters.shift()?.();
      }
    });
    this.worker = worker;
  }

  private async stopWorkerAndWaitAck(timeoutMs = 1000): Promise<void> {
    if (!this.worker) return;
    // A Worker does not accept commands from this manager until its ready event.
    // If stop arrives during startup, cancel any queued start before it can be
    // flushed by the ready handler. The native stream can then be stopped safely.
    if (!this.workerReady) {
      this.pendingWorkerCommands = this.pendingWorkerCommands.filter((cmd) => cmd.type !== 'start');
      return;
    }
    const worker = this.worker;
    const acknowledged = await new Promise<boolean>((resolve) => {
      let settled = false;
      const onAck = () => done(true);
      const done = (acknowledged: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const waiterIndex = this.stopAckWaiters.indexOf(onAck);
        if (waiterIndex >= 0) this.stopAckWaiters.splice(waiterIndex, 1);
        resolve(acknowledged);
      };
      const timer = setTimeout(() => done(false), timeoutMs);
      this.stopAckWaiters.push(onAck);
      this.postWorker({ type: 'stop' });
    });
    if (!acknowledged && this.worker === worker) {
      // Never reset native SAB rings while a timed-out Worker could still be
      // reading/writing them. Termination is the safety barrier before addon.stop().
      this.logger.log('WARN', 'stop', 'DSP Worker did not acknowledge stop; terminating it before resetting ASIO shared buffers.');
      this.worker = null;
      this.workerReady = false;
      this.pendingWorkerCommands = [];
      try {
        await worker.terminate();
      } catch (err) {
        this.logger.log('ERROR', 'stop', 'Failed to terminate unresponsive DSP Worker', {
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    }
  }

  private dispatchWorkerCommand(worker: Worker, cmd: AsioWorkerCommand): void {
    if (cmd.type === 'dspMessage') {
      const transfers = collectTransferableBuffersFromMessage(cmd.message);
      if (transfers.length > 0) {
        worker.postMessage(cmd, transfers);
        return;
      }
    }
    worker.postMessage(cmd);
  }

  private postWorker(cmd: AsioWorkerCommand): void {
    if (!this.worker) return;
    if (this.workerReady) {
      this.dispatchWorkerCommand(this.worker, cmd);
    } else {
      this.pendingWorkerCommands.push(cmd);
    }
  }

  private startCaptureWakeLoop(): void {
    if (!this.addon?.waitForCaptureBlockAsync || !this.ctrlView) return;
    this.captureWakeEnabled = true;
    this.waitForNextCaptureWake();
  }

  private stopCaptureWakeLoop(): void {
    this.captureWakeEnabled = false;
  }

  private waitForNextCaptureWake(): void {
    const addon = this.addon;
    const ctrl = this.ctrlView;
    if (!this.captureWakeEnabled || this.captureWakeInFlight || !addon?.waitForCaptureBlockAsync || !ctrl) return;
    this.captureWakeInFlight = true;
    const lastSeq = Atomics.load(ctrl, SAB_CTRL.CAPTURE_WRITE_SEQ) >>> 0;
    void addon.waitForCaptureBlockAsync(lastSeq, 1000)
      .then((woken) => {
        if (this.captureWakeEnabled && woken) this.postWorker({ type: 'captureWake' });
      })
      .catch((err) => {
        if (this.captureWakeEnabled) {
          this.logger.log('ERROR', 'capture-wake', 'Native asynchronous capture wait failed; switching DSP worker to bounded polling fallback.', {
            error: err instanceof Error ? err.message : String(err),
          });
          this.captureWakeEnabled = false;
          this.postWorker({ type: 'captureWakeFallback' });
        }
      })
      .finally(() => {
        this.captureWakeInFlight = false;
        if (this.captureWakeEnabled) this.waitForNextCaptureWake();
      });
  }

  private startMonitorTimer(): void {
    this.stopMonitorTimer();
    this.monitorTimer = setInterval(() => {
      if (!this.addon) return;
      if (
        typeof this.addon.refreshLatenciesIfNeeded === 'function' &&
        !this.latencyRefreshInFlight
      ) {
        this.latencyRefreshInFlight = true;
        void this.addon
          .refreshLatenciesIfNeeded()
          .catch((err) => {
            this.logger.log('WARN', 'latency-refresh', 'Background ASIO latency refresh failed', {
              error: err instanceof Error ? err.message : String(err),
            });
          })
          .finally(() => {
            this.latencyRefreshInFlight = false;
          });
      }
      // Do not consume the one-shot native reset flag while another control operation owns the ASIO host.
      if (!this.activeControlOp && !this.recoveringFromReset && this.addon.consumeResetRequested()) {
        this.recoveringFromReset = true;
        void this.recoverDevice().finally(() => {
          this.recoveringFromReset = false;
        });
        return;
      }
      const status = this.getStatus();
      if (status.state === 'running') {
        if (this.forensicEnabled) {
          this.ipcMainToRendererCount += 1;
          this.ipcMainToRendererBytes += 768;
        }
        this.callbacks.onStatusChange(status);
      }
    }, 150);
  }

  private stopMonitorTimer(): void {
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
  }

  private buildUnavailableStatus(reason: string): Record<string, unknown> {
    return {
      connected: false,
      hostProcessRunning: true,
      platform: detectPlatform(),
      buildPlatformSupported: process.platform === 'win32',
      asioSdkCompiled: false,
      state: 'uninitialized',
      selectionMode: 'native-asio-bridge',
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
      callbackP95Us: 0,
      callbackP99Us: 0,
      callbackMaxUs: 0,
      callbackJitterUs: 0,
      cpuLoadPercent: 0,
      underruns: 0,
      overruns: 0,
      xrunRecoveryCount: 0,
      deviceDisconnectCount: 0,
      dspSynced: false,
      dspExecutionLocation: 'dedicated-dsp-worker-thread',
      zeroAllocRtVerified: true,
      nativeWaitAvailable: false,
      nativeWaitError: this.workerNativeWaitError ?? this.addonLoadError ?? reason,
      lastError: reason,
      diagnosticLogPath: this.logger.getLogFilePath(),
    };
  }

  public getHostInfo(): AsioHostInfo {
    if (!this.addon) {
      return {
        platform: detectPlatform(),
        arch: process.arch,
        buildPlatformSupported: process.platform === 'win32',
        asioSdkCompiled: false,
        unavailableReason: this.addonLoadError,
        candidateBufferSizes: [32, 64, 128, 256, 512, 1024],
      };
    }
    return this.addon.getHostInfo();
  }

  public isConnected(): boolean {
    if (!this.addon) return false;
    const status = this.addon.getStatus();
    return Boolean(status.connected && status.state === 'running');
  }

  public getCapabilities(): Record<string, unknown> | null {
    if (!this.addon) return null;
    return this.addon.getCapabilities();
  }

  public getStatus(): Record<string, unknown> {
    if (!this.addon) {
      return this.buildUnavailableStatus(
        this.addonLoadError ?? 'Addon nativo ASIO no disponible.'
      );
    }
    const base = this.addon.getStatus();
    const resolvedLastError =
      base.lastError ??
      (base.state !== 'running' && this.lastEnumerateError ? this.lastEnumerateError : undefined);
    const nativeWaitAvailable = this.workerNativeWaitAvailable;
    const nativeWaitError = this.workerNativeWaitError;
    return {
      ...base,
      ...(resolvedLastError !== undefined ? { lastError: resolvedLastError } : {}),
      dspSynced: this.dspNeedsResync ? false : Boolean(base.dspSynced),
      dspAvgUs: this.latestWorkerStats.dspAvgUs,
      dspP95Us: this.latestWorkerStats.dspP95Us,
      dspP99Us: this.latestWorkerStats.dspP99Us,
      dspMaxUs: this.latestWorkerStats.dspMaxUs,
      dspWindowMaxUs: this.latestWorkerStats.dspWindowMaxUs,
      dspBudgetUs: this.latestWorkerStats.dspBudgetUs,
      dspCpuLoadPercent: this.latestWorkerStats.dspCpuLoadPercent,
      dspJitterUs: this.latestWorkerStats.dspJitterUs,
      sabCaptureWaitAvgUs: this.latestWorkerStats.sabCaptureWaitAvgUs,
      sabCaptureWaitP99Us: this.latestWorkerStats.sabCaptureWaitP99Us,
      sabCaptureWaitMaxUs: this.latestWorkerStats.sabCaptureWaitMaxUs,
      captureSabStaleDrops: this.latestWorkerStats.captureSabStaleDrops,
      renderSabOverflowDrops: this.latestWorkerStats.renderSabOverflowDrops,
      workerDeadlineMisses: this.latestWorkerStats.workerDeadlineMisses,
      nativeWaitAvailable,
      nativeWaitError,
      dspExecutionLocation: 'dedicated-dsp-worker-thread',
      diagnosticLogPath: this.logger.getLogFilePath(),
    };
  }

  public async enumerateDevices(): Promise<Array<Record<string, unknown>>> {
    if (this.inFlightEnumeratePromise) {
      this.logger.log('INFO', 'enumerate', 'Coalescing concurrent enumerateDevices() into in-flight request');
      return this.inFlightEnumeratePromise;
    }
    if (this.activeControlOp) {
      const msg = `Ya hay una operación ASIO en curso (${this.activeControlOp}). Esperá a que finalice antes de re-enumerar.`;
      this.lastEnumerateError = msg;
      this.logger.log('WARN', 'enumerate', msg);
      return [];
    }

    this.activeControlOp = 'enumerate';
    let runPromise: Promise<Array<Record<string, unknown>>> | null = null;
    runPromise = (async (): Promise<Array<Record<string, unknown>>> => {
      // Yield a microtask so inFlightEnumeratePromise is assigned before any synchronous addon call.
      await Promise.resolve();
      if (this.activeControlOp !== 'enumerate') {
        return [];
      }
      const t0 = Date.now();
      this.lastEnumerateError = null;
      const addon = this.ensureAddonLoaded();
      if (!addon) {
        this.lastEnumerateError = this.addonLoadError ?? 'Addon nativo ASIO no disponible.';
        this.logger.log('WARN', 'enumerate', 'enumerateDevices called without native addon', {
          error: this.addonLoadError,
        });
        this.callbacks.onStatusChange(this.getStatus());
        return [];
      }
      this.logger.log('INFO', 'enumerate', 'Starting ASIO driver enumeration (single-flight)');
      try {
        const list = await addon.enumerateDrivers();
        const elapsedMs = Date.now() - t0;
        const postStatus = addon.getStatus();
        if (postStatus.state === 'error' && postStatus.lastError) {
          this.lastEnumerateError = String(postStatus.lastError);
          this.logger.log('ERROR', 'enumerate', 'ASIO driver enumeration entered error state', {
            elapsedMs,
            error: this.lastEnumerateError,
            errorStage: postStatus.errorStage ?? null,
            errorCode: postStatus.errorCode ?? null,
            detectedDialogs: postStatus.detectedDialogs ?? [],
          });
          this.callbacks.onStatusChange(this.getStatus());
        }
        const presonus = list.filter((d) => {
          const hay = `${d.name ?? ''} ${d.driverName ?? ''} ${d.manufacturerHint ?? ''}`.toLowerCase();
          return hay.includes('presonus') || hay.includes('audiobox');
        });
        this.logger.log('INFO', 'enumerate', `Enumerated ${list.length} ASIO driver(s)`, {
          elapsedMs,
          presonusDetected: presonus.length > 0,
          presonusDrivers: presonus.map((d) => ({
            id: d.id,
            name: d.name,
            driverName: d.driverName,
            available: d.available,
            unavailableReason: d.unavailableReason ?? null,
          })),
          drivers: list.map((d) => ({
            id: d.id,
            name: d.name,
            driverName: d.driverName,
            available: d.available,
            in: d.maxInputChannels,
            out: d.maxOutputChannels,
            rates: d.supportedSampleRatesHz,
            buffers: d.supportedBufferFrames,
            unavailableReason: d.unavailableReason ?? null,
          })),
        });
        return list;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.lastEnumerateError = msg;
        this.logger.log('ERROR', 'enumerate', 'Exception during enumerateDrivers()', {
          elapsedMs: Date.now() - t0,
          error: msg,
        });
        this.callbacks.onStatusChange(this.getStatus());
        return [];
      } finally {
        if (this.inFlightEnumeratePromise === runPromise) {
          this.inFlightEnumeratePromise = null;
        }
        if (this.activeControlOp === 'enumerate') {
          this.activeControlOp = null;
        }
      }
    })();

    this.inFlightEnumeratePromise = runPromise;
    return runPromise;
  }

  public async configureAndStart(config: {
    deviceId?: string;
    sampleRateHz: number;
    preferredBufferFrames: number;
    channelCount?: number;
  }): Promise<{ ok: boolean; status: Record<string, unknown>; error?: string }> {
    if (this.activeControlOp) {
      const error = `Ya hay una operación ASIO en curso (${this.activeControlOp}). Esperá a que finalice.`;
      this.logger.log('WARN', 'start', error);
      return { ok: false, status: this.getStatus(), error };
    }
    this.activeControlOp = 'start';
    try {
      this.logger.log('INFO', 'start', 'configureAndStart requested', {
        deviceId: config.deviceId ?? null,
        requestedSampleRateHz: config.sampleRateHz,
        requestedBufferFrames: config.preferredBufferFrames,
        channelCount: config.channelCount ?? null,
      });

      const addon = this.ensureAddonLoaded();
      if (!addon) {
        const error = this.addonLoadError ?? 'Addon nativo ASIO no disponible.';
        this.logger.log('ERROR', 'start', `Native addon unavailable; Web Audio fallback remains active: ${error}`);
        const status = this.buildUnavailableStatus(error);
        this.callbacks.onStatusChange(status);
        return { ok: false, status, error };
      }
      if (!this.ensureSharedBuffers()) {
        const error = 'No se pudieron vincular los SharedArrayBuffers lock-free con el addon ASIO.';
        this.logger.log('ERROR', 'start', error);
        const status = this.buildUnavailableStatus(error);
        this.callbacks.onStatusChange(status);
        return { ok: false, status, error };
      }

      // Stop the native wake waiter before resetting the ASIO capture ring.
      this.stopCaptureWakeLoop();
      // Ensure any running worker finishes its in-flight drain before addon.start() resets SAB rings.
      await this.stopWorkerAndWaitAck();
      let res: Awaited<ReturnType<AsioNativeAddon['start']>>;
      try {
        res = await addon.start({
          deviceId: config.deviceId,
          sampleRateHz: config.sampleRateHz,
          preferredBufferFrames: config.preferredBufferFrames,
          channelCount: config.channelCount,
        });
      } catch (err) {
        const error = `Excepción al iniciar ASIO: ${err instanceof Error ? err.message : String(err)}`;
        this.logger.log('ERROR', 'start', `${error} (Web Audio fallback remains active)`);
        const status = this.getStatus();
        status.state = 'error';
        status.lastError = error;
        this.callbacks.onStatusChange(status);
        return { ok: false, status, error };
      }

      if (res.ok) {
        this.lastEnumerateError = null;
        const activeSr = Number(res.status.sampleRateHz) || config.sampleRateHz;
        const activeBuf = Number(res.status.bufferFrames) || config.preferredBufferFrames;
        this.logger.log('INFO', 'start', 'ASIO stream started successfully', {
          deviceName: res.status.deviceName ?? null,
          driverName: res.status.driverName ?? null,
          requestedSampleRateHz: config.sampleRateHz,
          actualSampleRateHz: activeSr,
          requestedBufferFrames: config.preferredBufferFrames,
          actualBufferFrames: activeBuf,
          reportedInputLatencyMs: res.status.reportedInputLatencyMs ?? null,
          reportedOutputLatencyMs: res.status.reportedOutputLatencyMs ?? null,
        });
        this.ensureWorker(activeSr, activeBuf);
        this.postWorker({ type: 'resetStats' });
        this.postWorker({ type: 'start' });
        this.startCaptureWakeLoop();
        this.startMonitorTimer();
      } else {
        this.logger.log('ERROR', 'start', 'ASIO start failed; Web Audio fallback remains active', {
          error: res.error ?? null,
          errorStage: res.status.errorStage ?? null,
          errorCode: res.status.errorCode ?? null,
          detectedDialogs: res.status.detectedDialogs ?? [],
        });
      }

      const merged = this.getStatus();
      this.callbacks.onStatusChange(merged);
      return { ok: res.ok, status: merged, error: res.error };
    } finally {
      if (this.activeControlOp === 'start') {
        this.activeControlOp = null;
      }
    }
  }

  public async stopStream(): Promise<Record<string, unknown>> {
    this.logger.log('INFO', 'stop', 'stopStream requested');
    // Stop must not overtake an in-flight start/recover operation. Otherwise the
    // native STA queue can stop the driver while the start continuation still
    // creates the DSP Worker and posts a fresh start command.
    const operationBeforeStop = this.activeControlOp;
    if (operationBeforeStop) {
      const waitDeadline = Date.now() + 32000;
      while (this.activeControlOp !== null && Date.now() < waitDeadline) {
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
      }
      if (this.activeControlOp !== null) {
        const error = `No se pudo detener ASIO de forma segura: sigue en curso la operación ${this.activeControlOp}.`;
        this.logger.log('ERROR', 'stop', error, { operationBeforeStop });
        const status = this.getStatus();
        status.lastError = error;
        return status;
      }
      if (operationBeforeStop === 'stop') {
        return this.getStatus();
      }
    }
    const prevOp = this.activeControlOp;
    this.activeControlOp = 'stop';
    try {
      this.stopMonitorTimer();
      this.stopCaptureWakeLoop();
      await this.stopWorkerAndWaitAck();
      if (this.addon) {
        try {
          const stopRes = await this.addon.stop();
          this.logger.log(stopRes.ok ? 'INFO' : 'WARN', 'stop', 'addon.stop() finished', {
            ok: stopRes.ok,
            error: stopRes.error ?? null,
            prevOp,
          });
        } catch (err) {
          this.logger.log('ERROR', 'stop', 'Exception during addon.stop()', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
      const merged = this.getStatus();
      this.callbacks.onStatusChange(merged);
      return merged;
    } finally {
      if (this.activeControlOp === 'stop') {
        this.activeControlOp = null;
      }
    }
  }

  public async recoverDevice(): Promise<{
    ok: boolean;
    status: Record<string, unknown>;
    error?: string;
  }> {
    if (this.activeControlOp) {
      const error = `Ya hay una operación ASIO en curso (${this.activeControlOp}). Esperá a que finalice antes de reconectar.`;
      this.logger.log('WARN', 'recover', error);
      return { ok: false, status: this.getStatus(), error };
    }
    this.activeControlOp = 'recover';
    try {
      this.logger.log('INFO', 'recover', 'recoverDevice requested');
      const addon = this.ensureAddonLoaded();
      if (!addon) {
        const error = this.addonLoadError ?? 'Addon nativo ASIO no disponible.';
        this.logger.log('ERROR', 'recover', error);
        return { ok: false, status: this.buildUnavailableStatus(error), error };
      }
      // Disable the native capture waiter before recover stops and resets the ASIO pipeline.
      this.stopCaptureWakeLoop();
      // Wait until worker finishes any in-flight drain before native recover resets SAB rings.
      await this.stopWorkerAndWaitAck();
      let res: Awaited<ReturnType<AsioNativeAddon['recover']>>;
      try {
        res = await addon.recover();
      } catch (err) {
        const error = `Excepción al recuperar ASIO: ${err instanceof Error ? err.message : String(err)}`;
        this.logger.log('ERROR', 'recover', error);
        const status = this.getStatus();
        status.state = 'error';
        status.lastError = error;
        this.callbacks.onStatusChange(status);
        return { ok: false, status, error };
      }
      if (res.ok) {
        const activeSr = Number(res.status.sampleRateHz) || 44100;
        const activeBuf = Number(res.status.bufferFrames) || 256;
        this.logger.log('INFO', 'recover', 'ASIO device recovered', { activeSr, activeBuf });
        this.ensureWorker(activeSr, activeBuf);
        this.postWorker({ type: 'start' });
        this.startCaptureWakeLoop();
        this.startMonitorTimer();
      } else {
        this.logger.log('ERROR', 'recover', 'ASIO recover failed', {
          error: res.error ?? null,
          errorStage: res.status.errorStage ?? null,
          errorCode: res.status.errorCode ?? null,
          detectedDialogs: res.status.detectedDialogs ?? [],
        });
      }
      const merged = this.getStatus();
      this.callbacks.onStatusChange(merged);
      return { ok: res.ok, status: merged, error: res.error };
    } finally {
      if (this.activeControlOp === 'recover') {
        this.activeControlOp = null;
      }
    }
  }

  public async openControlPanel(): Promise<{
    ok: boolean;
    status: Record<string, unknown>;
    error?: string;
  }> {
    this.logger.log('INFO', 'controlPanel', 'openControlPanel requested');
    // Never load the native addon or spawn the STA thread just to fail when no ASIO driver is active.
    if (!this.addon || !this.isConnected()) {
      const error = this.addon
        ? 'No hay ningún driver ASIO activo para abrir el panel de control.'
        : (this.addonLoadError ?? 'No hay ningún driver ASIO activo para abrir el panel de control.');
      this.logger.log('WARN', 'controlPanel', error);
      return { ok: false, status: this.getStatus(), error };
    }
    if (this.activeControlOp) {
      const error = `Ya hay una operación ASIO en curso (${this.activeControlOp}). Esperá a que finalice.`;
      this.logger.log('WARN', 'controlPanel', error);
      return { ok: false, status: this.getStatus(), error };
    }
    this.activeControlOp = 'controlPanel';
    try {
      const res = await this.addon.openControlPanel();
      this.logger.log(res.ok ? 'INFO' : 'WARN', 'controlPanel', 'openControlPanel completed', {
        ok: res.ok,
        error: res.error ?? null,
      });
      return { ok: res.ok, status: this.getStatus(), error: res.error };
    } catch (err) {
      const error = `Excepción al abrir panel ASIO: ${err instanceof Error ? err.message : String(err)}`;
      this.logger.log('ERROR', 'controlPanel', error);
      return { ok: false, status: this.getStatus(), error };
    } finally {
      if (this.activeControlOp === 'controlPanel') {
        this.activeControlOp = null;
      }
    }
  }

  public sendDspMessage(msg: unknown): void {
    if (
      msg &&
      typeof msg === 'object' &&
      (msg as { type?: unknown }).type === 'initState'
    ) {
      this.dspNeedsResync = false;
    }
    this.postWorker({ type: 'dspMessage', message: msg });
  }

  public async runNativeLoopbackProbe(req: {
    inputChannelIndex: number;
    outputChannelIndex: number;
    probeSignal: Float32Array;
    sampleRateHz: number;
    preSilenceSamples: number;
    totalCaptureSamples: number;
  }): Promise<{
    ok: boolean;
    captured: Float32Array;
    sampleRateHz: number;
    bufferFrames: number;
    backend: 'native-asio-bridge';
    driverName: string;
    deviceName: string;
    emitStartSampleIndex: number;
    underrunsDuringProbe: number;
    overrunsDuringProbe: number;
    activeCaptureQueueFrames?: number;
    activeRenderQueueFrames?: number;
    measurementScope?: string;
    error?: string;
  }> {
    const empty = new Float32Array(0);
    if (!this.addon || !this.isConnected()) {
      return {
        ok: false,
        captured: empty,
        sampleRateHz: req.sampleRateHz,
        bufferFrames: 256,
        backend: 'native-asio-bridge',
        driverName: '',
        deviceName: '',
        emitStartSampleIndex: 0,
        underrunsDuringProbe: 0,
        overrunsDuringProbe: 0,
        error: 'El stream ASIO no está activo para ejecutar el loopback físico.',
      };
    }

    const caps = this.getCapabilities();
    const armed = this.addon.armLoopbackProbe(req);
    if (!armed) {
      return {
        ok: false,
        captured: empty,
        sampleRateHz: req.sampleRateHz,
        bufferFrames: Number(caps?.bufferFrames) || 256,
        backend: 'native-asio-bridge',
        driverName: String(caps?.driverName ?? ''),
        deviceName: String(caps?.deviceName ?? ''),
        emitStartSampleIndex: 0,
        underrunsDuringProbe: 0,
        overrunsDuringProbe: 0,
        error: 'No se pudo armar el loopback RT (ya hay una prueba en curso o parámetros inválidos).',
      };
    }

    const timeoutMs = Math.max(2000, Math.ceil((req.totalCaptureSamples / Math.max(8000, req.sampleRateHz)) * 1000) + 1500);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const snap = this.addon.pollLoopbackProbe();
      if (snap.state === 3 && snap.captured) {
        return {
          ok: true,
          captured: snap.captured,
          sampleRateHz: snap.sampleRateHz,
          bufferFrames: Number(caps?.bufferFrames) || 256,
          backend: 'native-asio-bridge',
          driverName: String(caps?.driverName ?? ''),
          deviceName: String(caps?.deviceName ?? ''),
          emitStartSampleIndex: snap.emitStartSampleIndex,
          underrunsDuringProbe: snap.underrunsDuringProbe,
          overrunsDuringProbe: snap.overrunsDuringProbe,
          activeCaptureQueueFrames: snap.activeCaptureQueueFrames,
          activeRenderQueueFrames: snap.activeRenderQueueFrames,
          measurementScope: snap.measurementScope,
        };
      }
      await new Promise((r) => setTimeout(r, 10));
    }

    return {
      ok: false,
      captured: empty,
      sampleRateHz: req.sampleRateHz,
      bufferFrames: Number(caps?.bufferFrames) || 256,
      backend: 'native-asio-bridge',
      driverName: String(caps?.driverName ?? ''),
      deviceName: String(caps?.deviceName ?? ''),
      emitStartSampleIndex: 0,
      underrunsDuringProbe: 0,
      overrunsDuringProbe: 0,
      error: 'Tiempo de espera agotado durante el loopback ASIO.',
    };
  }

  public recordForensicInboundMessage(msg: unknown): void {
    if (!this.forensicEnabled) return;
    this.ipcRendererToMainCount += 1;
    this.ipcRendererToMainBytes += estimateMessageBytes(msg);
  }

  public setForensicEnabled(enabled: boolean): void {
    const next = Boolean(enabled);
    this.forensicEnabled = next;
    if (next) {
      this.ipcWorkerToMainCount = 0;
      this.ipcWorkerToMainBytes = 0;
      this.ipcMainToRendererCount = 0;
      this.ipcMainToRendererBytes = 0;
      this.ipcRendererToMainCount = 0;
      this.ipcRendererToMainBytes = 0;
    }
    this.postWorker({ type: 'setForensicEnabled', enabled: next });
  }

  public resetForensicStats(): void {
    this.ipcWorkerToMainCount = 0;
    this.ipcWorkerToMainBytes = 0;
    this.ipcMainToRendererCount = 0;
    this.ipcMainToRendererBytes = 0;
    this.ipcRendererToMainCount = 0;
    this.ipcRendererToMainBytes = 0;
    this.postWorker({ type: 'resetForensicStats' });
  }

  public getForensicIpcCounters() {
    return {
      ipcWorkerToMainCount: this.ipcWorkerToMainCount,
      ipcWorkerToMainBytes: this.ipcWorkerToMainBytes,
      ipcMainToRendererCount: this.ipcMainToRendererCount,
      ipcMainToRendererBytes: this.ipcMainToRendererBytes,
      ipcRendererToMainCount: this.ipcRendererToMainCount,
      ipcRendererToMainBytes: this.ipcRendererToMainBytes,
    };
  }

  public getForensicAsioNativeSnapshot(): ForensicAsioNativeSnapshot {
    const limitations: string[] = [
      'RtMetrics no exporta p50 de onBufferSwitch (solo avg, p95, p99, max y jitter).',
      'RtMetrics usa ventana móvil fija de 512 callbacks (~2.97 s @ 44.1 kHz / 256); p95/p99 reflejan los últimos 512 bloques mientras max es acumulado hasta reset.',
    ];
    if (!this.addon) {
      limitations.push('Addon nativo ASIO no cargado en esta sesión.');
      return {
        available: false,
        deviceState: 'unavailable',
        deviceName: null,
        driverName: null,
        sampleRateHz: 44100,
        bufferFrames: 256,
        callbackAvgUs: 0,
        callbackP50Us: null,
        callbackP95Us: 0,
        callbackP99Us: 0,
        callbackMaxUs: 0,
        callbackJitterUs: 0,
        underruns: 0,
        overruns: 0,
        duplexBlocksProcessed: null,
        limitations,
      };
    }
    const base = this.addon.getStatus();
    const duplexBlocks = this.ctrlView
      ? Atomics.load(this.ctrlView, SAB_CTRL.DUPLEX_BLOCKS_PROCESSED) >>> 0
      : null;
    if (duplexBlocks === null) {
      limitations.push('SharedArrayBuffer de control no vinculado; contador de bloques duplex no disponible.');
    }
    return {
      available: Boolean(base.connected && base.state === 'running'),
      deviceState: String(base.state ?? 'unknown'),
      deviceName: typeof base.deviceName === 'string' ? base.deviceName : null,
      driverName: typeof base.driverName === 'string' ? base.driverName : null,
      sampleRateHz: Number(base.sampleRateHz) || 44100,
      bufferFrames: Number(base.bufferFrames) || 256,
      callbackAvgUs: Number(base.callbackAvgUs) || 0,
      callbackP50Us: null,
      callbackP95Us: Number(base.callbackP95Us) || 0,
      callbackP99Us: Number(base.callbackP99Us) || 0,
      callbackMaxUs: Number(base.callbackMaxUs) || 0,
      callbackJitterUs: Number(base.callbackJitterUs) || 0,
      underruns: Number(base.underruns) || 0,
      overruns: Number(base.overruns) || 0,
      duplexBlocksProcessed: duplexBlocks,
      limitations,
    };
  }

  public async getForensicWorkerSnapshot(timeoutMs = 1500): Promise<ForensicWorkerSnapshot | null> {
    if (!this.worker || !this.workerReady) return null;
    this.forensicSeq += 1;
    const requestId = `forensic-${this.forensicSeq}`;
    return new Promise<ForensicWorkerSnapshot | null>((resolve) => {
      const timer = setTimeout(() => {
        if (this.forensicSnapshotWaiters.has(requestId)) {
          this.forensicSnapshotWaiters.delete(requestId);
          resolve(null);
        }
      }, timeoutMs);
      this.forensicSnapshotWaiters.set(requestId, (snap) => {
        clearTimeout(timer);
        resolve(snap);
      });
      this.postWorker({ type: 'getForensicSnapshot', requestId });
    });
  }

  public async dispose(): Promise<void> {
    this.stopMonitorTimer();
    this.stopCaptureWakeLoop();
    // Do not race native disposal against an in-flight enumerate/start/stop/recover/control-panel
    // operation or a latency refresh. Native STA operations already have bounded timeouts.
    const shutdownDeadline = Date.now() + 32000;
    while (
      (this.activeControlOp !== null || this.latencyRefreshInFlight) &&
      Date.now() < shutdownDeadline
    ) {
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
    if (this.activeControlOp !== null || this.latencyRefreshInFlight) {
      this.logger.log(
        'WARN',
        'dispose',
        'Timed out waiting for an in-flight ASIO control operation; native host disposal will use its own safety guard.',
        { activeControlOp: this.activeControlOp, latencyRefreshInFlight: this.latencyRefreshInFlight }
      );
    }
    if (this.worker) {
      this.postWorker({ type: 'shutdown' });
      const worker = this.worker;
      this.worker = null;
      this.workerReady = false;
      try {
        await worker.terminate();
      } catch (err) {
        this.logger.log('WARN', 'dispose', 'DSP worker termination reported an error', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    if (this.addon) {
      try {
        const safeToDestroy = await this.addon.dispose();
        if (!safeToDestroy) {
          this.logger.log(
            'WARN',
            'dispose',
            'Native ASIO host did not confirm safe destruction; preserving native state to avoid use-after-free.'
          );
        }
      } catch (err) {
        this.logger.log('ERROR', 'dispose', 'Native ASIO addon disposal failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    this.ctrlSab = null;
    this.captureSab = null;
    this.renderSab = null;
    this.ctrlView = null;
    this.captureView = null;
    this.renderView = null;
  }
}
