import {
  type CassetteState,
  NORMAL_COERCIVITY_RETENTION,
  type SparseTapeMedium,
} from '../cassette/Cassette';
import { Teac144PlaybackHeadStage } from '../dsp/heads/Teac144Head60574550';
import { MagneticTapeStage } from '../dsp/tape/MagneticTapeStage';
import { buildTeac144HeadStageParams, createMachineTapePrintChannel } from '../machines/MachineTapeContract';
import type { PortastudioHardwareConfig } from '../machines/MachineHardwareConfig';

const BLOCK = 32768;
/** Muestras previas que se procesan para asentar los filtros antes de la zona. */
const PREROLL = 4096;

export interface TeacColorRegion {
  trackIndex: number;
  startSample: number;
  endSample: number;
}

/**
 * Procesa fuera de tiempo real una zona grabada: cabezal y cinta de grabación seguidos de
 * cabezal y cinta de reproducción del TEAC 144. No modifica la cinta; devuelve el audio nuevo.
 */
export async function renderTeac144Color(
  tape: SparseTapeMedium,
  region: TeacColorRegion,
  cfg: PortastudioHardwareConfig,
  cassette: CassetteState
): Promise<{ startSample: number; data: Float32Array } | null> {
  const start = Math.max(0, Math.floor(region.startSample));
  const end = Math.min(tape.totalSamplesPerTrack, Math.ceil(region.endSample));
  if (end <= start) return null;
  const sampleRate = tape.sampleRate;
  const track = region.trackIndex;

  const record = createMachineTapePrintChannel(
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
  const head = new Teac144PlaybackHeadStage(sampleRate, buildTeac144HeadStageParams(cfg));
  const medium = new MagneticTapeStage(sampleRate, cfg.tapeStage, track);
  medium.configure(
    cassette.formulationId,
    0.5,
    NORMAL_COERCIVITY_RETENTION,
    undefined,
    cassette.recordedCalibrationTrimDb
  );

  const original = new Float32Array(end - start);
  const out = new Float32Array(end - start);
  const block = new Float32Array(BLOCK);
  const from = Math.max(0, start - PREROLL);
  for (let pos = from; pos < end; pos += BLOCK) {
    const n = Math.min(BLOCK, end - pos);
    tape.readBlock(track, pos, block, n);
    for (let i = 0; i < n; i++) {
      const at = pos + i - start;
      if (at >= 0) original[at] = block[i];
    }
    record.processBlockWithEncoder(block, block, n, null, 1);
    for (let i = 0; i < n; i++) {
      const y = medium.processPlaybackSample(head.processPlaybackSample(block[i]), true);
      const at = pos + i - start;
      if (at >= 0) out[at] = y;
    }
    // Cede el hilo para no congelar la interfaz con tomas largas.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  // Una zona sin señal no se reescribe: no hay nada que colorear y nunca debe borrar audio.
  if (original.every((v) => v === 0)) return null;

  // Fundido corto en los bordes para que un punch-in no haga clic.
  const fade = Math.min(Math.round(sampleRate * 0.005), Math.floor(out.length / 2));
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    out[i] = original[i] + (out[i] - original[i]) * g;
    const j = out.length - 1 - i;
    out[j] = original[j] + (out[j] - original[j]) * g;
  }
  return { startSample: start, data: out };
}
