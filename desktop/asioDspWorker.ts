import { parentPort, workerData } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import {
  WorkletProcessorCore,
  type WorkletInboundMessage,
  type WorkletOutboundMessage,
} from '../src/engine/WorkletProcessorCore';
import { collectTransferableBuffersFromMessage } from '../src/engine/workletTransfer';
import { loadExternalPacks } from '../src/cartridges/effects/packRegistry';
import {
  ASIO_MAX_BLOCK_FRAMES,
  SAB_CTRL,
  type AsioWorkerCommand,
  type AsioWorkerEvent,
  type AsioWorkerInitData,
  type AsioWorkerStats,
} from './asioSharedLayout';
import { createStudioAux } from './studioAux';
import {
  createEmptyCommCounters,
  estimateMessageBytes,
  FORENSIC_EVENT_KIND_CODE,
  ForensicEventRing,
  ForensicTimingRing,
  measurePerformanceNowCostNs,
  type ForensicWorkerSnapshot,
} from '../src/engine/ForensicInstrumentation';

const initData = workerData as AsioWorkerInitData;
loadExternalPacks(initData.effectPackSources ?? []);
const port = parentPort;
if (!port) {
  throw new Error('asioDspWorker must be executed inside a Node.js worker_threads Worker.');
}

const ctrl = new Int32Array(initData.ctrlSab);
const captureData = new Float32Array(initData.captureSab);
const renderData = new Float32Array(initData.renderSab);
const inCh = initData.inputChannels;
const outCh = initData.outputChannels;
const cap = initData.capacityFrames;
const mask = cap - 1;

// Real ASIO mode requires native waitForCaptureBlock (SetEvent on Win32 / eventfd on Linux).
// Only standalone software tests (addonPath === null && requireNativeWait === false) use the timed fallback.
const requireNativeWait = initData.requireNativeWait ?? initData.addonPath !== null;
const FALLBACK_POLL_INTERVAL_MS = 4;
let nativeWaitForCapture: ((lastSeq: number, timeoutMs: number) => boolean) | null = null;
let nativeWaitError: string | null = null;
if (initData.addonPath) {
  try {
    const req = createRequire(__filename);
    const addon = req(initData.addonPath) as {
      waitForCaptureBlock?: (lastSeq: number, timeoutMs: number) => boolean;
    };
    if (typeof addon.waitForCaptureBlock === 'function') {
      nativeWaitForCapture = addon.waitForCaptureBlock.bind(addon);
    } else {
      nativeWaitError = `Addon ASIO en ${initData.addonPath} no exporta waitForCaptureBlock().`;
    }
  } catch (err) {
    nativeWaitError = `No se pudo cargar el addon ASIO en ${initData.addonPath}: ${
      err instanceof Error ? err.message : String(err)
    }`;
  }
} else if (requireNativeWait) {
  nativeWaitError = 'Falta addonPath para inicializar waitForCaptureBlock() en el worker ASIO.';
}
const nativeWaitAvailable = nativeWaitForCapture !== null;

function postEvent(ev: AsioWorkerEvent): void {
  let transfers: ArrayBuffer[] = [];
  if (ev.type === 'outbound') {
    if (forensicEnabled) {
      fControlMsgsSent += 1;
      fControlBytesSent += estimateMessageBytes(ev.message);
      const m = ev.message as { type?: string; binaryChunks?: Array<{ data?: { byteLength?: number } }> } | undefined;
      if (m && m.type === 'tapeSync' && Array.isArray(m.binaryChunks)) {
        fTapeSyncCount += 1;
        fTapeSyncChunks += m.binaryChunks.length;
        for (let i = 0; i < m.binaryChunks.length; i++) {
          fTapeSyncBytes += m.binaryChunks[i]?.data?.byteLength ?? 0;
        }
      }
    }
    transfers = collectTransferableBuffersFromMessage(ev.message);
  } else if (forensicEnabled && ev.type !== 'forensicSnapshot') {
    fControlMsgsSent += 1;
    fControlBytesSent += estimateMessageBytes(ev);
  }
  if (transfers.length > 0) {
    port!.postMessage(ev, transfers);
  } else {
    port!.postMessage(ev);
  }
}

// La pantalla dibuja los medidores 10 veces por segundo: con 20 envíos sobra, y son menos copias en el hilo de audio.
const ASIO_TELEMETRY_HZ = 20;

// Single authoritative TEAC 144 DSP engine — zero duplicate or simplified DSP implementation.
let core = new WorkletProcessorCore(
  initData.deviceSampleRate,
  (msg: WorkletOutboundMessage) => {
    postEvent({ type: 'outbound', message: msg });
  },
  undefined,
  'teac-144',
  {
    projectSampleRate: initData.projectSampleRate,
    performanceProfile: 'balanced',
    telemetryRateHz: ASIO_TELEMETRY_HZ,
    deferAuxToHost: true,
  }
);

// Pre-allocated audio scratch buffers (zero heap allocation inside steady-state DSP loop)
const inScratch: Float32Array[] = Array.from(
  { length: inCh },
  () => new Float32Array(ASIO_MAX_BLOCK_FRAMES)
);
const outScratchL = new Float32Array(ASIO_MAX_BLOCK_FRAMES);
const outScratchR = new Float32Array(ASIO_MAX_BLOCK_FRAMES);
const inSliceViews: Float32Array[] = inScratch.map((b) => b.subarray(0, initData.blockFrames));
let outSliceL = outScratchL.subarray(0, initData.blockFrames);
let outSliceR = outScratchR.subarray(0, initData.blockFrames);

let activeBlockFrames = Math.max(32, Math.min(ASIO_MAX_BLOCK_FRAMES, initData.blockFrames));
let activeSampleRateHz = initData.deviceSampleRate;
let running = false;
let shuttingDown = false;
let lastSeenSeq = 0;

