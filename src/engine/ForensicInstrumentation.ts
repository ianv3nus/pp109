/**
 * Low-overhead, zero-allocation forensic performance instrumentation core for TEAC 144.
 *
 * Design invariants:
 * - Zero audio/DSP behavioral changes.
 * - Fixed-capacity preallocated Float64Array rings (no heap alloc, no GC, no objects/strings per block).
 * - Zero sorting inside audio/worker loops; percentiles are computed strictly off-RT on snapshot export.
 * - Zero console.log, zero disk I/O, zero mutexes, zero extra waits on RT paths.
 * - Single boolean fast-path (`enabled`) disables all timing calls when OFF.
 */

export type ForensicFindingClassification =
  | 'CONFIRMADO POR MEDICIÓN'
  | 'DEMOSTRADO POR CÓDIGO, IMPACTO NO MEDIDO'
  | 'HIPÓTESIS PENDIENTE'
  | 'NO REPRODUCIDO';

export interface ForensicDistributionStats {
  count: number;
  avgUs: number;
  p50Us: number;
  p95Us: number;
  p99Us: number;
  maxUs: number;
  minUs: number;
  overBudgetCount: number;
}

export interface ForensicDspInternalCounters {
  blockPlayFastPathEntries: number;
  blockPlayZeroTrackEntries: number;
  sampleBySampleFallbacks: number;
  tapeReadCalls: number;
  crosstalkCalls: number;
  dynamicHeadCalls: number;
  recordSampleCalls: number;
  beginSampleFrameCalls: number;
  tapeStageBlockCalls: number;
  tapeStageZeroTrackBlockCalls: number;
  tapeStageSampleCalls: number;
  dolbyBBlockCalls: number;
  dolbyBZeroTrackBlockCalls: number;
  dolbyBSampleCalls: number;
  dolbyBProcessSampleCalls: number;
  dolbyBProcessBlockSamples: number;
  dolbyBSilenceFastPathZeroHits: number;
  dolbyBSilenceFastPathQuietHits: number;
  dolbyBEnvelopeCalcs: number;
  dolbyBCoeffUpdates: number;
}

export interface ForensicCommCounters {
  // A. SharedArrayBuffer audio path
  sabBlocksCaptured: number;
  sabBlocksProcessed: number;
  sabCaptureSeqLast: number;
  sabBlocksMissed: number;
  sabRingPendingMin: number;
  sabRingPendingAvg: number;
  sabRingPendingMax: number;
  sabRingPendingSamples: number;
  sabRingOverruns: number;
  sabRingUnderruns: number;
  sabViewCreations: number;
  sabAudioSampleCopies: number;

  // B. Control postMessage path (worker <-> main / renderer <-> worklet)
  controlMessagesSent: number;
  controlBytesApprox: number;
  controlMessagesPerSec: number;

  // C. IPC worker <-> main <-> renderer
  ipcWorkerToMainCount: number;
  ipcWorkerToMainBytes: number;
  ipcMainToRendererCount: number;
  ipcMainToRendererBytes: number;
  ipcRendererToMainCount: number;
  ipcRendererToMainBytes: number;
  audioWorkletMessagesWhileNativeCount: number;
  audioWorkletMessagesWhileNativeBytes: number;

  // D. Periodic tapeSync during RECORD
  tapeSyncCount: number;
  tapeSyncChunks: number;
  tapeSyncBytes: number;
  tapeSyncReceivedCount: number;
  tapeSyncReceivedBytes: number;
}

export interface ForensicAsioNativeSnapshot {
  available: boolean;
  deviceState: string;
  deviceName: string | null;
  driverName: string | null;
  sampleRateHz: number;
  bufferFrames: number;
  callbackAvgUs: number;
  callbackP50Us: number | null; // Documented limitation: RtMetrics does not export p50
  callbackP95Us: number;
  callbackP99Us: number;
  callbackMaxUs: number;
  callbackJitterUs: number;
  underruns: number;
  overruns: number;
  duplexBlocksProcessed: number | null;
  limitations: string[];
}

export interface ForensicProcessCpuSnapshot {
  mainPercent: number | null;
  rendererPercent: number | null;
  gpuPercent: number | null;
  workerPercent: number | null;
  totalPercent: number | null;
  sampleCount: number;
  limitations: string[];
}

export interface ForensicOverheadStats {
  timerCallsCount: number;
  measuredTimerCostNsPerCall: number;
  totalTrackedOverheadUs: number;
  avgOverheadPerBlockUs: number;
  maxOverheadPerBlockUs: number;
}

export type ForensicTimelineEventKind =
  | 'dsp_slow'
  | 'worker_deadline_miss'
  | 'wake_high'
  | 'schedule_gap'
  | 'flush_dirty'
  | 'tape_sync'
  | 'asio_underrun'
  | 'asio_overrun'
  | 'sab_stale_drop'
  | 'render_overflow';

export const FORENSIC_EVENT_KIND_CODE: Record<ForensicTimelineEventKind, number> = {
  dsp_slow: 1,
  worker_deadline_miss: 2,
  wake_high: 3,
  schedule_gap: 4,
  flush_dirty: 5,
  tape_sync: 6,
  asio_underrun: 7,
  asio_overrun: 8,
  sab_stale_drop: 9,
  render_overflow: 10,
};

export const FORENSIC_EVENT_CODE_NAME: Record<number, ForensicTimelineEventKind> = {
  1: 'dsp_slow',
  2: 'worker_deadline_miss',
  3: 'wake_high',
  4: 'schedule_gap',
  5: 'flush_dirty',
  6: 'tape_sync',
  7: 'asio_underrun',
  8: 'asio_overrun',
  9: 'sab_stale_drop',
  10: 'render_overflow',
};

export interface ForensicTimelineEvent {
  kind: ForensicTimelineEventKind;
  tRelMs: number;
  tMonoMs: number;
  durationUs: number;
  valueA: number;
  valueB: number;
}

export interface ForensicCorrelationStats {
  totalEvents: number;
  droppedEvents: number;
  clockSource: 'worker-monotonic' | 'worklet-monotonic';
  countsByKind: Record<ForensicTimelineEventKind, number>;
  dspSlowOrMissCount: number;
  asioXrunCount: number;
  overlappingFlushDuringSlowBlock: number;
  precededByFlushWithin10ms: number;
  precededByFlushWithin50ms: number;
  precededByTapeSyncWithin10ms: number;
  precededByTapeSyncWithin50ms: number;
  precededByWakeHighWithin10ms: number;
  precededByScheduleGapWithin10ms: number;
  xrunsPrecededByFlushWithin50ms: number;
  xrunsPrecededByDspMissWithin50ms: number;
  xrunsPrecededByWakeHighWithin50ms: number;
  note: string;
}

export interface ForensicSystemMetadata {
  appCommit: string;
  electronVersion: string | null;
  nodeVersion: string | null;
  osPlatform: string;
  osRelease: string;
  arch: string;
  userAgent: string | null;
}

export interface ForensicMemorySnapshot {
  mainRssBytes: number | null;
  mainHeapUsedBytes: number | null;
  mainHeapTotalBytes: number | null;
  mainExternalBytes: number | null;
  mainArrayBuffersBytes?: number | null;
  mainGcEvents: number;
  mainGcTotalMs: number;
  workerRssBytes: number | null;
  workerHeapUsedBytes: number | null;
  workerHeapTotalBytes: number | null;
  workerExternalBytes?: number | null;
  workerArrayBuffersBytes?: number | null;
  electronProcesses?: Array<{
    pid: number;
    type: string;
    serviceName: string | null;
    workingSetSizeKb: number | null;
    privateBytes: number | null;
    sharedBytes: number | null;
  }>;
  rendererHeapUsedBytes: number | null;
  rendererHeapTotalBytes: number | null;
  note: string;
}

export interface ForensicWorkletSnapshot {
  enabled: boolean;
  sampleRateHz: number;
  projectSampleRateHz: number;
  blockFrames: number;
  budgetUs: number;
  elapsedMs: number;
  workletProcess: ForensicDistributionStats;
  kernelProcess: ForensicDistributionStats;
  resample: ForensicDistributionStats;
  flushDirtyChunks: ForensicDistributionStats;
  dspCounters: ForensicDspInternalCounters;
  tapeSyncCount: number;
  tapeSyncChunks: number;
  tapeSyncBytes: number;
  overhead: ForensicOverheadStats;
  timelineEvents?: ForensicTimelineEvent[];
  droppedTimelineEvents?: number;
}

