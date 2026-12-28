import { describe, expect, it } from 'vitest';
import { createCassetteState, SparseTapeMedium } from '../../cassette/Cassette';
import { RecordingEngine } from '../../engine/RecordingEngine';
import { createInitialTascam244Session } from '../../session/Session';
import { TASCAM_244_CASSETTE_FORMAT } from '../../cassette/CassetteFormat';

describe('rebounce sobre una pista ocupada', () => {
  it('borra la toma anterior del destino y escribe la nueva, sin restos', () => {
    const sr = 44100;
    const cassette = createCassetteState({ id: 'c', label: 'c' });
    const tape = new SparseTapeMedium(cassette.totalLengthMeters, TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec, sr);
    const session = createInitialTascam244Session({ id: 's', cassetteId: cassette.id, sampleRate: sr });
    session.recordingMode = 'sync';
    const rec = new RecordingEngine();
    rec.commitRecordedRegion({ session, cassette, trackIndex: 0, startMeters: 0, endMeters: 0.2, generation: 1, recordingLevel: 0, dbxEnabled: false });
    tape.writeSample(2, 3 * sr, 0.7);
    const bounce = (value: number) =>
      rec.executeMagneticBounce({
        session, cassette, tape, sourceTrackIndices: [0], targetTrackIndex: 2, durationSeconds: 1,
        processBounceAudio: (n) => new Float32Array(n).fill(value),
      });
    for (const value of [0.5, 0.25, 0.1, 0.05, 0.2]) {
      expect(bounce(value)).toMatchObject({ ok: true });
      expect(tape.readSample(2, 100)).toBeCloseTo(value, 3);
      expect(session.tracks[2].recordings).toHaveLength(1);
    }
    expect(tape.readSample(2, 3 * sr)).toBe(0);
  });
});