// Fixed-capacity rolling DSP timing collector (zero per-block allocation)
const TIMING_WINDOW = 256;
const timingSamples = new Float64Array(TIMING_WINDOW);
const sortedScratch = new Float64Array(TIMING_WINDOW);
let timingWriteIdx = 0;
let timingCount = 0;
let timingMaxUs = 0;
let processedBlocks = 0;
let lastStatsPostMs = 0;
const STATS_POST_INTERVAL_MS = 150;
let lastBlockDspUs = 0;

const studioAux = createStudioAux(initData.deviceSampleRate, (message) =>
  port!.postMessage({ type: 'outbound', message }, [message.samples.buffer as ArrayBuffer])
);

function studioTapeSeconds(): number | null {
  const transport = core.getTransport();
  const state = transport.getState();
  if (state !== 'PLAY' && state !== 'RECORD') return null;
  return transport.getPositionMeters() / transport.getSpeedMetersPerSec();
}

// Bounded auxiliary work scheduler (coalesced requestTapeSync + mixdown/tapeSync continuations)
interface CoalescedSyncRequest {
  pending: boolean;
  full: boolean;
  retryUnacked: boolean;
  requestIds: string[];
}
const MAX_COALESCED_REQ_IDS = 32;
const pendingSyncRequests: {
  primary: CoalescedSyncRequest;
  secondary: CoalescedSyncRequest;
} = {
  primary: { pending: false, full: false, retryUnacked: false, requestIds: [] },
  secondary: { pending: false, full: false, retryUnacked: false, requestIds: [] },
};
let skippedAuxCycles = 0;
const MAX_AUX_SKIP_CYCLES = 8; // Anti-starvation cap under sustained load
let auxPumpTimer: NodeJS.Timeout | null = null;
let auxRoundRobin = 0; // Alternates tapeSync vs mixdown when both are pending

const waitSamples = new Float64Array(TIMING_WINDOW);
const waitSortedScratch = new Float64Array(TIMING_WINDOW);
let waitWriteIdx = 0;
let waitCount = 0;
let waitMaxUs = 0;

// Forensic instrumentation (off by default, preallocated 32768-slot rings = ~87s @ 48k/128)
let forensicEnabled = false;
let forensicStartMs = 0;
let fTimerCalls = 0;
let fTimerCostNs = 0;
let fMaxOverheadUs = 0;
const fNativeWaitRing = new ForensicTimingRing(32768);
const fWakeLatencyRing = new ForensicTimingRing(32768);
const fWorkletProcessRing = new ForensicTimingRing(32768);
const fWriteBlockRing = new ForensicTimingRing(32768);
const fPumpCycleRing = new ForensicTimingRing(32768);
const fScheduleGapRing = new ForensicTimingRing(32768);
const fEventRing = new ForensicEventRing(4096);
let fLastPumpEntryMs = 0;
let fPendingWakeReturnMs = 0;
let fLastUnderruns = 0;
let fLastOverruns = 0;
let fLastStaleDrops = 0;
let fLastRenderOverflows = 0;
let fSabBlocksCaptured = 0;
let fSabBlocksProcessed = 0;
let fSabCaptureSeqLast = 0;
let fSabBlocksMissed = 0;
let fSabRingPendingMin = Infinity;
let fSabRingPendingMax = 0;
let fSabRingPendingSum = 0;
let fSabRingPendingSamples = 0;
let fSabViewCreations = 0;
let fSabAudioSampleCopies = 0;
let fControlMsgsSent = 0;
let fControlBytesSent = 0;
let fTapeSyncCount = 0;
let fTapeSyncChunks = 0;
let fTapeSyncBytes = 0;

core.setSharedForensicEventRing(fEventRing);

function resetForensicWorker(): void {
  forensicStartMs = performance.now();
  fTimerCalls = 0;
  fMaxOverheadUs = 0;
  fNativeWaitRing.reset();
  fWakeLatencyRing.reset();
  fWorkletProcessRing.reset();
  fWriteBlockRing.reset();
  fPumpCycleRing.reset();
  fScheduleGapRing.reset();
  fEventRing.reset(forensicStartMs);
  fLastPumpEntryMs = 0;
  fPendingWakeReturnMs = 0;
  fLastUnderruns = Atomics.load(ctrl, SAB_CTRL.UNDERRUNS) >>> 0;
  fLastOverruns = Atomics.load(ctrl, SAB_CTRL.OVERRUNS) >>> 0;
  fLastStaleDrops = Atomics.load(ctrl, SAB_CTRL.CAPTURE_STALE_DROPS) >>> 0;
  fLastRenderOverflows = Atomics.load(ctrl, SAB_CTRL.RENDER_OVERFLOW_DROPS) >>> 0;
  fSabBlocksCaptured = 0;
  fSabBlocksProcessed = 0;
  fSabCaptureSeqLast = Atomics.load(ctrl, SAB_CTRL.CAPTURE_WRITE_SEQ) >>> 0;
  fSabBlocksMissed = 0;
  fSabRingPendingMin = Infinity;
  fSabRingPendingMax = 0;
  fSabRingPendingSum = 0;
  fSabRingPendingSamples = 0;
  fSabViewCreations = 0;
  fSabAudioSampleCopies = 0;
  fControlMsgsSent = 0;
  fControlBytesSent = 0;
  fTapeSyncCount = 0;
  fTapeSyncChunks = 0;
  fTapeSyncBytes = 0;
  core.setSharedForensicEventRing(fEventRing);
  core.resetForensicStats();
}