export interface ForensicWorkerSnapshot {
  enabled: boolean;
  sampleRateHz: number;
  blockFrames: number;
  budgetUs: number;
  elapsedMs: number;
  nativeWait: ForensicDistributionStats;
  wakeLatency: ForensicDistributionStats;
  workletProcess: ForensicDistributionStats;
  writeBlock: ForensicDistributionStats;
  pumpCycle: ForensicDistributionStats;
  scheduleGap: ForensicDistributionStats;
  comm: ForensicCommCounters;
  worklet: ForensicWorkletSnapshot;
  overhead: ForensicOverheadStats;
  timelineEvents: ForensicTimelineEvent[];
  droppedTimelineEvents: number;
  workerMemory?: {
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    externalBytes?: number;
    arrayBuffersBytes?: number;
  } | null;
}

export interface ForensicReport {
  generatedAtIso: string;
  scenarioId: string | null;
  scenarioLabel: string | null;
  phase: 'idle' | 'warmup' | 'capture' | 'complete';
  partialCapture?: boolean;
  targetCaptureDurationMs?: number;
  backend: 'native-asio-bridge' | 'web-audioworklet' | 'web-scriptprocessor-fallback' | 'unknown';
  ecoUiEnabled: boolean | null;
  windowMinimized: boolean | null;
  budgetUs: number;
  sampleRateHz: number;
  blockFrames: number;
  captureDurationMs: number;
  metadata?: ForensicSystemMetadata;
  memory?: ForensicMemorySnapshot;
  correlation?: ForensicCorrelationStats;
  timelineEvents?: ForensicTimelineEvent[];
  worker: ForensicWorkerSnapshot | null;
  workletOnly: ForensicWorkletSnapshot | null;
  asioNative: ForensicAsioNativeSnapshot;
  processCpu: ForensicProcessCpuSnapshot;
  commSummary: ForensicCommCounters;
  limitations: string[];
  findings: Array<{
    id: string;
    label: string;
    classification: ForensicFindingClassification;
    detail: string;
  }>;
}

export interface ForensicScenarioDefinition {
  readonly id: string;
  readonly index: number;
  readonly label: string;
  readonly mode: 'PLAY' | 'RECORD' | 'OVERDUB';
  readonly trackCount: 0 | 1 | 2 | 4;
  readonly dolbyB: boolean;
  readonly pitchSemitones: number;
  readonly fullChain: boolean;
  readonly requiresUserAction: boolean;
  readonly notes: string;
}

export const FORENSIC_REFERENCE_CONSTANTS = {
  sampleRateHz: 48000,
  backend: 'ASIO',
  bufferFrames: 128,
  budgetUs: (128 * 1e6) / 48000, // 2666.666... us (2.667 ms)
  ecoUiEnabled: true,
  warmupSec: 10,
  captureSec: 60,
} as const;

export const FORENSIC_SCENARIOS: readonly ForensicScenarioDefinition[] = [
  {
    id: 's01-play-0-dolby-on',
    index: 1,
    label: 'PLAY sin pistas grabadas, Dolby B activado',
    mode: 'PLAY',
    trackCount: 0,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: false,
    notes: 'Verifica cuantitativamente si hiss de cinta + Dolby B corren en las 4 pistas vacías.',
  },
  {
    id: 's02-play-0-dolby-off',
    index: 2,
    label: 'PLAY sin pistas grabadas, Dolby B desactivado',
    mode: 'PLAY',
    trackCount: 0,
    dolbyB: false,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: false,
    notes: 'Línea base de ruido sin decodificación Dolby B.',
  },
  {
    id: 's03-play-1-track',
    index: 3,
    label: 'PLAY con una pista grabada',
    mode: 'PLAY',
    trackCount: 1,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Requiere sesión con 1 pista grabada previamente.',
  },
  {
    id: 's04-play-2-tracks',
    index: 4,
    label: 'PLAY con dos pistas grabadas',
    mode: 'PLAY',
    trackCount: 2,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Requiere sesión con 2 pistas grabadas previamente.',
  },
  {
    id: 's05-play-4-tracks',
    index: 5,
    label: 'PLAY con cuatro pistas grabadas',
    mode: 'PLAY',
    trackCount: 4,
    dolbyB: false,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Requiere sesión con 4 pistas grabadas previamente.',
  },
  {
    id: 's06-record-1-track',
    index: 6,
    label: 'RECORD de una pista',
    mode: 'RECORD',
    trackCount: 1,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Graba en pista 1; usar sesión de prueba dedicada para no alterar grabaciones reales.',
  },
  {
    id: 's07-overdub-track2',
    index: 7,
    label: 'Overdub de una segunda pista mientras reproduce la primera',
    mode: 'OVERDUB',
    trackCount: 2,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Pista 1 en reproducción, pista 2 armada en RECORD.',
  },
  {
    id: 's08-overdub-pitch-neg15',
    index: 8,
    label: 'Overdub con pitch -15',
    mode: 'OVERDUB',
    trackCount: 2,
    dolbyB: true,
    pitchSemitones: -15,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Reproduce el escenario de cortes con pitch -15 y monitorea invalidación de cabezales y tapeSync.',
  },
  {
    id: 's09-play-4-tape-dolby',
    index: 9,
    label: 'Cuatro pistas con cinta y Dolby B',
    mode: 'PLAY',
    trackCount: 4,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: false,
    requiresUserAction: true,
    notes: 'Mide el costo combinado de cinta + Dolby B en 4 pistas.',
  },
  {
    id: 's10-play-4-full-chain',
    index: 10,
    label: 'Cuatro pistas con cadena completa de procesamiento',
    mode: 'PLAY',
    trackCount: 4,
    dolbyB: true,
    pitchSemitones: 0,
    fullChain: true,
    requiresUserAction: true,
    notes: '4 pistas con cinta, Dolby B, EQ, inserts/FX y routing activos.',
  },
];

export interface ForensicWindowsScenarioDefinition {
  readonly id: string;
  readonly label: string;
  readonly instructions: string;
}

export const FORENSIC_WINDOWS_SCENARIOS: readonly ForensicWindowsScenarioDefinition[] = [
  {
    id: 'win01-play-empty-dolby-on',
    label: 'PLAY sin pistas · Dolby B ON',
    instructions: 'Sesión vacía, Dolby B activado, ECO ON. Pulsá PLAY manualmente antes de iniciar captura.',
  },
  {
    id: 'win02-play-empty-dolby-off',
    label: 'PLAY sin pistas · Dolby B OFF',
    instructions: 'Sesión vacía, Dolby B desactivado, ECO ON. Pulsá PLAY manualmente antes de iniciar captura.',
  },
  {
    id: 'win03-play-one-track',
    label: 'PLAY 1 pista',
    instructions: 'Sesión con 1 pista grabada, ECO ON. Pulsá PLAY manualmente antes de iniciar captura.',
  },
  {
    id: 'win04-play-four-tracks',
    label: 'PLAY 4 pistas',
    instructions: 'Sesión con 4 pistas grabadas, ECO ON. Pulsá PLAY manualmente antes de iniciar captura.',
  },
  {
    id: 'win05-record-one-track',
    label: 'RECORD 1 pista',
    instructions: 'Armar pista 1 en una sesión de prueba dedicada e iniciar RECORD manualmente antes de capturar.',
  },
  {
    id: 'win06-overdub-second-track',
    label: 'Overdub pista 2',
    instructions: 'Reproduciendo pista 1, grabar manualmente pista 2 en una sesión de prueba dedicada.',
  },
  {
    id: 'win07-overdub-pitch-minus15',
    label: 'Overdub con pitch -15',
    instructions: 'Ajustar pitch en -15, reproducir pista 1 y grabar pista 2 manualmente antes de capturar.',
  },
  {
    id: 'win08-full-chain-four-tracks',
    label: 'Cadena completa · 4 pistas (ECO ON)',
    instructions: '4 pistas con cinta, Dolby B, EQ, inserts/routing activos y ECO ON. Pulsá PLAY manualmente.',
  },
  {
    id: 'win09-full-chain-eco-off',
    label: 'Cadena completa · ECO OFF',
    instructions: 'Igual que win08 pero con ECO OFF. Pulsá PLAY manualmente antes de iniciar captura.',
  },
  {
    id: 'win10-full-chain-minimized',
    label: 'Cadena completa · Ventana minimizada',
    instructions: 'Igual que win08. Iniciar captura y minimizar la ventana de Electron durante los 60 s.',
  },
];

