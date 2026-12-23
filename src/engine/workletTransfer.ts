export interface BinaryChunkBufferLike {
  readonly data?: Float32Array | ArrayBufferView | null;
}

export interface TransferableWorkletMessageLike {
  readonly type?: string;
  readonly binaryChunks?: ReadonlyArray<BinaryChunkBufferLike>;
  readonly secondaryCassette?: {
    readonly binaryChunks?: ReadonlyArray<BinaryChunkBufferLike>;
  };
  readonly left?: Float32Array | ArrayBufferView | null;
  readonly right?: Float32Array | ArrayBufferView | null;
}

function tryPushOwnedArrayBuffer(
  view: ArrayBufferView | null | undefined,
  seen: Set<ArrayBuffer>,
  out: ArrayBuffer[]
): void {
  if (!view || view.byteLength <= 0) return;
  const ab = view.buffer;
  // Never transfer SharedArrayBuffer or a sub-view into a shared/pooled ArrayBuffer.
  if (!(ab instanceof ArrayBuffer)) return;
  if (view.byteOffset !== 0 || view.byteLength !== ab.byteLength) return;
  if (seen.has(ab)) return;
  seen.add(ab);
  out.push(ab);
}

/**
 * Collects unique, exclusively-owned ArrayBuffers from a Worklet inbound/outbound
 * message so postMessage() can transfer ownership without structured-clone copies.
 */
export function collectTransferableBuffersFromMessage(
  msg: unknown,
  out: ArrayBuffer[] = []
): ArrayBuffer[] {
  if (!msg || typeof msg !== 'object') return out;
  const m = msg as TransferableWorkletMessageLike;
  if (
    m.type !== 'tapeSync' &&
    m.type !== 'realtimeMixdownChunk' &&
    m.type !== 'initState' &&
    m.type !== 'loadTapeChunks'
  ) {
    return out;
  }

  const seen = new Set<ArrayBuffer>();
  if (m.type === 'realtimeMixdownChunk') {
    tryPushOwnedArrayBuffer(m.left, seen, out);
    tryPushOwnedArrayBuffer(m.right, seen, out);
    return out;
  }

  if (Array.isArray(m.binaryChunks)) {
    for (let i = 0; i < m.binaryChunks.length; i++) {
      tryPushOwnedArrayBuffer(m.binaryChunks[i]?.data, seen, out);
    }
  }
  if (m.type === 'initState' && Array.isArray(m.secondaryCassette?.binaryChunks)) {
    const secChunks = m.secondaryCassette!.binaryChunks!;
    for (let i = 0; i < secChunks.length; i++) {
      tryPushOwnedArrayBuffer(secChunks[i]?.data, seen, out);
    }
  }
  return out;
}