function setForensicWorkerEnabled(enabled: boolean): void {
  const next = Boolean(enabled);
  if (next && !forensicEnabled) {
    fTimerCostNs = measurePerformanceNowCostNs(1000);
    resetForensicWorker();
  }
  forensicEnabled = next;
  core.setSharedForensicEventRing(fEventRing);
  core.setForensicEnabled(next);
}

function buildForensicWorkerSnapshot(): ForensicWorkerSnapshot {
  const elapsedMs = forensicStartMs > 0 ? Math.max(0, performance.now() - forensicStartMs) : 0;
  const budgetUs = activeSampleRateHz > 0 ? (activeBlockFrames * 1e6) / activeSampleRateHz : 2666.667;
  const comm = createEmptyCommCounters();
  comm.sabBlocksCaptured = fSabBlocksCaptured;
  comm.sabBlocksProcessed = fSabBlocksProcessed;
  comm.sabCaptureSeqLast = fSabCaptureSeqLast;
  comm.sabBlocksMissed = fSabBlocksMissed;
  comm.sabRingPendingMin = Number.isFinite(fSabRingPendingMin) ? fSabRingPendingMin : 0;
  comm.sabRingPendingAvg = fSabRingPendingSamples > 0 ? fSabRingPendingSum / fSabRingPendingSamples : 0;
  comm.sabRingPendingMax = fSabRingPendingMax;
  comm.sabRingPendingSamples = fSabRingPendingSamples;
  comm.sabRingUnderruns = Atomics.load(ctrl, SAB_CTRL.UNDERRUNS) >>> 0;
  comm.sabRingOverruns = Atomics.load(ctrl, SAB_CTRL.OVERRUNS) >>> 0;
  comm.sabViewCreations = fSabViewCreations;
  comm.sabAudioSampleCopies = fSabAudioSampleCopies;
  comm.controlMessagesSent = fControlMsgsSent;
  comm.controlBytesApprox = fControlBytesSent;
  comm.controlMessagesPerSec = elapsedMs > 0 ? (fControlMsgsSent * 1000) / elapsedMs : 0;
  comm.tapeSyncCount = fTapeSyncCount;
  comm.tapeSyncChunks = fTapeSyncChunks;
  comm.tapeSyncBytes = fTapeSyncBytes;
  const workletProcess = fWorkletProcessRing.computeStats();
  const totalTrackedOverheadUs = (fTimerCalls * fTimerCostNs) / 1000;
  let workerMemory: ForensicWorkerSnapshot['workerMemory'] = null;
  try {
    const mu = process.memoryUsage();
    workerMemory = {
      rssBytes: mu.rss,
      heapUsedBytes: mu.heapUsed,
      heapTotalBytes: mu.heapTotal,
    };
  } catch {
    workerMemory = null;
  }
  return {
    enabled: forensicEnabled,
    sampleRateHz: activeSampleRateHz,
    blockFrames: activeBlockFrames,
    budgetUs,
    elapsedMs,
    nativeWait: fNativeWaitRing.computeStats(),
    wakeLatency: fWakeLatencyRing.computeStats(),
    workletProcess,
    writeBlock: fWriteBlockRing.computeStats(),
    pumpCycle: fPumpCycleRing.computeStats(),
    scheduleGap: fScheduleGapRing.computeStats(),
    comm,
    worklet: core.getForensicSnapshot(),
    overhead: {
      timerCallsCount: fTimerCalls,
      measuredTimerCostNsPerCall: fTimerCostNs,
      totalTrackedOverheadUs,
      avgOverheadPerBlockUs: workletProcess.count > 0 ? totalTrackedOverheadUs / workletProcess.count : 0,
      maxOverheadPerBlockUs: fMaxOverheadUs,
    },
    timelineEvents: fEventRing.drainChronological(),
    droppedTimelineEvents: fEventRing.getDroppedCount(),
    workerMemory,
  };
}

function updateSliceViews(blockFrames: number): void {
  activeBlockFrames = Math.max(32, Math.min(ASIO_MAX_BLOCK_FRAMES, blockFrames));
  for (let ch = 0; ch < inCh; ch++) {
    inSliceViews[ch] = inScratch[ch].subarray(0, activeBlockFrames);
  }
  outSliceL = outScratchL.subarray(0, activeBlockFrames);
  outSliceR = outScratchR.subarray(0, activeBlockFrames);
}

function resetWorkerStats(): void {
  timingWriteIdx = 0;
  timingCount = 0;
  timingMaxUs = 0;
  processedBlocks = 0;
  lastStatsPostMs = 0;
  timingSamples.fill(0);
  waitWriteIdx = 0;
  waitCount = 0;
  waitMaxUs = 0;
  waitSamples.fill(0);
}

function recordDspUs(elapsedUs: number): void {
  timingSamples[timingWriteIdx] = elapsedUs;
  timingWriteIdx = (timingWriteIdx + 1) % TIMING_WINDOW;
  if (timingCount < TIMING_WINDOW) timingCount += 1;
  if (elapsedUs > timingMaxUs) timingMaxUs = elapsedUs;
  processedBlocks += 1;
}

function recordWaitUs(elapsedUs: number): void {
  if (!(elapsedUs >= 0) || !Number.isFinite(elapsedUs)) return;
  waitSamples[waitWriteIdx] = elapsedUs;
  waitWriteIdx = (waitWriteIdx + 1) % TIMING_WINDOW;
  if (waitCount < TIMING_WINDOW) waitCount += 1;
  if (elapsedUs > waitMaxUs) waitMaxUs = elapsedUs;
}

function availableCaptureFrames(): number {
  const w = Atomics.load(ctrl, SAB_CTRL.CAPTURE_WRITE_IDX) >>> 0;
  const r = Atomics.load(ctrl, SAB_CTRL.CAPTURE_READ_IDX) >>> 0;
  return (w - r) >>> 0;
}