// ---- Shared zero-alloc DSP internal counters (module-level for single-branch fast path) ----

export const dspForensicFlags = {
  enabled: false,
};

export interface DspForensicCounterBank {
  blockPlayFastPathEntries: number;
  blockPlayZeroTrackEntries: number;
  sampleBySampleFallbacks: number;
  tapeReadCalls: number;
  crosstalkCalls: number;
  dynamicHeadCalls: number;
  recordSampleCalls: number;
  beginSampleFrameCalls: number;
  tapeStageBlockCalls: number;
  tapeStageZeroTrackBlockCalls: number;
  tapeStageSampleCalls: number;
  dolbyBBlockCalls: number;
  dolbyBZeroTrackBlockCalls: number;
  dolbyBSampleCalls: number;
  dolbyBProcessSampleCalls: number;
  dolbyBProcessBlockSamples: number;
  dolbyBSilenceFastPathZeroHits: number;
  dolbyBSilenceFastPathQuietHits: number;
  dolbyBEnvelopeCalcs: number;
  dolbyBCoeffUpdates: number;
}

export const dspForensicCounters: DspForensicCounterBank = {
  blockPlayFastPathEntries: 0,
  blockPlayZeroTrackEntries: 0,
  sampleBySampleFallbacks: 0,
  tapeReadCalls: 0,
  crosstalkCalls: 0,
  dynamicHeadCalls: 0,
  recordSampleCalls: 0,
  beginSampleFrameCalls: 0,
  tapeStageBlockCalls: 0,
  tapeStageZeroTrackBlockCalls: 0,
  tapeStageSampleCalls: 0,
  dolbyBBlockCalls: 0,
  dolbyBZeroTrackBlockCalls: 0,
  dolbyBSampleCalls: 0,
  dolbyBProcessSampleCalls: 0,
  dolbyBProcessBlockSamples: 0,
  dolbyBSilenceFastPathZeroHits: 0,
  dolbyBSilenceFastPathQuietHits: 0,
  dolbyBEnvelopeCalcs: 0,
  dolbyBCoeffUpdates: 0,
};

export function resetDspForensicCounters(): void {
  dspForensicCounters.blockPlayFastPathEntries = 0;
  dspForensicCounters.blockPlayZeroTrackEntries = 0;
  dspForensicCounters.sampleBySampleFallbacks = 0;
  dspForensicCounters.tapeReadCalls = 0;
  dspForensicCounters.crosstalkCalls = 0;
  dspForensicCounters.dynamicHeadCalls = 0;
  dspForensicCounters.recordSampleCalls = 0;
  dspForensicCounters.beginSampleFrameCalls = 0;
  dspForensicCounters.tapeStageBlockCalls = 0;
  dspForensicCounters.tapeStageZeroTrackBlockCalls = 0;
  dspForensicCounters.tapeStageSampleCalls = 0;
  dspForensicCounters.dolbyBBlockCalls = 0;
  dspForensicCounters.dolbyBZeroTrackBlockCalls = 0;
  dspForensicCounters.dolbyBSampleCalls = 0;
  dspForensicCounters.dolbyBProcessSampleCalls = 0;
  dspForensicCounters.dolbyBProcessBlockSamples = 0;
  dspForensicCounters.dolbyBSilenceFastPathZeroHits = 0;
  dspForensicCounters.dolbyBSilenceFastPathQuietHits = 0;
  dspForensicCounters.dolbyBEnvelopeCalcs = 0;
  dspForensicCounters.dolbyBCoeffUpdates = 0;
}

export function snapshotDspForensicCounters(): ForensicDspInternalCounters {
  return {
    blockPlayFastPathEntries: dspForensicCounters.blockPlayFastPathEntries,
    blockPlayZeroTrackEntries: dspForensicCounters.blockPlayZeroTrackEntries,
    sampleBySampleFallbacks: dspForensicCounters.sampleBySampleFallbacks,
    tapeReadCalls: dspForensicCounters.tapeReadCalls,
    crosstalkCalls: dspForensicCounters.crosstalkCalls,
    dynamicHeadCalls: dspForensicCounters.dynamicHeadCalls,
    recordSampleCalls: dspForensicCounters.recordSampleCalls,
    beginSampleFrameCalls: dspForensicCounters.beginSampleFrameCalls,
    tapeStageBlockCalls: dspForensicCounters.tapeStageBlockCalls,
    tapeStageZeroTrackBlockCalls: dspForensicCounters.tapeStageZeroTrackBlockCalls,
    tapeStageSampleCalls: dspForensicCounters.tapeStageSampleCalls,
    dolbyBBlockCalls: dspForensicCounters.dolbyBBlockCalls,
    dolbyBZeroTrackBlockCalls: dspForensicCounters.dolbyBZeroTrackBlockCalls,
    dolbyBSampleCalls: dspForensicCounters.dolbyBSampleCalls,
    dolbyBProcessSampleCalls: dspForensicCounters.dolbyBProcessSampleCalls,
    dolbyBProcessBlockSamples: dspForensicCounters.dolbyBProcessBlockSamples,
    dolbyBSilenceFastPathZeroHits: dspForensicCounters.dolbyBSilenceFastPathZeroHits,
    dolbyBSilenceFastPathQuietHits: dspForensicCounters.dolbyBSilenceFastPathQuietHits,
    dolbyBEnvelopeCalcs: dspForensicCounters.dolbyBEnvelopeCalcs,
    dolbyBCoeffUpdates: dspForensicCounters.dolbyBCoeffUpdates,
  };
}

// ---- Fixed-capacity preallocated timing ring (off-RT sorting only) ----

function sortFloat64InPlace(arr: Float64Array, lo: number, hi: number): void {
  if (hi - lo <= 16) {
    for (let i = lo + 1; i <= hi; i++) {
      const key = arr[i];
      let j = i - 1;
      while (j >= lo && arr[j] > key) {
        arr[j + 1] = arr[j];
        j -= 1;
      }
      arr[j + 1] = key;
    }
    return;
  }
  const mid = (lo + hi) >> 1;
  const pivot = arr[mid];
  let i = lo;
  let j = hi;
  while (i <= j) {
    while (arr[i] < pivot) i += 1;
    while (arr[j] > pivot) j -= 1;
    if (i <= j) {
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
      i += 1;
      j -= 1;
    }
  }
  if (lo < j) sortFloat64InPlace(arr, lo, j);
  if (i < hi) sortFloat64InPlace(arr, i, hi);
}

export class ForensicTimingRing {
  public readonly capacity: number;
  private readonly mask: number;
  private readonly samples: Float64Array;
  private readonly scratch: Float64Array;
  private writeIdx = 0;
  private count = 0;
  private totalCount = 0;
  private sumUs = 0;
  private minUs = Infinity;
  private maxUs = 0;
  private overBudgetCount = 0;

  constructor(capacityPow2 = 32768) {
    let cap = 64;
    while (cap < capacityPow2) cap <<= 1;
    this.capacity = cap;
    this.mask = cap - 1;
    this.samples = new Float64Array(cap);
    this.scratch = new Float64Array(cap);
  }

  public reset(): void {
    this.writeIdx = 0;
    this.count = 0;
    this.totalCount = 0;
    this.sumUs = 0;
    this.minUs = Infinity;
    this.maxUs = 0;
    this.overBudgetCount = 0;
  }

  public recordUs(elapsedUs: number, budgetUs = 0): void {
    if (!(elapsedUs >= 0) || !Number.isFinite(elapsedUs)) return;
    this.samples[this.writeIdx] = elapsedUs;
    this.writeIdx = (this.writeIdx + 1) & this.mask;
    if (this.count < this.capacity) {
      this.count += 1;
    }
    this.totalCount += 1;
    this.sumUs += elapsedUs;
    if (elapsedUs < this.minUs) this.minUs = elapsedUs;
    if (elapsedUs > this.maxUs) this.maxUs = elapsedUs;
    if (budgetUs > 0 && elapsedUs > budgetUs) {
      this.overBudgetCount += 1;
    }
  }

