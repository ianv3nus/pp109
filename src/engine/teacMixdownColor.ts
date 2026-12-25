import {
  type CassetteState,
  NORMAL_COERCIVITY_RETENTION,
  SparseTapeMedium,
  TAPE_CHUNK_SAMPLES,
} from '../cassette/Cassette';
import { createMachineTapePrintChannel, type MachineTapePrintChannel } from '../machines/MachineTapeContract';
import type { PortastudioHardwareConfig } from '../machines/MachineHardwareConfig';

/**
 * Copia de la cinta con el cabezal y la cinta de grabación del 144 aplicados.
 * Se usa solo en el mixdown: la cinta original no se modifica.
 */
export function createColoredTapeForMixdown(
  source: SparseTapeMedium,
  cfg: PortastudioHardwareConfig,
  cassette: CassetteState
): SparseTapeMedium {
  const sampleRate = source.sampleRate;
  const colored = new SparseTapeMedium(
    (source.totalSamplesPerTrack + 0.5) / sampleRate,
    1,
    sampleRate,
    source.trackCount
  );
  const block = new Float32Array(TAPE_CHUNK_SAMPLES);
  for (let track = 0; track < source.trackCount; track++) {
    let channel: MachineTapePrintChannel | null = null;
    let previousChunk = -2;
    for (const chunkId of source.getAllocatedChunkIds(track)) {
      // Los filtros conservan su estado entre bloques contiguos y arrancan de cero tras un hueco.
      if (!channel || chunkId !== previousChunk + 1) {
        channel = createMachineTapePrintChannel(
          sampleRate,
          cfg,
          track,
          {
            formulationId: cassette.formulationId,
            biasOffset: 0.5,
            coercivityRetention: NORMAL_COERCIVITY_RETENTION,
            calibrationTrimDb: cassette.recordedCalibrationTrimDb,
          },
          true
        );
      }
      previousChunk = chunkId;
      const start = chunkId * TAPE_CHUNK_SAMPLES;
      source.readBlock(track, start, block);
      channel.processBlockWithEncoder(block, block, block.length, null, 1);
      colored.writeBlock(track, start, block);
    }
  }
  return colored;
}