function buildWorkerStats(): AsioWorkerStats {
  let sabCaptureWaitAvgUs = 0;
  let sabCaptureWaitP99Us = 0;
  if (waitCount > 0) {
    let wSum = 0;
    for (let i = 0; i < waitCount; i++) {
      const v = waitSamples[i];
      waitSortedScratch[i] = v;
      wSum += v;
    }
    const wView = waitSortedScratch.subarray(0, waitCount);
    wView.sort();
    sabCaptureWaitAvgUs = wSum / waitCount;
    sabCaptureWaitP99Us = wView[Math.min(waitCount - 1, Math.floor(waitCount * 0.99))];
  }

  const dspBudgetUs = activeSampleRateHz > 0 ? (activeBlockFrames * 1e6) / activeSampleRateHz : 2666.7;
  const n = timingCount;
  if (n === 0) {
    return {
      dspAvgUs: 0,
      dspP95Us: 0,
      dspP99Us: 0,
      dspMaxUs: 0,
      dspWindowMaxUs: 0,
      dspBudgetUs,
      dspCpuLoadPercent: 0,
      dspJitterUs: 0,
      sabCaptureWaitAvgUs,
      sabCaptureWaitP99Us,
      sabCaptureWaitMaxUs: waitMaxUs,
      processedBlocks,
      captureSabStaleDrops: Atomics.load(ctrl, SAB_CTRL.CAPTURE_STALE_DROPS) >>> 0,
      renderSabOverflowDrops: Atomics.load(ctrl, SAB_CTRL.RENDER_OVERFLOW_DROPS) >>> 0,
      workerDeadlineMisses: Atomics.load(ctrl, SAB_CTRL.WORKER_DEADLINE_MISSES) >>> 0,
      nativeWaitAvailable,
      nativeWaitError,
    };
  }
  let sum = 0;
  let mean = 0;
  let m2 = 0;
  let windowMaxUs = 0;
  for (let i = 0; i < n; i++) {
    const v = timingSamples[i];
    sortedScratch[i] = v;
    sum += v;
    if (v > windowMaxUs) windowMaxUs = v;
    const d = v - mean;
    mean += d / (i + 1);
    m2 += d * (v - mean);
  }
  const view = sortedScratch.subarray(0, n);
  view.sort();
  const dspAvgUs = sum / n;
  const dspCpuLoadPercent = dspBudgetUs > 0 ? (dspAvgUs / dspBudgetUs) * 100 : 0;
  return {
    dspAvgUs,
    dspP95Us: view[Math.min(n - 1, Math.floor(n * 0.95))],
    dspP99Us: view[Math.min(n - 1, Math.floor(n * 0.99))],
    dspMaxUs: timingMaxUs,
    dspWindowMaxUs: windowMaxUs,
    dspBudgetUs,
    dspCpuLoadPercent,
    dspJitterUs: n > 1 ? Math.sqrt(m2 / (n - 1)) : 0,
    sabCaptureWaitAvgUs,
    sabCaptureWaitP99Us,
    sabCaptureWaitMaxUs: waitMaxUs,
    processedBlocks,
    captureSabStaleDrops: Atomics.load(ctrl, SAB_CTRL.CAPTURE_STALE_DROPS) >>> 0,
    renderSabOverflowDrops: Atomics.load(ctrl, SAB_CTRL.RENDER_OVERFLOW_DROPS) >>> 0,
    workerDeadlineMisses: Atomics.load(ctrl, SAB_CTRL.WORKER_DEADLINE_MISSES) >>> 0,
    nativeWaitAvailable,
    nativeWaitError,
  };
}

function readCaptureBlock(frames: number): boolean {
  const w = Atomics.load(ctrl, SAB_CTRL.CAPTURE_WRITE_IDX) >>> 0;
  let r = Atomics.load(ctrl, SAB_CTRL.CAPTURE_READ_IDX) >>> 0;
  let avail = (w - r) >>> 0;
  if (avail < frames) return false;

  // La entrada atrasada se procesa toda: descartarla dejaba cortes grabados en la toma. El retardo no
  // se acumula porque la cola de salida se recorta aparte. Solo se descarta ante un atasco enorme.
  const maxQueue = cap >> 1;
  if (avail > maxQueue) {
    const dropBlocks = Math.floor((avail - frames) / frames);
    const dropFrames = dropBlocks * frames;
    r = (r + dropFrames) >>> 0;
    Atomics.store(ctrl, SAB_CTRL.CAPTURE_READ_IDX, r | 0);
    Atomics.add(ctrl, SAB_CTRL.CAPTURE_STALE_DROPS, dropBlocks);
    avail = (w - r) >>> 0;
    if (avail < frames) return false;
  }

  const start = r & mask;
  const firstPart = Math.min(frames, cap - start);
  const secondPart = frames - firstPart;

  if (forensicEnabled) {
    if (avail < fSabRingPendingMin) fSabRingPendingMin = avail;
    if (avail > fSabRingPendingMax) fSabRingPendingMax = avail;
    fSabRingPendingSum += avail;
    fSabRingPendingSamples += 1;
  }

  for (let ch = 0; ch < inCh; ch++) {
    const planeOffset = ch * cap;
    const dst = inSliceViews[ch];
    if (forensicEnabled) {
      fSabViewCreations += 1;
      fSabAudioSampleCopies += firstPart;
    }
    dst.set(captureData.subarray(planeOffset + start, planeOffset + start + firstPart), 0);
    if (secondPart > 0) {
      if (forensicEnabled) {
        fSabViewCreations += 1;
        fSabAudioSampleCopies += secondPart;
      }
      dst.set(captureData.subarray(planeOffset, planeOffset + secondPart), firstPart);
    }
  }

  Atomics.store(ctrl, SAB_CTRL.CAPTURE_READ_IDX, ((r + frames) >>> 0) | 0);
  return true;
}