  /** Strictly call outside RT audio loops. */
  public computeStats(): ForensicDistributionStats {
    const n = this.count;
    if (n === 0) {
      return {
        count: 0,
        avgUs: 0,
        p50Us: 0,
        p95Us: 0,
        p99Us: 0,
        maxUs: 0,
        minUs: 0,
        overBudgetCount: 0,
      };
    }
    for (let i = 0; i < n; i++) {
      this.scratch[i] = this.samples[i];
    }
    if (n > 1) {
      sortFloat64InPlace(this.scratch, 0, n - 1);
    }
    const last = n - 1;
    return {
      count: this.totalCount,
      avgUs: this.totalCount > 0 ? this.sumUs / this.totalCount : 0,
      p50Us: this.scratch[Math.min(last, Math.floor(last * 0.5))],
      p95Us: this.scratch[Math.min(last, Math.floor(last * 0.95))],
      p99Us: this.scratch[Math.min(last, Math.floor(last * 0.99))],
      maxUs: this.maxUs,
      minUs: Number.isFinite(this.minUs) ? this.minUs : 0,
      overBudgetCount: this.overBudgetCount,
    };
  }
}

/**
 * Fixed-capacity preallocated monotonic event ring for temporal correlation.
 * Zero heap allocations, zero string creation, zero sorting on RT/worker paths.
 */
export class ForensicEventRing {
  public readonly capacity: number;
  private readonly mask: number;
  private readonly kindCodes: Uint8Array;
  private readonly monoMs: Float64Array;
  private readonly durationUs: Float64Array;
  private readonly valueA: Float64Array;
  private readonly valueB: Float64Array;
  private writeIdx = 0;
  private count = 0;
  private dropped = 0;
  private originMs = 0;

  constructor(capacityPow2 = 4096) {
    let cap = 64;
    while (cap < capacityPow2) cap <<= 1;
    this.capacity = cap;
    this.mask = cap - 1;
    this.kindCodes = new Uint8Array(cap);
    this.monoMs = new Float64Array(cap);
    this.durationUs = new Float64Array(cap);
    this.valueA = new Float64Array(cap);
    this.valueB = new Float64Array(cap);
  }

  public reset(originMs = 0): void {
    this.writeIdx = 0;
    this.count = 0;
    this.dropped = 0;
    this.originMs = originMs;
  }

  public record(
    kindCode: number,
    tMonoMs: number,
    durUs = 0,
    valA = 0,
    valB = 0
  ): void {
    const idx = this.writeIdx;
    this.kindCodes[idx] = kindCode;
    this.monoMs[idx] = tMonoMs;
    this.durationUs[idx] = durUs;
    this.valueA[idx] = valA;
    this.valueB[idx] = valB;
    this.writeIdx = (idx + 1) & this.mask;
    if (this.count < this.capacity) {
      this.count += 1;
    } else {
      this.dropped += 1;
    }
  }

  public getDroppedCount(): number {
    return this.dropped;
  }

  /** Strictly call outside RT audio loops. Returns events ordered chronologically. */
  public drainChronological(): ForensicTimelineEvent[] {
    const n = this.count;
    if (n === 0) return [];
    const out: ForensicTimelineEvent[] = new Array(n);
    const startIdx = this.count < this.capacity ? 0 : this.writeIdx;
    const origin = this.originMs;
    for (let i = 0; i < n; i++) {
      const idx = (startIdx + i) & this.mask;
      const tMono = this.monoMs[idx];
      const kind = FORENSIC_EVENT_CODE_NAME[this.kindCodes[idx]] ?? 'dsp_slow';
      out[i] = {
        kind,
        tRelMs: origin > 0 ? Math.max(0, tMono - origin) : 0,
        tMonoMs: tMono,
        durationUs: this.durationUs[idx],
        valueA: this.valueA[idx],
        valueB: this.valueB[idx],
      };
    }
    out.sort((a, b) => a.tMonoMs - b.tMonoMs);
    return out;
  }
}

export function computeForensicCorrelation(
  events: readonly ForensicTimelineEvent[],
  droppedEvents: number,
  clockSource: 'worker-monotonic' | 'worklet-monotonic'
): ForensicCorrelationStats {
  const countsByKind: Record<ForensicTimelineEventKind, number> = {
    dsp_slow: 0,
    worker_deadline_miss: 0,
    wake_high: 0,
    schedule_gap: 0,
    flush_dirty: 0,
    tape_sync: 0,
    asio_underrun: 0,
    asio_overrun: 0,
    sab_stale_drop: 0,
    render_overflow: 0,
  };

  let lastFlushMs = -Infinity;
  let lastTapeSyncMs = -Infinity;
  let lastWakeHighMs = -Infinity;
  let lastScheduleGapMs = -Infinity;
  let lastDspMissMs = -Infinity;

  let dspSlowOrMissCount = 0;
  let asioXrunCount = 0;
  let overlappingFlushDuringSlowBlock = 0;
  let precededByFlushWithin10ms = 0;
  let precededByFlushWithin50ms = 0;
  let precededByTapeSyncWithin10ms = 0;
  let precededByTapeSyncWithin50ms = 0;
  let precededByWakeHighWithin10ms = 0;
  let precededByScheduleGapWithin10ms = 0;
  let xrunsPrecededByFlushWithin50ms = 0;
  let xrunsPrecededByDspMissWithin50ms = 0;
  let xrunsPrecededByWakeHighWithin50ms = 0;

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    countsByKind[ev.kind] += 1;
    const t = ev.tMonoMs;
    if (ev.kind === 'flush_dirty') {
      lastFlushMs = t;
    } else if (ev.kind === 'tape_sync') {
      lastTapeSyncMs = t;
    } else if (ev.kind === 'wake_high') {
      lastWakeHighMs = t;
    } else if (ev.kind === 'schedule_gap') {
      lastScheduleGapMs = t;
    } else if (ev.kind === 'dsp_slow' || ev.kind === 'worker_deadline_miss') {
      dspSlowOrMissCount += 1;
      const tEnd = t + ev.durationUs / 1000;
      let overlapped = false;
      for (let j = i + 1; j < events.length; j++) {
        const next = events[j];
        if (next.tMonoMs > tEnd) break;
        if (next.kind === 'flush_dirty' || next.kind === 'tape_sync') {
          overlapped = true;
          break;
        }
      }
      if (overlapped) overlappingFlushDuringSlowBlock += 1;
      if (t - lastFlushMs <= 10) precededByFlushWithin10ms += 1;
      if (t - lastFlushMs <= 50) precededByFlushWithin50ms += 1;
      if (t - lastTapeSyncMs <= 10) precededByTapeSyncWithin10ms += 1;
      if (t - lastTapeSyncMs <= 50) precededByTapeSyncWithin50ms += 1;
      if (t - lastWakeHighMs <= 10) precededByWakeHighWithin10ms += 1;
      if (t - lastScheduleGapMs <= 10) precededByScheduleGapWithin10ms += 1;
      if (ev.kind === 'worker_deadline_miss') {
        lastDspMissMs = t;
      }
    } else if (ev.kind === 'asio_underrun' || ev.kind === 'asio_overrun') {
      asioXrunCount += 1;
      if (t - lastFlushMs <= 50) xrunsPrecededByFlushWithin50ms += 1;
      if (t - lastDspMissMs <= 50) xrunsPrecededByDspMissWithin50ms += 1;
      if (t - lastWakeHighMs <= 50) xrunsPrecededByWakeHighWithin50ms += 1;
    }
  }

  return {
    totalEvents: events.length,
    droppedEvents,
    clockSource,
    countsByKind,
    dspSlowOrMissCount,
    asioXrunCount,
    overlappingFlushDuringSlowBlock,
    precededByFlushWithin10ms,
    precededByFlushWithin50ms,
    precededByTapeSyncWithin10ms,
    precededByTapeSyncWithin50ms,
    precededByWakeHighWithin10ms,
    precededByScheduleGapWithin10ms,
    xrunsPrecededByFlushWithin50ms,
    xrunsPrecededByDspMissWithin50ms,
    xrunsPrecededByWakeHighWithin50ms,
    note: 'Precedencia/solapamiento temporal medido con reloj monotónico del hilo de audio; no demuestra causalidad por sí solo sin confirmar la secuencia y la magnitud en el log de eventos.',
  };
}

