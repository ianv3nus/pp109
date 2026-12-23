import { Tascam244DspKernel } from '../dsp/tape/TapeCoreKernel';

export interface OfflineRenderRequest {
  kernel: Tascam244DspKernel;
  totalSamples: number;
  blockSize?: number; // Tested with 64, 128, 256, 512, 1024, etc.
  inputs?: readonly Float32Array[];
  useLineOut?: boolean;
  /** Capture post-head/tape/NR-decoder track outputs for deterministic print rendering. */
  captureTrackOutputs?: boolean;
}

export interface OfflineRenderResult {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  /** Present only when captureTrackOutputs was requested. */
  trackOutputs?: [Float32Array, Float32Array, Float32Array, Float32Array];
}

export interface OfflineRenderAsyncRequest extends OfflineRenderRequest {
  /** Number of DSP blocks processed per macrotask yield (default 32 -> 4096 samples @ 128/block). */
  yieldEveryBlocks?: number;
  signal?: AbortSignal;
  onProgress?: (completedSamples: number, totalSamples: number) => void;
}

function createAbortError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('Renderizado offline cancelado por el usuario.', 'AbortError');
  }
  const err = new Error('Renderizado offline cancelado por el usuario.');
  err.name = 'AbortError';
  return err;
}

function yieldMacrotask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function createOfflineScratchBuffers(
  channelCount: number,
  blockSize: number,
  useLineOut?: boolean,
  captureTrackOutputs = false
) {
  const inScratch: Float32Array[] = [];
  for (let ch = 0; ch < channelCount; ch++) {
    inScratch.push(new Float32Array(blockSize));
  }
  const outScratch: [Float32Array, Float32Array] = [
    new Float32Array(blockSize),
    new Float32Array(blockSize),
  ];
  const lineOutScratch: [Float32Array, Float32Array] | undefined = useLineOut
    ? [new Float32Array(blockSize), new Float32Array(blockSize)]
    : undefined;
  const trackOutScratch: [Float32Array, Float32Array, Float32Array, Float32Array] | undefined = captureTrackOutputs
    ? [new Float32Array(blockSize), new Float32Array(blockSize), new Float32Array(blockSize), new Float32Array(blockSize)]
    : undefined;
  return { inScratch, outScratch, lineOutScratch, trackOutScratch };
}

function processOfflineChunk(
  kernel: Tascam244DspKernel,
  inputs: readonly Float32Array[] | undefined,
  channelCount: number,
  cursor: number,
  chunk: number,
  inScratch: Float32Array[],
  outScratch: [Float32Array, Float32Array],
  lineOutScratch: [Float32Array, Float32Array] | undefined,
  left: Float32Array,
  right: Float32Array,
  trackOutScratch?: [Float32Array, Float32Array, Float32Array, Float32Array],
  trackOutputs?: [Float32Array, Float32Array, Float32Array, Float32Array]
): void {
  for (let ch = 0; ch < channelCount; ch++) {
    const src = inputs?.[ch];
    if (src) {
      for (let i = 0; i < chunk; i++) {
        inScratch[ch][i] = cursor + i < src.length ? src[cursor + i] : 0;
      }
    } else {
      inScratch[ch].fill(0, 0, chunk);
    }
  }

  kernel.processBlock({
    inputs: inScratch,
    outputs: outScratch,
    lineOut: lineOutScratch,
    trackOutputs: trackOutScratch,
    blockSize: chunk,
  });

  const srcOutL = lineOutScratch ? lineOutScratch[0] : outScratch[0];
  const srcOutR = lineOutScratch ? lineOutScratch[1] : outScratch[1];
  left.set(srcOutL.subarray(0, chunk), cursor);
  right.set(srcOutR.subarray(0, chunk), cursor);
  if (trackOutScratch && trackOutputs) {
    for (let ch = 0; ch < 4; ch++) {
      trackOutputs[ch].set(trackOutScratch[ch].subarray(0, chunk), cursor);
    }
  }
}

/**
 * Deterministic block-based offline renderer using the exact same DSP kernel
 * as real-time AudioWorklet execution. Supports arbitrary block sizes.
 */
export function renderKernelOffline(req: OfflineRenderRequest): OfflineRenderResult {
  const { kernel, totalSamples } = req;
  const blockSize = Math.max(16, req.blockSize ?? 128);
  const channelCount = Math.max(2, kernel.channelCount);

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const trackOutputs: [Float32Array, Float32Array, Float32Array, Float32Array] | undefined = req.captureTrackOutputs
    ? [new Float32Array(totalSamples), new Float32Array(totalSamples), new Float32Array(totalSamples), new Float32Array(totalSamples)]
    : undefined;
  const { inScratch, outScratch, lineOutScratch, trackOutScratch } = createOfflineScratchBuffers(
    channelCount,
    blockSize,
    req.useLineOut,
    Boolean(req.captureTrackOutputs)
  );

  let cursor = 0;
  while (cursor < totalSamples) {
    const chunk = Math.min(blockSize, totalSamples - cursor);
    processOfflineChunk(
      kernel,
      req.inputs,
      channelCount,
      cursor,
      chunk,
      inScratch,
      outScratch,
      lineOutScratch,
      left,
      right,
      trackOutScratch,
      trackOutputs
    );
    cursor += chunk;
  }

  return {
    left,
    right,
    sampleRate: kernel.sampleRate,
    ...(trackOutputs ? { trackOutputs } : {}),
  };
}

/**
 * Asynchronous non-blocking block-based offline renderer using the exact same DSP kernel
 * and block size semantics as renderKernelOffline, yielding periodically to keep the UI
 * responsive and supporting safe cancellation via AbortSignal.
 */
export async function renderKernelOfflineAsync(
  req: OfflineRenderAsyncRequest
): Promise<OfflineRenderResult> {
  if (req.signal?.aborted) {
    throw createAbortError();
  }
  const { kernel, totalSamples } = req;
  const blockSize = Math.max(16, req.blockSize ?? 128);
  const yieldEveryBlocks = Math.max(1, req.yieldEveryBlocks ?? 128);
  const channelCount = Math.max(2, kernel.channelCount);

  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const trackOutputs: [Float32Array, Float32Array, Float32Array, Float32Array] | undefined = req.captureTrackOutputs
    ? [new Float32Array(totalSamples), new Float32Array(totalSamples), new Float32Array(totalSamples), new Float32Array(totalSamples)]
    : undefined;
  const { inScratch, outScratch, lineOutScratch, trackOutScratch } = createOfflineScratchBuffers(
    channelCount,
    blockSize,
    req.useLineOut,
    Boolean(req.captureTrackOutputs)
  );

  let cursor = 0;
  let blocksSinceYield = 0;
  while (cursor < totalSamples) {
    if (req.signal?.aborted) {
      throw createAbortError();
    }
    const chunk = Math.min(blockSize, totalSamples - cursor);
    processOfflineChunk(
      kernel,
      req.inputs,
      channelCount,
      cursor,
      chunk,
      inScratch,
      outScratch,
      lineOutScratch,
      left,
      right,
      trackOutScratch,
      trackOutputs
    );
    cursor += chunk;
    blocksSinceYield++;

    if (blocksSinceYield >= yieldEveryBlocks && cursor < totalSamples) {
      blocksSinceYield = 0;
      req.onProgress?.(cursor, totalSamples);
      await yieldMacrotask();
    }
  }

  if (req.signal?.aborted) {
    throw createAbortError();
  }
  req.onProgress?.(totalSamples, totalSamples);

  return {
    left,
    right,
    sampleRate: kernel.sampleRate,
    ...(trackOutputs ? { trackOutputs } : {}),
  };
}