/** Bloques seguidos con cola de más antes de recortar (evita recortar por una carrera puntual). */
const RENDER_EXCESS_TOLERANCE_BLOCKS = 32;
let excessRenderBlocks = 0;
let deficitRenderBlocks = 0;
function writeRenderBlock(frames: number): boolean {
  let w = Atomics.load(ctrl, SAB_CTRL.RENDER_WRITE_IDX) >>> 0;
  const r = Atomics.load(ctrl, SAB_CTRL.RENDER_READ_IDX) >>> 0;
  const freeFrames = (cap - ((w - r) >>> 0)) >>> 0;
  if (freeFrames < frames) {
    Atomics.add(ctrl, SAB_CTRL.RENDER_OVERFLOW_DROPS, 1);
    return false;
  }

  // La salida no se vacía sola: la placa consume un bloque por callback, así que todo bloque
  // que quede encolado de más es retardo permanente. Se descarta para volver al mínimo.
  const queued = (w - r) >>> 0;
  excessRenderBlocks = queued >= frames * 3 ? excessRenderBlocks + 1 : 0;
  if (queued >= frames * 4 || excessRenderBlocks >= RENDER_EXCESS_TOLERANCE_BLOCKS) {
    excessRenderBlocks = 0;
    Atomics.add(ctrl, SAB_CTRL.RENDER_OVERFLOW_DROPS, 1);
    return false;
  }
  // Tampoco puede quedar corta: el bloque de reserva absorbe los tirones al mover controles
  // y la grabación compensa exactamente tres bloques (NATIVE_PIPELINE_QUEUE_BLOCKS).
  deficitRenderBlocks = queued < frames * 2 ? deficitRenderBlocks + 1 : 0;
  const padFrames = deficitRenderBlocks >= RENDER_EXCESS_TOLERANCE_BLOCKS ? frames : 0;
  if (padFrames > 0) {
    deficitRenderBlocks = 0;
    for (let ch = 0; ch < Math.min(outCh, 2); ch++) {
      for (let i = 0; i < padFrames; i++) renderData[ch * cap + ((w + i) & mask)] = 0;
    }
    w = (w + padFrames) >>> 0;
  }

  const start = w & mask;
  const firstPart = Math.min(frames, cap - start);
  const secondPart = frames - firstPart;

  if (outCh >= 1) {
    if (forensicEnabled) {
      fSabViewCreations += 1;
      fSabAudioSampleCopies += firstPart;
    }
    renderData.set(outSliceL.subarray(0, firstPart), start);
    if (secondPart > 0) {
      if (forensicEnabled) {
        fSabViewCreations += 1;
        fSabAudioSampleCopies += secondPart;
      }
      renderData.set(outSliceL.subarray(firstPart, frames), 0);
    }
  }
  if (outCh >= 2) {
    const planeR = cap;
    if (forensicEnabled) {
      fSabViewCreations += 1;
      fSabAudioSampleCopies += firstPart;
    }
    renderData.set(outSliceR.subarray(0, firstPart), planeR + start);
    if (secondPart > 0) {
      if (forensicEnabled) {
        fSabViewCreations += 1;
        fSabAudioSampleCopies += secondPart;
      }
      renderData.set(outSliceR.subarray(firstPart, frames), planeR);
    }
  }

  Atomics.store(ctrl, SAB_CTRL.RENDER_WRITE_IDX, ((w + frames) >>> 0) | 0);
  Atomics.add(ctrl, SAB_CTRL.RENDER_WRITE_SEQ, 1);
  return true;
}