export function createEmptyCommCounters(): ForensicCommCounters {
  return {
    sabBlocksCaptured: 0,
    sabBlocksProcessed: 0,
    sabCaptureSeqLast: 0,
    sabBlocksMissed: 0,
    sabRingPendingMin: 0,
    sabRingPendingAvg: 0,
    sabRingPendingMax: 0,
    sabRingPendingSamples: 0,
    sabRingOverruns: 0,
    sabRingUnderruns: 0,
    sabViewCreations: 0,
    sabAudioSampleCopies: 0,
    controlMessagesSent: 0,
    controlBytesApprox: 0,
    controlMessagesPerSec: 0,
    ipcWorkerToMainCount: 0,
    ipcWorkerToMainBytes: 0,
    ipcMainToRendererCount: 0,
    ipcMainToRendererBytes: 0,
    ipcRendererToMainCount: 0,
    ipcRendererToMainBytes: 0,
    audioWorkletMessagesWhileNativeCount: 0,
    audioWorkletMessagesWhileNativeBytes: 0,
    tapeSyncCount: 0,
    tapeSyncChunks: 0,
    tapeSyncBytes: 0,
    tapeSyncReceivedCount: 0,
    tapeSyncReceivedBytes: 0,
  };
}

/**
 * Rough byte size estimator for control/IPC/tapeSync messages.
 * Called strictly on control/IPC paths — never inside audio sample loops.
 */
export function estimateMessageBytes(msg: unknown): number {
  if (!msg || typeof msg !== 'object') return 0;
  const m = msg as Record<string, unknown>;
  let bytes = 64;
  if (Array.isArray(m.binaryChunks)) {
    for (let i = 0; i < m.binaryChunks.length; i++) {
      const ch = m.binaryChunks[i] as { data?: { byteLength?: number } } | undefined;
      bytes += 48 + (ch?.data?.byteLength ?? 0);
    }
  }
  if (m.left instanceof Float32Array) bytes += m.left.byteLength;
  if (m.right instanceof Float32Array) bytes += m.right.byteLength;
  if (m.type === 'telemetry') {
    bytes += 1536;
  } else if (m.type === 'initState') {
    bytes += 4096;
  } else if (m.type === 'universalRouting') {
    bytes += 2048;
  } else if (m.type === 'stats') {
    bytes += 512;
  }
  return bytes;
}

/** Off-RT calibration of `performance.now()` call cost in nanoseconds. */
export function measurePerformanceNowCostNs(iterations = 2000): number {
  const perf = typeof globalThis !== 'undefined' ? globalThis.performance : undefined;
  if (!perf || typeof perf.now !== 'function') return 0;
  const n = Math.max(100, iterations);
  const t0 = perf.now();
  let sink = 0;
  for (let i = 0; i < n; i++) {
    sink += perf.now();
  }
  const t1 = perf.now();
  if (sink < 0) return 0;
  return Math.max(0, ((t1 - t0) * 1e6) / (n + 2));
}

function fmtUs(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return `${v.toFixed(1)} µs`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/D';
  return `${v.toFixed(1)} %`;
}

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatForensicSummaryMarkdown(report: ForensicReport): string {
  const dspStats = report.worker?.workletProcess ?? report.workletOnly?.workletProcess;
  const wakeP99 = report.worker?.wakeLatency.p99Us ?? null;
  const flushMax =
    report.worker?.worklet.flushDirtyChunks.maxUs ??
    report.workletOnly?.flushDirtyChunks.maxUs ??
    null;
  const deadlineMisses =
    report.worker?.workletProcess.overBudgetCount ??
    report.workletOnly?.workletProcess.overBudgetCount ??
    0;
  const counters = report.worker?.worklet.dspCounters ?? report.workletOnly?.dspCounters;

  const lines: string[] = [
    `# Informe Forense de Rendimiento — TEAC 144`,
    ``,
    `- Fecha: ${report.generatedAtIso}`,
    `- Escenario: ${report.scenarioId ?? 'manual'}${report.scenarioLabel ? ` — ${report.scenarioLabel}` : ''}`,
    `- Commit app: ${report.metadata?.appCommit ?? 'unknown'} · Electron: ${report.metadata?.electronVersion ?? 'N/D'} · OS: ${report.metadata ? `${report.metadata.osPlatform} ${report.metadata.osRelease} (${report.metadata.arch})` : 'N/D'}`,
    `- Dispositivo ASIO: ${report.asioNative.deviceName ?? 'N/D'} (${report.asioNative.driverName ?? 'N/D'})`,
    `- Backend: ${report.backend}`,
    `- Sample rate / Buffer: ${report.sampleRateHz} Hz / ${report.blockFrames} muestras (presupuesto ${report.budgetUs.toFixed(1)} µs)`,
    `- Duración captura: ${(report.captureDurationMs / 1000).toFixed(2)} s${report.partialCapture ? ' (CAPTURA PARCIAL)' : ''}${report.targetCaptureDurationMs ? ` / objetivo ${(report.targetCaptureDurationMs / 1000).toFixed(0)} s` : ''}`,
    `- ECO UI: ${report.ecoUiEnabled === null ? 'N/D' : report.ecoUiEnabled ? 'ON' : 'OFF'} · Ventana minimizada: ${report.windowMinimized === null ? 'N/D' : report.windowMinimized ? 'SÍ' : 'NO'}`,
    ``,
    `| Métrica | Resultado |`,
    `|---|---|`,
    `| DSP p50 | ${fmtUs(dspStats?.p50Us)} |`,
    `| DSP p95 | ${fmtUs(dspStats?.p95Us)} |`,
    `| DSP p99 | ${fmtUs(dspStats?.p99Us)} |`,
    `| DSP máximo | ${fmtUs(dspStats?.maxUs)} |`,
    `| Worker wake latency p99 | ${fmtUs(wakeP99)} |`,
    `| Worker scheduleGap p99 / max | ${fmtUs(report.worker?.scheduleGap.p99Us)} / ${fmtUs(report.worker?.scheduleGap.maxUs)} |`,
    `| Worker pumpCycle p99 / max | ${fmtUs(report.worker?.pumpCycle.p99Us)} / ${fmtUs(report.worker?.pumpCycle.maxUs)} |`,
    `| Worker writeBlock p99 / max | ${fmtUs(report.worker?.writeBlock.p99Us)} / ${fmtUs(report.worker?.writeBlock.maxUs)} |`,
    `| ASIO callback avg / p95 / p99 / max | ${report.asioNative.available ? `${fmtUs(report.asioNative.callbackAvgUs)} / ${fmtUs(report.asioNative.callbackP95Us)} / ${fmtUs(report.asioNative.callbackP99Us)} / ${fmtUs(report.asioNative.callbackMaxUs)}` : 'N/D (sin ASIO activo)'} |`,
    `| ASIO callbacks duplex | ${report.asioNative.duplexBlocksProcessed ?? 'N/D'} |`,
    `| Underruns | ${report.asioNative.available ? report.asioNative.underruns : report.commSummary.sabRingUnderruns} |`,
    `| Overruns | ${report.asioNative.available ? report.asioNative.overruns : report.commSummary.sabRingOverruns} |`,
    `| Bloques fuera de deadline | ${deadlineMisses} |`,
    `| CPU Main (incl. worker_threads) | ${fmtPct(report.processCpu.mainPercent)} |`,
    `| CPU Renderer | ${fmtPct(report.processCpu.rendererPercent)} |`,
    `| CPU GPU | ${fmtPct(report.processCpu.gpuPercent)} |`,
    `| CPU Utility/Worker separado | ${fmtPct(report.processCpu.workerPercent)} |`,
    `| Tiempo máximo de flushDirtyChunks/tapeSync | ${fmtUs(flushMax)} |`,
  ];

  if (report.memory) {
    const mb = (b: number | null) => (b === null ? 'N/D' : `${(b / (1024 * 1024)).toFixed(1)} MB`);
    lines.push(
      ``,
      `## Memoria y GC (off-RT)`,
      `- Main RSS / Heap: ${mb(report.memory.mainRssBytes)} / ${mb(report.memory.mainHeapUsedBytes)} (${report.memory.mainGcEvents} eventos GC, ${report.memory.mainGcTotalMs.toFixed(1)} ms acum.)`,
      `- Main external / ArrayBuffers: ${mb(report.memory.mainExternalBytes)} / ${mb(report.memory.mainArrayBuffersBytes ?? null)}`,
      `- Worker heap / external / ArrayBuffers: ${mb(report.memory.workerHeapUsedBytes)} / ${mb(report.memory.workerExternalBytes ?? null)} / ${mb(report.memory.workerArrayBuffersBytes ?? null)}`,
      `- Renderer JS Heap: ${mb(report.memory.rendererHeapUsedBytes)}`,
      ...(report.memory.electronProcesses ?? []).map((p) =>
        `- Electron PID ${p.pid} (${p.type}${p.serviceName ? ` · ${p.serviceName}` : ''}) working set / private: ${p.workingSetSizeKb === null ? 'N/D' : `${(p.workingSetSizeKb / 1024).toFixed(1)} MB`} / ${mb(p.privateBytes)}`
      ),
      `- Nota: ${report.memory.note} RSS del Worker Thread es RSS del proceso compartido con Main; no sumar ambas cifras.`
    );
  }

  if (report.correlation) {
    const c = report.correlation;
    lines.push(
      ``,
      `## Correlación temporal monotónica (${c.clockSource})`,
      `- Eventos registrados: ${c.totalEvents} (descartados por ring lleno: ${c.droppedEvents})`,
      `- Conteos: dsp_slow=${c.countsByKind.dsp_slow}, deadline_miss=${c.countsByKind.worker_deadline_miss}, wake_high=${c.countsByKind.wake_high}, schedule_gap=${c.countsByKind.schedule_gap}, flush_dirty=${c.countsByKind.flush_dirty}, tape_sync=${c.countsByKind.tape_sync}, asio_underrun=${c.countsByKind.asio_underrun}, asio_overrun=${c.countsByKind.asio_overrun}, stale_drop=${c.countsByKind.sab_stale_drop}, render_overflow=${c.countsByKind.render_overflow}`,
      `- DSP lentos/misses con flushDirtyChunks/tapeSync ejecutado dentro del mismo bloque: ${c.overlappingFlushDuringSlowBlock}/${c.dspSlowOrMissCount}`,
      `- DSP lentos/misses precedidos por flushDirtyChunks: ≤10 ms=${c.precededByFlushWithin10ms}/${c.dspSlowOrMissCount}, ≤50 ms=${c.precededByFlushWithin50ms}/${c.dspSlowOrMissCount}`,
      `- DSP lentos/misses precedidos por tapeSync: ≤10 ms=${c.precededByTapeSyncWithin10ms}/${c.dspSlowOrMissCount}, ≤50 ms=${c.precededByTapeSyncWithin50ms}/${c.dspSlowOrMissCount}`,
      `- DSP lentos/misses precedidos por wake_high (≤10 ms): ${c.precededByWakeHighWithin10ms}/${c.dspSlowOrMissCount} · schedule_gap (≤10 ms): ${c.precededByScheduleGapWithin10ms}/${c.dspSlowOrMissCount}`,
      `- XRUNs (underrun/overrun) precedidos ≤50 ms por: flush=${c.xrunsPrecededByFlushWithin50ms}/${c.asioXrunCount}, dsp_miss=${c.xrunsPrecededByDspMissWithin50ms}/${c.asioXrunCount}, wake_high=${c.xrunsPrecededByWakeHighWithin50ms}/${c.asioXrunCount}`,
      `- *${c.note}*`
    );
    const evs = report.timelineEvents ?? [];
    if (evs.length > 0) {
      lines.push(``, `### Primeros eventos críticos cronológicos (máx 40 en resumen; todos en JSON/CSV)`);
      const critical = evs.slice(0, 40);
      lines.push(`| tRel (ms) | Evento | Duración (µs) | valA | valB |`, `|---:|---|---:|---:|---:|`);
      for (let i = 0; i < critical.length; i++) {
        const e = critical[i];
        lines.push(`| ${e.tRelMs.toFixed(2)} | ${e.kind} | ${e.durationUs.toFixed(1)} | ${e.valueA} | ${e.valueB} |`);
      }
    }
  }

  if (counters) {
    lines.push(
      ``,
      `## Contadores DSP internos`,
      `- Fast-path PLAY bloque: ${counters.blockPlayFastPathEntries} (pistas vacías: ${counters.blockPlayZeroTrackEntries})`,
      `- Caídas muestra a muestra: ${counters.sampleBySampleFallbacks}`,
      `- Lecturas de cinta: ${counters.tapeReadCalls} · Crosstalk: ${counters.crosstalkCalls}`,
      `- Cabezales dinámicos: ${counters.dynamicHeadCalls} · Grabación muestra a muestra: ${counters.recordSampleCalls}`,
      `- routingEngine.beginSampleFrame(): ${counters.beginSampleFrameCalls}`,
      `- MagneticTapeStage: block=${counters.tapeStageBlockCalls} (vacías=${counters.tapeStageZeroTrackBlockCalls}) · sample=${counters.tapeStageSampleCalls}`,
      `- Dolby B: block=${counters.dolbyBBlockCalls} (vacías=${counters.dolbyBZeroTrackBlockCalls}) · sample=${counters.dolbyBSampleCalls}`,
      `- Dolby B detalle: processSample=${counters.dolbyBProcessSampleCalls} · blockSamples=${counters.dolbyBProcessBlockSamples} · silenceZero=${counters.dolbyBSilenceFastPathZeroHits} · silenceQuiet=${counters.dolbyBSilenceFastPathQuietHits} · envCalcs=${counters.dolbyBEnvelopeCalcs} · coeffUpdates=${counters.dolbyBCoeffUpdates}`
    );
  }

  lines.push(
    ``,
    `## Comunicación y sincronización (separada)`,
    `- A. SAB audio: capturados=${report.commSummary.sabBlocksCaptured}, procesados=${report.commSummary.sabBlocksProcessed}, perdidos=${report.commSummary.sabBlocksMissed}, pendientes min/avg/max=${report.commSummary.sabRingPendingMin}/${report.commSummary.sabRingPendingAvg.toFixed(1)}/${report.commSummary.sabRingPendingMax}, vistas subarray=${report.commSummary.sabViewCreations}, copias efectivas=${report.commSummary.sabAudioSampleCopies}`,
    `- B. Control postMessage: ${report.commSummary.controlMessagesSent} msgs (${report.commSummary.controlMessagesPerSec.toFixed(1)} msg/s, ~${report.commSummary.controlBytesApprox} B)`,
    `- C. IPC: worker→main=${report.commSummary.ipcWorkerToMainCount} (${report.commSummary.ipcWorkerToMainBytes} B), main→renderer=${report.commSummary.ipcMainToRendererCount} (${report.commSummary.ipcMainToRendererBytes} B), renderer→main=${report.commSummary.ipcRendererToMainCount} (${report.commSummary.ipcRendererToMainBytes} B), Worklet duplicado con ASIO=${report.commSummary.audioWorkletMessagesWhileNativeCount} (${report.commSummary.audioWorkletMessagesWhileNativeBytes} B)`,
    `- D. tapeSync (RECORD): envíos=${report.commSummary.tapeSyncCount}, chunks=${report.commSummary.tapeSyncChunks}, bytes=${report.commSummary.tapeSyncBytes}, recibidos=${report.commSummary.tapeSyncReceivedCount} (${report.commSummary.tapeSyncReceivedBytes} B)`
  );

  if (report.findings.length > 0) {
    lines.push(``, `## Clasificación de hallazgos`);
    for (const f of report.findings) {
      lines.push(`- **[${f.classification}]** ${f.id} — ${f.label}: ${f.detail}`);
    }
  }

  if (report.limitations.length > 0) {
    lines.push(``, `## Limitaciones`);
    for (const l of report.limitations) {
      lines.push(`- ${l}`);
    }
  }

  return lines.join('\n');
}