function drainPendingCaptureBlocks(): number {
  const budgetUs = activeSampleRateHz > 0 ? (activeBlockFrames * 1e6) / activeSampleRateHz : 2666.7;
  let drained = 0;
  while (readCaptureBlock(activeBlockFrames)) {
    const t0 = performance.now();
    if (forensicEnabled) {
      fTimerCalls += 1;
      if (fPendingWakeReturnMs > 0) {
        const wakeUs = (t0 - fPendingWakeReturnMs) * 1000;
        fWakeLatencyRing.recordUs(wakeUs, budgetUs);
        if (wakeUs > budgetUs * 0.5 || wakeUs >= 1000) {
          fEventRing.record(FORENSIC_EVENT_KIND_CODE.wake_high, t0, wakeUs, activeBlockFrames, 0);
        }
        fPendingWakeReturnMs = 0;
      }
    }
    try {
      core.process(inSliceViews, outSliceL, outSliceR, activeBlockFrames);
      studioAux.process(inSliceViews, outSliceL, outSliceR, activeBlockFrames, studioTapeSeconds);
    } catch (err) {
      outSliceL.fill(0);
      outSliceR.fill(0);
      postEvent({
        type: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
    const tAfterDsp = performance.now();
    const elapsedUs = (tAfterDsp - t0) * 1000;
    lastBlockDspUs = elapsedUs;
    recordDspUs(elapsedUs);
    if (elapsedUs > budgetUs) {
      Atomics.add(ctrl, SAB_CTRL.WORKER_DEADLINE_MISSES, 1);
    }
    writeRenderBlock(activeBlockFrames);
    if (forensicEnabled) {
      const tAfterWrite = performance.now();
      fWorkletProcessRing.recordUs(elapsedUs, budgetUs);
      fWriteBlockRing.recordUs((tAfterWrite - tAfterDsp) * 1000, budgetUs);
      if (elapsedUs > budgetUs) {
        fEventRing.record(
          FORENSIC_EVENT_KIND_CODE.worker_deadline_miss,
          t0,
          elapsedUs,
          activeBlockFrames,
          budgetUs
        );
      } else if (elapsedUs > budgetUs * 0.5 || elapsedUs >= 1000) {
        fEventRing.record(
          FORENSIC_EVENT_KIND_CODE.dsp_slow,
          t0,
          elapsedUs,
          activeBlockFrames,
          budgetUs
        );
      }
      fSabBlocksProcessed += 1;
      fTimerCalls += 2;
      const estOverheadUs = (fTimerCostNs * 6) / 1000;
      if (estOverheadUs > fMaxOverheadUs) fMaxOverheadUs = estOverheadUs;
    }
    drained += 1;
  }
  return drained;
}

let pollTimer: NodeJS.Immediate | null = null;
let backoffTimer: NodeJS.Timeout | null = null;
let consecutiveEmptyWakes = 0;

function clearScheduledTimers(): void {
  if (pollTimer) {
    clearImmediate(pollTimer);
    pollTimer = null;
  }
  if (backoffTimer) {
    clearTimeout(backoffTimer);
    backoffTimer = null;
  }
  if (auxPumpTimer) {
    clearTimeout(auxPumpTimer);
    auxPumpTimer = null;
  }
}

function resetCoalescedSyncRequests(): void {
  pendingSyncRequests.primary.pending = false;
  pendingSyncRequests.primary.full = false;
  pendingSyncRequests.primary.retryUnacked = false;
  pendingSyncRequests.primary.requestIds.length = 0;
  pendingSyncRequests.secondary.pending = false;
  pendingSyncRequests.secondary.full = false;
  pendingSyncRequests.secondary.retryUnacked = false;
  pendingSyncRequests.secondary.requestIds.length = 0;
  skippedAuxCycles = 0;
}

function hasAnyCoalescedSyncRequest(): boolean {
  return pendingSyncRequests.primary.pending || pendingSyncRequests.secondary.pending;
}

function hasAnyAuxiliaryWork(): boolean {
  return hasAnyCoalescedSyncRequest() || core.hasPendingAuxWork();
}

function enqueueCoalescedSyncRequest(msg: Extract<WorkletInboundMessage, { type: 'requestTapeSync' }>): void {
  const deck = msg.deck === 'secondary' ? 'secondary' : 'primary';
  const slot = pendingSyncRequests[deck];
  slot.pending = true;
  if (msg.full) slot.full = true;
  if (msg.retryUnacked) slot.retryUnacked = true;
  if (msg.requestId && !slot.requestIds.includes(msg.requestId)) {
    if (slot.requestIds.length >= MAX_COALESCED_REQ_IDS) {
      slot.requestIds.shift();
    }
    slot.requestIds.push(msg.requestId);
  }
  if (!running && !shuttingDown) {
    scheduleIdleAuxPump();
  }
}

function runSingleAuxiliaryStep(): boolean {
  // Strictly at most ONE bounded auxiliary batch per event-loop cycle.
  const trySyncRequest = (): boolean => {
    for (const deck of ['primary', 'secondary'] as const) {
      const slot = pendingSyncRequests[deck];
      if (!slot.pending) continue;
      const reqId = slot.requestIds.length > 0 ? slot.requestIds.shift() : undefined;
      const full = slot.full;
      const retryUnacked = slot.retryUnacked;
      // Only clear pending flag when all coalesced requestIds have been dispatched into core.
      if (slot.requestIds.length === 0) {
        slot.pending = false;
      }
      slot.full = false;
      slot.retryUnacked = false;
      core.handleMessage({
        type: 'requestTapeSync',
        requestId: reqId,
        full,
        deck,
        retryUnacked,
      });
      return true;
    }
    return false;
  };

  if (auxRoundRobin === 0) {
    auxRoundRobin = 1;
    if (trySyncRequest()) return true;
    if (core.pumpPendingTapeSync(undefined, 1) > 0) return true;
    if (core.pumpPendingMixdownBatch(1) > 0) return true;
    return false;
  }
  auxRoundRobin = 0;
  if (core.pumpPendingMixdownBatch(1) > 0) return true;
  if (trySyncRequest()) return true;
  if (core.pumpPendingTapeSync(undefined, 1) > 0) return true;
  return false;
}

function scheduleIdleAuxPump(): void {
  if (auxPumpTimer || shuttingDown || running) return;
  if (!hasAnyAuxiliaryWork()) return;
  auxPumpTimer = setTimeout(() => {
    auxPumpTimer = null;
    if (shuttingDown || running) return;
    try {
      runSingleAuxiliaryStep();
    } catch (err) {
      postEvent({
        type: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
    if (hasAnyAuxiliaryWork()) {
      scheduleIdleAuxPump();
    }
  }, 1);
}

function schedulePump(): void {
  pollTimer = null;
  backoffTimer = null;
  if (shuttingDown || !running) return;
  let drained = 0;
  let fastTimeoutReturn = false;
  let fPumpWorkStartMs = 0;
  const fBudgetUs = activeSampleRateHz > 0 ? (activeBlockFrames * 1e6) / activeSampleRateHz : 2666.667;
  if (forensicEnabled) {
    const entryMs = performance.now();
    if (fLastPumpEntryMs > 0) {
      const gapUs = (entryMs - fLastPumpEntryMs) * 1000;
      fScheduleGapRing.recordUs(gapUs, fBudgetUs);
      if (gapUs > fBudgetUs * 1.5) {
        fEventRing.record(FORENSIC_EVENT_KIND_CODE.schedule_gap, entryMs, gapUs, fBudgetUs, 0);
      }
    }
    fLastPumpEntryMs = entryMs;
    fPumpWorkStartMs = entryMs;
    fTimerCalls += 1;
  }
  if (nativeWaitForCapture) {
    // Low-jitter OS wake driven by C++ RT callback (SetEvent on Win32 / eventfd on Linux).
    // 15 ms fallback timeout avoids 500 Hz idle OS wakeups when stopped; RT SetEvent still wakes immediately.
    const waitT0 = performance.now();
    const woken = nativeWaitForCapture(lastSeenSeq, 15);
    const waitDoneMs = performance.now();
    const waitUs = (waitDoneMs - waitT0) * 1000;
    if (forensicEnabled) {
      fNativeWaitRing.recordUs(waitUs, 0);
      fPendingWakeReturnMs = waitDoneMs;
      fPumpWorkStartMs = waitDoneMs;
      fTimerCalls += 2;
    }
    const seqBeforeDrain = Atomics.load(ctrl, SAB_CTRL.CAPTURE_WRITE_SEQ) >>> 0;
    if (forensicEnabled) {
      const seqDelta = (seqBeforeDrain - fSabCaptureSeqLast) >>> 0;
      if (seqDelta > 0 && seqDelta < 1_000_000) {
        fSabBlocksCaptured += seqDelta;
        if (seqDelta > 1) {
          // Recorded as queued/burst blocks; actual stale drops are tracked via CAPTURE_STALE_DROPS
          fSabBlocksMissed = Atomics.load(ctrl, SAB_CTRL.CAPTURE_STALE_DROPS) >>> 0;
        }
      }
      fSabCaptureSeqLast = seqBeforeDrain;
    }
    if (woken || seqBeforeDrain !== lastSeenSeq || availableCaptureFrames() >= activeBlockFrames) {
      lastSeenSeq = seqBeforeDrain;
      drained = drainPendingCaptureBlocks();
      if (drained > 0) {
        recordWaitUs(waitUs);
        consecutiveEmptyWakes = 0;
      } else {
        consecutiveEmptyWakes += 1;
      }
    } else if (waitUs < 1000) {
      // Native wait returned false immediately (e.g. C++ running_ == false during stop/reset).
      // Back off with a timed wait instead of spinning on setImmediate.
      fastTimeoutReturn = true;
      consecutiveEmptyWakes += 1;
    } else {
      consecutiveEmptyWakes = 0;
    }
  } else {
    // Standalone / software-test fallback only (never allowed in real ASIO mode).
    // Strictly timed wait — never an unbounded setImmediate() busy-spin loop.
    drained = drainPendingCaptureBlocks();
  }

  const nowMs = performance.now();
  if (forensicEnabled) {
    if (drained > 0 && fPumpWorkStartMs > 0) {
      // Total pump cycle EXCLUDING nativeWait sleep time
      fPumpCycleRing.recordUs((nowMs - fPumpWorkStartMs) * 1000, fBudgetUs);
      fTimerCalls += 1;
    }
    const curUnderruns = Atomics.load(ctrl, SAB_CTRL.UNDERRUNS) >>> 0;
    if (curUnderruns > fLastUnderruns) {
      fEventRing.record(
        FORENSIC_EVENT_KIND_CODE.asio_underrun,
        nowMs,
        0,
        curUnderruns - fLastUnderruns,
        curUnderruns
      );
      fLastUnderruns = curUnderruns;
    }
    const curOverruns = Atomics.load(ctrl, SAB_CTRL.OVERRUNS) >>> 0;
    if (curOverruns > fLastOverruns) {
      fEventRing.record(
        FORENSIC_EVENT_KIND_CODE.asio_overrun,
        nowMs,
        0,
        curOverruns - fLastOverruns,
        curOverruns
      );
      fLastOverruns = curOverruns;
    }
    const curStale = Atomics.load(ctrl, SAB_CTRL.CAPTURE_STALE_DROPS) >>> 0;
    if (curStale > fLastStaleDrops) {
      fEventRing.record(
        FORENSIC_EVENT_KIND_CODE.sab_stale_drop,
        nowMs,
        0,
        curStale - fLastStaleDrops,
        curStale
      );
      fLastStaleDrops = curStale;
    }
    const curOverflow = Atomics.load(ctrl, SAB_CTRL.RENDER_OVERFLOW_DROPS) >>> 0;
    if (curOverflow > fLastRenderOverflows) {
      fEventRing.record(
        FORENSIC_EVENT_KIND_CODE.render_overflow,
        nowMs,
        0,
        curOverflow - fLastRenderOverflows,
        curOverflow
      );
      fLastRenderOverflows = curOverflow;
    }
  }
  if (nowMs - lastStatsPostMs >= STATS_POST_INTERVAL_MS) {
    lastStatsPostMs = nowMs;
    postEvent({ type: 'stats', stats: buildWorkerStats() });
  }

  // Auxiliary work runs strictly AFTER audio drain, max 1 bounded batch per turn, with anti-starvation.
  if (running && !shuttingDown && hasAnyAuxiliaryWork()) {
    const captureIdle = availableCaptureFrames() < activeBlockFrames;
    const hasDspHeadroom = lastBlockDspUs < fBudgetUs * 0.75;
    if ((captureIdle && hasDspHeadroom) || skippedAuxCycles >= MAX_AUX_SKIP_CYCLES) {
      skippedAuxCycles = 0;
      try {
        runSingleAuxiliaryStep();
      } catch (err) {
        postEvent({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      skippedAuxCycles += 1;
    }
  } else {
    skippedAuxCycles = 0;
  }

  if (running && !shuttingDown) {
    if (!nativeWaitForCapture) {
      backoffTimer = setTimeout(schedulePump, FALLBACK_POLL_INTERVAL_MS);
    } else if (fastTimeoutReturn || (drained === 0 && consecutiveEmptyWakes >= 3)) {
      // Anti-spin guard: if native wait returned false immediately or repeated wakeups occur
      // with no full capture block available, yield with a timed wait instead of setImmediate.
      backoffTimer = setTimeout(schedulePump, fastTimeoutReturn ? FALLBACK_POLL_INTERVAL_MS : 1);
    } else {
      pollTimer = setImmediate(schedulePump);
    }
  }
}

port.on('message', (cmd: AsioWorkerCommand) => {
  switch (cmd.type) {
    case 'dspMessage': {
      try {
        const msg = cmd.message as WorkletInboundMessage;
        if (msg && typeof msg === 'object' && msg.type === 'requestTapeSync') {
          enqueueCoalescedSyncRequest(msg);
          break;
        }
        if (studioAux.handle(msg)) break;
        core.handleMessage(msg);
        if (!running && !shuttingDown && hasAnyAuxiliaryWork()) {
          scheduleIdleAuxPump();
        }
      } catch (err) {
        postEvent({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    }
    case 'configure': {
      const nextSr = Math.max(8000, cmd.sampleRateHz);
      if (Math.abs(nextSr - activeSampleRateHz) > 0.5) {
        activeSampleRateHz = nextSr;
        const projSr: 44100 | 48000 = nextSr === 44100 ? 44100 : 48000;
        resetCoalescedSyncRequests();
        core.handleMessage({ type: 'dispose' });
        core = new WorkletProcessorCore(
          nextSr,
          (msg: WorkletOutboundMessage) => postEvent({ type: 'outbound', message: msg }),
          undefined,
          'teac-144',
          {
            projectSampleRate: projSr,
            performanceProfile: 'balanced',
            telemetryRateHz: ASIO_TELEMETRY_HZ,
            deferAuxToHost: true,
          }
        );
        core.setSharedForensicEventRing(fEventRing);
        core.setForensicEnabled(forensicEnabled);
        updateSliceViews(cmd.blockFrames);
        resetWorkerStats();
        postEvent({ type: 'coreReset', sampleRateHz: nextSr, blockFrames: activeBlockFrames });
      } else {
        // Same sample rate (e.g. buffer-size change or kAsioResetRequest):
        // preserve WorkletProcessorCore instance, tape chunks, transport position, EQ, PRE, Dolby B intact.
        updateSliceViews(cmd.blockFrames);
        resetWorkerStats();
      }
      break;
    }
    case 'start': {
      if (requireNativeWait && !nativeWaitAvailable) {
        const message =
          nativeWaitError ??
          'waitForCaptureBlock() no está disponible en el worker ASIO; se bloquea el inicio para evitar busy-spin.';
        running = false;
        clearScheduledTimers();
        postEvent({ type: 'error', message });
        postEvent({ type: 'stats', stats: buildWorkerStats() });
        break;
      }
      if (!running) {
        running = true;
        consecutiveEmptyWakes = 0;
        lastSeenSeq = Atomics.load(ctrl, SAB_CTRL.CAPTURE_WRITE_SEQ) >>> 0;
        schedulePump();
      }
      break;
    }
    case 'stop': {
      running = false;
      consecutiveEmptyWakes = 0;
      clearScheduledTimers();
      postEvent({ type: 'stats', stats: buildWorkerStats() });
      postEvent({ type: 'stopAck' });
      if (!shuttingDown && hasAnyAuxiliaryWork()) {
        scheduleIdleAuxPump();
      }
      break;
    }
    case 'resetStats': {
      resetWorkerStats();
      postEvent({ type: 'stats', stats: buildWorkerStats() });
      break;
    }
    case 'setForensicEnabled': {
      setForensicWorkerEnabled(cmd.enabled);
      break;
    }
    case 'resetForensicStats': {
      resetForensicWorker();
      break;
    }
    case 'getForensicSnapshot': {
      postEvent({
        type: 'forensicSnapshot',
        requestId: cmd.requestId,
        snapshot: buildForensicWorkerSnapshot(),
      });
      break;
    }
    case 'shutdown': {
      running = false;
      shuttingDown = true;
      consecutiveEmptyWakes = 0;
      clearScheduledTimers();
      core.handleMessage({ type: 'dispose' });
      process.exit(0);
    }
  }
});

function warmupDisposableCore(): void {
  const frames = activeBlockFrames;
  const dummyCore = new WorkletProcessorCore(
    activeSampleRateHz,
    () => {},
    undefined,
    'teac-144',
    {
      projectSampleRate: initData.projectSampleRate,
      performanceProfile: 'balanced',
    }
  );
  const warmInputs = Array.from({ length: inCh }, () => new Float32Array(frames));
  const discardL = new Float32Array(frames);
  const discardR = new Float32Array(frames);
  for (let b = 0; b < 64; b++) {
    for (let i = 0; i < frames; i++) {
      warmInputs[0][i] = Math.sin((b * frames + i) * 0.11) * 0.25;
    }
    dummyCore.process(warmInputs, discardL, discardR, frames);
  }
  for (let ch = 0; ch < inCh; ch++) warmInputs[ch].fill(0);
  dummyCore.handleMessage({ type: 'play' });
  for (let b = 0; b < 256; b++) {
    dummyCore.process(warmInputs, discardL, discardR, frames);
  }
  dummyCore.handleMessage({ type: 'stop' });
  dummyCore.handleMessage({ type: 'dispose' });
}

if (requireNativeWait && !nativeWaitAvailable) {
  postEvent({
    type: 'error',
    message:
      nativeWaitError ??
      'waitForCaptureBlock() no está disponible en el worker ASIO; no se iniciará el bucle de procesamiento.',
  });
} else {
  // Warm up V8 JIT paths using a throwaway silent core before signaling ready.
  // Leaves the real `core` instance completely untouched and writes zero audio to renderSab.
  warmupDisposableCore();
}

postEvent({ type: 'ready', nativeWaitAvailable, nativeWaitError });