export function formatForensicCsv(report: ForensicReport): string {
  const dspStats = report.worker?.workletProcess ?? report.workletOnly?.workletProcess;
  const kernelStats = report.worker?.worklet.kernelProcess ?? report.workletOnly?.kernelProcess;
  const resampleStats = report.worker?.worklet.resample ?? report.workletOnly?.resample;
  const flushStats =
    report.worker?.worklet.flushDirtyChunks ?? report.workletOnly?.flushDirtyChunks;
  const counters = report.worker?.worklet.dspCounters ?? report.workletOnly?.dspCounters;

  const rows: Array<[string, string, string | number | null, string]> = [
    ['meta', 'generatedAtIso', report.generatedAtIso, 'iso'],
    ['meta', 'scenarioId', report.scenarioId ?? 'manual', 'id'],
    ['meta', 'appCommit', report.metadata?.appCommit ?? 'unknown', 'git'],
    ['meta', 'electronVersion', report.metadata?.electronVersion ?? '', 'semver'],
    ['meta', 'osPlatform', report.metadata ? `${report.metadata.osPlatform} ${report.metadata.osRelease} ${report.metadata.arch}` : '', 'os'],
    ['meta', 'asioDeviceName', report.asioNative.deviceName ?? '', 'device'],
    ['meta', 'asioDriverName', report.asioNative.driverName ?? '', 'driver'],
    ['meta', 'backend', report.backend, 'mode'],
    ['meta', 'sampleRateHz', report.sampleRateHz, 'Hz'],
    ['meta', 'blockFrames', report.blockFrames, 'frames'],
    ['meta', 'budgetUs', report.budgetUs.toFixed(3), 'us'],
    ['meta', 'captureDurationMs', report.captureDurationMs.toFixed(1), 'ms'],
    ['meta', 'partialCapture', report.partialCapture ? 1 : 0, 'bool'],
    ['meta', 'ecoUiEnabled', report.ecoUiEnabled === null ? '' : report.ecoUiEnabled ? 1 : 0, 'bool'],
    ['meta', 'windowMinimized', report.windowMinimized === null ? '' : report.windowMinimized ? 1 : 0, 'bool'],
    ['dsp', 'workletProcess_count', dspStats?.count ?? 0, 'blocks'],
    ['dsp', 'workletProcess_avg', dspStats?.avgUs.toFixed(3) ?? 0, 'us'],
    ['dsp', 'workletProcess_p50', dspStats?.p50Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'workletProcess_p95', dspStats?.p95Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'workletProcess_p99', dspStats?.p99Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'workletProcess_max', dspStats?.maxUs.toFixed(3) ?? 0, 'us'],
    ['dsp', 'workletProcess_overBudget', dspStats?.overBudgetCount ?? 0, 'blocks'],
    ['dsp', 'kernelProcess_avg', kernelStats?.avgUs.toFixed(3) ?? 0, 'us'],
    ['dsp', 'kernelProcess_p50', kernelStats?.p50Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'kernelProcess_p95', kernelStats?.p95Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'kernelProcess_p99', kernelStats?.p99Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'kernelProcess_max', kernelStats?.maxUs.toFixed(3) ?? 0, 'us'],
    ['dsp', 'resample_count', resampleStats?.count ?? 0, 'blocks'],
    ['dsp', 'resample_avg', resampleStats?.avgUs.toFixed(3) ?? 0, 'us'],
    ['dsp', 'resample_p50', resampleStats?.p50Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'resample_p95', resampleStats?.p95Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'resample_p99', resampleStats?.p99Us.toFixed(3) ?? 0, 'us'],
    ['dsp', 'resample_max', resampleStats?.maxUs.toFixed(3) ?? 0, 'us'],
    ['worker', 'nativeWait_avg', report.worker?.nativeWait.avgUs.toFixed(3) ?? '', 'us'],
    ['worker', 'nativeWait_p50', report.worker?.nativeWait.p50Us.toFixed(3) ?? '', 'us'],
    ['worker', 'nativeWait_p95', report.worker?.nativeWait.p95Us.toFixed(3) ?? '', 'us'],
    ['worker', 'nativeWait_p99', report.worker?.nativeWait.p99Us.toFixed(3) ?? '', 'us'],
    ['worker', 'nativeWait_max', report.worker?.nativeWait.maxUs.toFixed(3) ?? '', 'us'],
    ['worker', 'wakeLatency_avg', report.worker?.wakeLatency.avgUs.toFixed(3) ?? '', 'us'],
    ['worker', 'wakeLatency_p50', report.worker?.wakeLatency.p50Us.toFixed(3) ?? '', 'us'],
    ['worker', 'wakeLatency_p95', report.worker?.wakeLatency.p95Us.toFixed(3) ?? '', 'us'],
    ['worker', 'wakeLatency_p99', report.worker?.wakeLatency.p99Us.toFixed(3) ?? '', 'us'],
    ['worker', 'wakeLatency_max', report.worker?.wakeLatency.maxUs.toFixed(3) ?? '', 'us'],
    ['worker', 'writeBlock_avg', report.worker?.writeBlock.avgUs.toFixed(3) ?? '', 'us'],
    ['worker', 'writeBlock_p50', report.worker?.writeBlock.p50Us.toFixed(3) ?? '', 'us'],
    ['worker', 'writeBlock_p95', report.worker?.writeBlock.p95Us.toFixed(3) ?? '', 'us'],
    ['worker', 'writeBlock_p99', report.worker?.writeBlock.p99Us.toFixed(3) ?? '', 'us'],
    ['worker', 'writeBlock_max', report.worker?.writeBlock.maxUs.toFixed(3) ?? '', 'us'],
    ['worker', 'pumpCycle_avg', report.worker?.pumpCycle.avgUs.toFixed(3) ?? '', 'us'],
    ['worker', 'pumpCycle_p50', report.worker?.pumpCycle.p50Us.toFixed(3) ?? '', 'us'],
    ['worker', 'pumpCycle_p95', report.worker?.pumpCycle.p95Us.toFixed(3) ?? '', 'us'],
    ['worker', 'pumpCycle_p99', report.worker?.pumpCycle.p99Us.toFixed(3) ?? '', 'us'],
    ['worker', 'pumpCycle_max', report.worker?.pumpCycle.maxUs.toFixed(3) ?? '', 'us'],
    ['worker', 'scheduleGap_avg', report.worker?.scheduleGap.avgUs.toFixed(3) ?? '', 'us'],
    ['worker', 'scheduleGap_p50', report.worker?.scheduleGap.p50Us.toFixed(3) ?? '', 'us'],
    ['worker', 'scheduleGap_p95', report.worker?.scheduleGap.p95Us.toFixed(3) ?? '', 'us'],
    ['worker', 'scheduleGap_p99', report.worker?.scheduleGap.p99Us.toFixed(3) ?? '', 'us'],
    ['worker', 'scheduleGap_max', report.worker?.scheduleGap.maxUs.toFixed(3) ?? '', 'us'],
    ['asio', 'available', report.asioNative.available ? 1 : 0, 'bool'],
    ['asio', 'callbackAvgUs', report.asioNative.callbackAvgUs.toFixed(3), 'us'],
    ['asio', 'callbackP95Us', report.asioNative.callbackP95Us.toFixed(3), 'us'],
    ['asio', 'callbackP99Us', report.asioNative.callbackP99Us.toFixed(3), 'us'],
    ['asio', 'callbackMaxUs', report.asioNative.callbackMaxUs.toFixed(3), 'us'],
    ['asio', 'duplexBlocksProcessed', report.asioNative.duplexBlocksProcessed ?? '', 'blocks'],
    ['asio', 'underruns', report.asioNative.underruns, 'count'],
    ['asio', 'overruns', report.asioNative.overruns, 'count'],
    ['tapeSync', 'flushDirtyChunks_count', flushStats?.count ?? 0, 'calls'],
    ['tapeSync', 'flushDirtyChunks_avg', flushStats?.avgUs.toFixed(3) ?? 0, 'us'],
    ['tapeSync', 'flushDirtyChunks_p99', flushStats?.p99Us.toFixed(3) ?? 0, 'us'],
    ['tapeSync', 'flushDirtyChunks_max', flushStats?.maxUs.toFixed(3) ?? 0, 'us'],
    ['tapeSync', 'bytes_sent', report.commSummary.tapeSyncBytes, 'bytes'],
    ['tapeSync', 'chunks_sent', report.commSummary.tapeSyncChunks, 'chunks'],
    ['comm', 'sabBlocksCaptured', report.commSummary.sabBlocksCaptured, 'blocks'],
    ['comm', 'sabBlocksProcessed', report.commSummary.sabBlocksProcessed, 'blocks'],
    ['comm', 'sabBlocksMissed', report.commSummary.sabBlocksMissed, 'blocks'],
    ['comm', 'sabRingPendingMin', report.commSummary.sabRingPendingMin, 'frames'],
    ['comm', 'sabRingPendingAvg', report.commSummary.sabRingPendingAvg.toFixed(1), 'frames'],
    ['comm', 'sabRingPendingMax', report.commSummary.sabRingPendingMax, 'frames'],
    ['comm', 'sabViewCreations', report.commSummary.sabViewCreations, 'views'],
    ['comm', 'sabAudioSampleCopies', report.commSummary.sabAudioSampleCopies, 'copies'],
    ['comm', 'controlMessagesSent', report.commSummary.controlMessagesSent, 'msgs'],
    ['comm', 'controlBytesApprox', report.commSummary.controlBytesApprox, 'bytes'],
    ['comm', 'ipcWorkerToMainCount', report.commSummary.ipcWorkerToMainCount, 'msgs'],
    ['comm', 'ipcWorkerToMainBytes', report.commSummary.ipcWorkerToMainBytes, 'bytes'],
    ['comm', 'ipcMainToRendererCount', report.commSummary.ipcMainToRendererCount, 'msgs'],
    ['comm', 'ipcMainToRendererBytes', report.commSummary.ipcMainToRendererBytes, 'bytes'],
    ['comm', 'ipcRendererToMainCount', report.commSummary.ipcRendererToMainCount, 'msgs'],
    ['comm', 'ipcRendererToMainBytes', report.commSummary.ipcRendererToMainBytes, 'bytes'],
    ['comm', 'audioWorkletMessagesWhileNativeCount', report.commSummary.audioWorkletMessagesWhileNativeCount, 'msgs'],
    ['comm', 'audioWorkletMessagesWhileNativeBytes', report.commSummary.audioWorkletMessagesWhileNativeBytes, 'bytes'],
    ['cpu', 'mainPercent', report.processCpu.mainPercent ?? '', '%'],
    ['cpu', 'rendererPercent', report.processCpu.rendererPercent ?? '', '%'],
    ['cpu', 'gpuPercent', report.processCpu.gpuPercent ?? '', '%'],
    ['cpu', 'workerPercent', report.processCpu.workerPercent ?? '', '%'],
    ['cpu', 'sampleCount', report.processCpu.sampleCount, 'samples'],
  ];

  if (report.memory) {
    rows.push(
      ['memory', 'mainRssBytes', report.memory.mainRssBytes ?? '', 'bytes'],
      ['memory', 'mainHeapUsedBytes', report.memory.mainHeapUsedBytes ?? '', 'bytes'],
      ['memory', 'mainExternalBytes', report.memory.mainExternalBytes ?? '', 'bytes'],
      ['memory', 'mainArrayBuffersBytes', report.memory.mainArrayBuffersBytes ?? '', 'bytes'],
      ['memory', 'mainGcEvents', report.memory.mainGcEvents, 'events'],
      ['memory', 'mainGcTotalMs', report.memory.mainGcTotalMs.toFixed(3), 'ms'],
      ['memory', 'workerHeapUsedBytes', report.memory.workerHeapUsedBytes ?? '', 'bytes'],
      ['memory', 'workerExternalBytes', report.memory.workerExternalBytes ?? '', 'bytes'],
      ['memory', 'workerArrayBuffersBytes', report.memory.workerArrayBuffersBytes ?? '', 'bytes'],
      ['memory', 'rendererHeapUsedBytes', report.memory.rendererHeapUsedBytes ?? '', 'bytes']
    );
    for (const p of report.memory.electronProcesses ?? []) {
      rows.push(
        ['electronProcess', `${p.pid}.workingSetSizeKb`, p.workingSetSizeKb ?? '', 'KB'],
        ['electronProcess', `${p.pid}.privateBytes`, p.privateBytes ?? '', 'bytes'],
        ['electronProcess', `${p.pid}.sharedBytes`, p.sharedBytes ?? '', 'bytes']
      );
    }
  }

  if (report.correlation) {
    const c = report.correlation;
    rows.push(
      ['correlation', 'totalEvents', c.totalEvents, 'events'],
      ['correlation', 'droppedEvents', c.droppedEvents, 'events'],
      ['correlation', 'overlappingFlushDuringSlowBlock', c.overlappingFlushDuringSlowBlock, 'events'],
      ['correlation', 'precededByFlushWithin10ms', c.precededByFlushWithin10ms, 'events'],
      ['correlation', 'precededByFlushWithin50ms', c.precededByFlushWithin50ms, 'events'],
      ['correlation', 'precededByTapeSyncWithin10ms', c.precededByTapeSyncWithin10ms, 'events'],
      ['correlation', 'precededByTapeSyncWithin50ms', c.precededByTapeSyncWithin50ms, 'events'],
      ['correlation', 'precededByWakeHighWithin10ms', c.precededByWakeHighWithin10ms, 'events'],
      ['correlation', 'precededByScheduleGapWithin10ms', c.precededByScheduleGapWithin10ms, 'events'],
      ['correlation', 'xrunsPrecededByFlushWithin50ms', c.xrunsPrecededByFlushWithin50ms, 'xruns'],
      ['correlation', 'xrunsPrecededByDspMissWithin50ms', c.xrunsPrecededByDspMissWithin50ms, 'xruns'],
      ['correlation', 'xrunsPrecededByWakeHighWithin50ms', c.xrunsPrecededByWakeHighWithin50ms, 'xruns']
    );
  }

  if (counters) {
    rows.push(
      ['dspInternal', 'blockPlayFastPathEntries', counters.blockPlayFastPathEntries, 'blocks'],
      ['dspInternal', 'blockPlayZeroTrackEntries', counters.blockPlayZeroTrackEntries, 'blocks'],
      ['dspInternal', 'sampleBySampleFallbacks', counters.sampleBySampleFallbacks, 'blocks'],
      ['dspInternal', 'tapeReadCalls', counters.tapeReadCalls, 'calls'],
      ['dspInternal', 'crosstalkCalls', counters.crosstalkCalls, 'calls'],
      ['dspInternal', 'dynamicHeadCalls', counters.dynamicHeadCalls, 'calls'],
      ['dspInternal', 'recordSampleCalls', counters.recordSampleCalls, 'samples'],
      ['dspInternal', 'beginSampleFrameCalls', counters.beginSampleFrameCalls, 'samples'],
      ['dspInternal', 'tapeStageBlockCalls', counters.tapeStageBlockCalls, 'calls'],
      ['dspInternal', 'tapeStageZeroTrackBlockCalls', counters.tapeStageZeroTrackBlockCalls, 'calls'],
      ['dspInternal', 'tapeStageSampleCalls', counters.tapeStageSampleCalls, 'calls'],
      ['dspInternal', 'dolbyBBlockCalls', counters.dolbyBBlockCalls, 'calls'],
      ['dspInternal', 'dolbyBZeroTrackBlockCalls', counters.dolbyBZeroTrackBlockCalls, 'calls'],
      ['dspInternal', 'dolbyBSampleCalls', counters.dolbyBSampleCalls, 'calls'],
      ['dspInternal', 'dolbyBProcessSampleCalls', counters.dolbyBProcessSampleCalls, 'calls'],
      ['dspInternal', 'dolbyBProcessBlockSamples', counters.dolbyBProcessBlockSamples, 'samples'],
      ['dspInternal', 'dolbyBSilenceFastPathZeroHits', counters.dolbyBSilenceFastPathZeroHits, 'hits'],
      ['dspInternal', 'dolbyBSilenceFastPathQuietHits', counters.dolbyBSilenceFastPathQuietHits, 'hits'],
      ['dspInternal', 'dolbyBEnvelopeCalcs', counters.dolbyBEnvelopeCalcs, 'calcs'],
      ['dspInternal', 'dolbyBCoeffUpdates', counters.dolbyBCoeffUpdates, 'updates']
    );
  }

  const out = ['category,metric,value,unit,tRelMs,durationUs,valA,valB'];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    out.push(`${csvEscape(r[0])},${csvEscape(r[1])},${csvEscape(r[2])},${csvEscape(r[3])},,,,`);
  }
  const events = report.timelineEvents ?? [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    out.push(
      `event,${csvEscape(e.kind)},${csvEscape(e.durationUs.toFixed(1))},us,${csvEscape(e.tRelMs.toFixed(3))},${csvEscape(e.durationUs.toFixed(1))},${csvEscape(e.valueA)},${csvEscape(e.valueB)}`
    );
  }
  return out.join('\n');
}
