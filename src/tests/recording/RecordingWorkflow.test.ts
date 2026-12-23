import { describe, expect, it } from 'vitest';
import { createCassetteState, SparseTapeMedium } from '../../cassette/Cassette';
import { TASCAM_244_CASSETTE_FORMAT } from '../../cassette/CassetteFormat';
import { TEAC_144_HARDWARE_CONFIG } from '../../machines/teac144/Teac144Config';
import { DbxTypeIIEncoder } from '../../dsp/noise-reduction/DbxTypeII';
import { MagneticTapeStage } from '../../dsp/tape/MagneticTapeStage';
import { Tascam244DspKernel } from '../../dsp/tape/TapeCoreKernel';
import { renderKernelOffline } from '../../engine/OfflineRenderer';
import { RecordingEngine } from '../../engine/RecordingEngine';
import { TransportEngine } from '../../engine/TransportEngine';
import { resolveRecordingRouting } from '../../machines/tascam244/Tascam244Routing';
import { createExternalStereoSupport } from '../../session/ExternalMixdown';
import { ChannelMixerState, createInitialTascam244Session } from '../../session/Session';

function makeTone(sampleRate: number, seconds: number, freqHz: number, amp = 0.7): Float32Array {
  const len = Math.floor(sampleRate * seconds);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function measureRms(buf: Float32Array, startRatio = 0.35): number {
  const start = Math.floor(buf.length * startRatio);
  let sum = 0;
  for (let i = start; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / Math.max(1, buf.length - start));
}

function updateChan(arr: ChannelMixerState[], idx: number, patch: Partial<ChannelMixerState>) {
  arr[idx] = { ...arr[idx], ...patch };
}

describe('TEAC 144 printed playback bypass', () => {
  it('does not re-run playback head, tape, or Dolby B on a printed region', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-teac-print-bypass', label: 'TEAC print bypass' });
    const source = makeTone(sampleRate, 0.08, 997, 0.22);
    const render = (printed: boolean) => {
      const tape = new SparseTapeMedium(
        cassette.totalLengthMeters,
        TEAC_144_HARDWARE_CONFIG.cassette.defaultFormatSpec.nominalSpeedMetersPerSec,
        sampleRate,
        4
      );
      tape.writeBlock(0, 0, source);
      if (printed) tape.markPrintedRange(0, 0, source.length);
      const transport = new TransportEngine(
        cassette.totalLengthMeters,
        TEAC_144_HARDWARE_CONFIG.transport,
        TEAC_144_HARDWARE_CONFIG.cassette.defaultFormatSpec
      );
      transport.seekToMetersWithPreRoll(0, sampleRate);
      transport.pressPlay();
      const kernel = new Tascam244DspKernel(
        sampleRate,
        tape,
        transport,
        TEAC_144_HARDWARE_CONFIG
      );
      try {
        kernel.setDolbyBEnabled(true);
        return renderKernelOffline({
          kernel,
          totalSamples: 1024,
          blockSize: 256,
          captureTrackOutputs: true,
        }).trackOutputs![0];
      } finally {
        kernel.dispose();
      }
    };
    const unprintedOutput = render(false);
    const printedOutput = render(true);
    let difference = 0;
    for (let i = 64; i < 900; i++) {
      difference += Math.abs(unprintedOutput[i] - printedOutput[i]);
    }
    expect(difference).toBeGreaterThan(0.01);
  });
});

describe('TEAC 144 printed tape metadata', () => {
  it('merges printed ranges and invalidates only overwritten/erased samples', () => {
    const cassette = createCassetteState({ id: 'cas-print-ranges', label: 'Print ranges' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec,
      44100
    );
    tape.markPrintedRange(0, 100, 200);
    tape.markPrintedRange(0, 190, 240);
    tape.writeSample(0, 120, 0.5);
    tape.writeSample(0, 121, 0.5);
    expect(tape.isSamplePrinted(0, 120)).toBe(false);
    expect(tape.isSamplePrinted(0, 121)).toBe(false);
    expect(tape.isSamplePrinted(0, 122)).toBe(true);
    expect(tape.hasPrintedRanges()).toBe(true);
    expect(tape.isSamplePrinted(0, 99)).toBe(false);
    expect(tape.isSamplePrinted(0, 100)).toBe(true);
    expect(tape.isSamplePrinted(0, 239)).toBe(true);
    expect(tape.isSamplePrinted(0, 240)).toBe(false);

    tape.eraseRange(0, 150, 175, 0);
    expect(tape.isSamplePrinted(0, 149)).toBe(true);
    expect(tape.isSamplePrinted(0, 150)).toBe(false);
    expect(tape.isSamplePrinted(0, 174)).toBe(false);
    expect(tape.isSamplePrinted(0, 175)).toBe(true);

    tape.writeBlock(0, 180, new Float32Array(8).fill(0.25));
    expect(tape.isSamplePrinted(0, 179)).toBe(true);
    expect(tape.isSamplePrinted(0, 180)).toBe(false);
    expect(tape.isSamplePrinted(0, 187)).toBe(false);
    expect(tape.isSamplePrinted(0, 188)).toBe(true);
  });

  it('restores printed ranges from session recording metadata', () => {
    const cassette = createCassetteState({ id: 'cas-print-restore', label: 'Print restore' });
    const session = createInitialTascam244Session({ id: 'sess-print-restore', cassetteId: cassette.id });
    const engine = new RecordingEngine();
    engine.commitRecordedRegion({
      session,
      cassette,
      trackIndex: 0,
      startMeters: 0.5,
      endMeters: 1.5,
      generation: 1,
      recordingLevel: 0,
      dbxEnabled: false,
      nrMode: 'dolby-b',
      printVersion: 1,
    });
    expect(session.tracks[0].recordings[0].printVersion).toBe(1);
  });
});

describe('Offline renderer track capture', () => {
  it('returns four independent post-playback track buffers only when requested', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-track-capture', label: 'Track Capture' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec,
      sampleRate
    );
    const transport = new TransportEngine(cassette.totalLengthMeters);
    const kernel = new Tascam244DspKernel(sampleRate, tape, transport);
    try {
      const withoutCapture = renderKernelOffline({
        kernel,
        totalSamples: 257,
        blockSize: 256,
      });
      expect(withoutCapture.trackOutputs).toBeUndefined();

      kernel.resetAllDspStates();
      const withCapture = renderKernelOffline({
        kernel,
        totalSamples: 257,
        blockSize: 256,
        captureTrackOutputs: true,
      });
      expect(withCapture.trackOutputs).toHaveLength(4);
      for (const track of withCapture.trackOutputs!) {
        expect(track).toBeInstanceOf(Float32Array);
        expect(track.length).toBe(257);
        expect(track.every((sample) => Number.isFinite(sample))).toBe(true);
      }
      expect(withCapture.trackOutputs![0]).not.toBe(withCapture.trackOutputs![1]);
    } finally {
      kernel.dispose();
    }
  });
});

describe('Spec 20.B: Recording Modes, Overwrite, Punch-In, Bounce & External Mixdown', () => {
  it('enforces SYNC 1/2-track routing, rejects incompatible bus/input counts, and validates 4 CH REC confirmation', () => {
    const cassette = createCassetteState({ id: 'cas-w1', label: 'Workflow' });
    const session = createInitialTascam244Session({ id: 'sess-w1', cassetteId: cassette.id });
    const recEngine = new RecordingEngine();

    // 1 track SYNC: CH 1 -> BUS L -> Track 1
    updateChan(session.mixer.channels, 0, { inputSelect: 'mic-line', busLAssign: 1 });
    let r = resolveRecordingRouting('sync', session.mixer.channels, 4);
    expect(r.valid).toBe(true);
    expect(r.armedTrackIndices).toEqual([0]);

    // 2 tracks SYNC: CH 1 -> BUS L (Track 3), CH 2 -> BUS R (Track 2)
    updateChan(session.mixer.channels, 0, { busLAssign: 3 });
    updateChan(session.mixer.channels, 1, { inputSelect: 'mic-line', busRAssign: 2 });
    r = resolveRecordingRouting('sync', session.mixer.channels, 4);
    expect(r.valid).toBe(true);
    expect(r.armedTrackIndices).toEqual([2, 1]);

    // Incompatible: 2 tracks on same BUS L (1 and 3 simultaneously)
    updateChan(session.mixer.channels, 2, { inputSelect: 'mic-line', busLAssign: 1 });
    r = resolveRecordingRouting('sync', session.mixer.channels, 4);
    expect(r.valid).toBe(false);

    // 4 CH REC requires explicit destructive confirmation before pre-erasing all 4 tracks
    updateChan(session.mixer.channels, 3, { inputSelect: 'mic-line' });
    session.recordingMode = 'four-channel';
    const checkUnconfirmed = recEngine.validateStartRecording(session, 4, false);
    expect(checkUnconfirmed.allowed).toBe(false);
    expect(checkUnconfirmed.requiresDestructiveConfirmation).toBe(true);

    const checkConfirmed = recEngine.validateStartRecording(session, 4, true);
    expect(checkConfirmed.allowed).toBe(true);
    expect(checkConfirmed.routing?.armedTrackIndices).toEqual([0, 1, 2, 3]);

    // Respects availablePhysicalInputs cap (only 2 physical inputs -> max 2 direct tracks)
    const checkTwoInputs = recEngine.validateStartRecording(session, 2, true);
    expect(checkTwoInputs.allowed).toBe(true);
    expect(checkTwoInputs.routing?.armedTrackIndices).toEqual([0, 1]);
  });

  it('executes 4 CH REC pre-erase, Punch-In overwrite on Track 2 while Track 1 plays, magnetic bounce, and external mixdown re-record', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-w2', label: 'Production Tape' });
    const tape = new SparseTapeMedium(cassette.totalLengthMeters, TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec, sampleRate);
    const transport = new TransportEngine(cassette.totalLengthMeters);
    const kernel = new Tascam244DspKernel(sampleRate, tape, transport);
    const session = createInitialTascam244Session({ id: 'sess-w2', cassetteId: cassette.id, sampleRate });
    const recEngine = new RecordingEngine();

    // Seed pre-existing Track 1 audio & verify 4 CH REC pre-erase wipes all 4 tracks
    recEngine.commitRecordedRegion({
      session,
      cassette,
      trackIndex: 0,
      startMeters: 0,
      endMeters: 0.2,
      generation: 1,
      recordingLevel: 0,
      dbxEnabled: true,
    });
    expect(session.tracks[0].recordings).toHaveLength(1);
    recEngine.executeFourChannelPreErase(session, cassette, tape);
    expect(session.tracks[0].recordings).toHaveLength(0);

    // Record Track 1 in SYNC (0..0.6s)
    session.recordingMode = 'sync';
    kernel.setRecordingMode('sync');
    kernel.setChannelState(0, { ...session.mixer.channels[0], inputSelect: 'mic-line', fader: 0.7, pan: -1, busLAssign: 1 }, true);
    const lenSamples = Math.floor(0.6 * sampleRate);
    const toneA = makeTone(sampleRate, 0.6, 330, 0.8);
    const empty = new Float32Array(lenSamples);

    transport.pressRecord();
    renderKernelOffline({ kernel, totalSamples: lenSamples, blockSize: 256, inputs: [toneA, empty, empty, empty] });
    recEngine.commitRecordedRegion({
      session,
      cassette,
      trackIndex: 0,
      startMeters: 0,
      endMeters: transport.getSnapshot().positionMeters,
      generation: 1,
      recordingLevel: 0,
      dbxEnabled: true,
    });

    // Return to 0, switch CH1 to TAPE, arm CH2 -> BUS R -> Track 2, PLAY first then Punch-In mid-pass!
    transport.pressStop();
    for (let i = 0; i < 50; i++) transport.step(0.02);
    transport.pressZeroReturn();
    for (let i = 0; i < 200; i++) transport.step(0.02);
    kernel.resetAllDspStates();

    kernel.setChannelState(0, { ...session.mixer.channels[0], inputSelect: 'tape', fader: 0.7, pan: -0.5, busLAssign: 'off' }, true);
    kernel.setChannelState(1, { ...session.mixer.channels[1], inputSelect: 'mic-line', fader: 0.7, pan: 1, busRAssign: 2 }, true);
    const toneB = makeTone(sampleRate, 0.3, 520, 0.8);
    const halfSamples = Math.floor(0.3 * sampleRate);

    transport.pressPlay();
    const firstHalf = renderKernelOffline({ kernel, totalSamples: halfSamples, blockSize: 256, inputs: [empty, toneB, empty, empty] });
    expect(measureRms(firstHalf.left)).toBeGreaterThan(0.04); // Track 1 playing cleanly

    // Punch-In mid-tape while Track 1 continues reproducing!
    transport.pressRecord();
    const punchHalf = renderKernelOffline({ kernel, totalSamples: halfSamples, blockSize: 256, inputs: [empty, toneB, empty, empty] });
    expect(transport.getSnapshot().state).toBe('RECORD');
    expect(measureRms(punchHalf.left)).toBeGreaterThan(0.04); // Track 1 still audible during Track 2 punch-in
    transport.punchOutToPlay();
    expect(transport.getSnapshot().state).toBe('PLAY');

    recEngine.commitRecordedRegion({
      session,
      cassette,
      trackIndex: 1,
      startMeters: 0.02,
      endMeters: 0.05,
      generation: 1,
      recordingLevel: 0,
      dbxEnabled: true,
      operationType: 'punch-in',
    });

    // Magnetic Bounce of Tracks 1+2 into free Track 3 (Gen 2)
    const bounceRes = recEngine.executeMagneticBounce({
      session,
      cassette,
      tape,
      sourceTrackIndices: [0, 1],
      targetTrackIndex: 2,
      durationSeconds: 0.5,
      processBounceAudio: (dur) => {
        const enc = new DbxTypeIIEncoder(sampleRate);
        const stg = new MagneticTapeStage(sampleRate);
        const out = new Float32Array(dur);
        for (let i = 0; i < dur; i++) {
          out[i] = stg.processRecordSample(enc.processSample(tape.readSample(0, i) + tape.readSample(1, i)));
        }
        return out;
      },
    });
    expect(bounceRes.ok).toBe(true);
    expect(session.tracks[2].recordings[0].generation).toBe(2);

    // Enforce bounce cap (no unlimited arbitrary bounces in session)
    recEngine.commitRecordedRegion({ session, cassette, trackIndex: 0, startMeters: 0, endMeters: 0.1, generation: 1, recordingLevel: 0, dbxEnabled: true, operationType: 'bounce' });
    recEngine.commitRecordedRegion({ session, cassette, trackIndex: 1, startMeters: 0, endMeters: 0.1, generation: 1, recordingLevel: 0, dbxEnabled: true, operationType: 'bounce' });
    const blocked = recEngine.validateBouncePlan(session, [0, 1], 3);
    expect(blocked.valid).toBe(false);

    // External Stereo Mixdown -> re-record onto Tracks 3+4 of a fresh session
    const ext = createExternalStereoSupport({
      id: 'ext-1',
      title: 'Mixdown Master',
      deviceUsed: 'Grabador Estéreo CrO2',
      sourceMachineId: 'tascam-244',
      sourceCassetteId: cassette.id,
      sampleRate,
      left: makeTone(sampleRate, 0.3, 440, 0.5),
      right: makeTone(sampleRate, 0.3, 660, 0.5),
    });
    const session2 = createInitialTascam244Session({ id: 'sess-2', cassetteId: cassette.id, sampleRate });
    const reRec = recEngine.rerecordExternalMixdownToTrackPair({
      session: session2,
      cassette,
      tape,
      external: ext,
      targetPair: '3-4',
      processChannelThroughRecordChain: (mono) => mono,
    });
    expect(reRec.tracksWritten).toEqual([3, 4]);
    expect(session2.tracks[2].recordings).toHaveLength(1);
    expect(session2.tracks[3].recordings).toHaveLength(1);
  });

  it('permite hacer bounce sobre una pista ocupada y reemplaza destructivamente la generación anterior', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-bounce-overwrite', label: 'Bounce overwrite' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec,
      sampleRate
    );
    const session = createInitialTascam244Session({
      id: 'sess-bounce-overwrite',
      cassetteId: cassette.id,
      sampleRate,
    });
    session.recordingMode = 'sync';
    const recEngine = new RecordingEngine();
    const endMeters = 0.09525 * 0.2;

    // Dos pistas fuente y una grabación anterior en la pista destino.
    for (const trackIndex of [0, 1, 2]) {
      recEngine.commitRecordedRegion({
        session,
        cassette,
        trackIndex,
        startMeters: 0,
        endMeters,
        generation: 1,
        recordingLevel: 0,
        dbxEnabled: false,
      });
    }
    tape.writeBlock(2, 0, new Float32Array(Math.floor(sampleRate * 0.2)).fill(-0.4));

    const result = recEngine.executeMagneticBounce({
      session,
      cassette,
      tape,
      sourceTrackIndices: [0, 1],
      targetTrackIndex: 2,
      durationSeconds: 0.2,
      processBounceAudio: (durationSamples) => new Float32Array(durationSamples).fill(0.25),
    });

    expect(result.ok).toBe(true);
    expect(session.tracks[2].recordings).toHaveLength(1);
    expect(session.tracks[2].recordings[0].generation).toBe(2);
    expect(tape.readSample(2, 100)).toBeCloseTo(0.25, 6);
  });

  it('preserva la toma destino si falla el render offline del bounce', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-bounce-rollback', label: 'Bounce rollback' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec,
      sampleRate
    );
    const session = createInitialTascam244Session({
      id: 'sess-bounce-rollback',
      cassetteId: cassette.id,
      sampleRate,
    });
    session.recordingMode = 'sync';
    const recEngine = new RecordingEngine();
    const endMeters = 0.09525 * 0.2;

    for (const trackIndex of [0, 1, 2]) {
      recEngine.commitRecordedRegion({
        session,
        cassette,
        trackIndex,
        startMeters: 0,
        endMeters,
        generation: 1,
        recordingLevel: 0,
        dbxEnabled: false,
      });
    }
    const original = new Float32Array(Math.floor(sampleRate * 0.2)).fill(-0.4);
    tape.writeBlock(2, 0, original);
    const originalRegionId = session.tracks[2].recordings[0].id;
    const originalErasePasses = cassette.magneticState.cumulativeErasePasses;

    const result = recEngine.executeMagneticBounce({
      session,
      cassette,
      tape,
      sourceTrackIndices: [0, 1],
      targetTrackIndex: 2,
      durationSeconds: 0.2,
      processBounceAudio: () => {
        throw new Error('offline renderer failed');
      },
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('la pista destino no fue modificada');
    expect(tape.readSample(2, 100)).toBeCloseTo(-0.4, 6);
    expect(session.tracks[2].recordings).toHaveLength(1);
    expect(session.tracks[2].recordings[0].id).toBe(originalRegionId);
    expect(cassette.magneticState.cumulativeErasePasses).toBe(originalErasePasses);
  });

  it('rechaza un render de bounce truncado sin borrar la pista destino', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-bounce-short', label: 'Bounce short' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec,
      sampleRate
    );
    const session = createInitialTascam244Session({
      id: 'sess-bounce-short',
      cassetteId: cassette.id,
      sampleRate,
    });
    session.recordingMode = 'sync';
    const recEngine = new RecordingEngine();
    const endMeters = 0.09525 * 0.2;

    for (const trackIndex of [0, 1, 2]) {
      recEngine.commitRecordedRegion({
        session,
        cassette,
        trackIndex,
        startMeters: 0,
        endMeters,
        generation: 1,
        recordingLevel: 0,
        dbxEnabled: false,
      });
    }
    tape.writeBlock(2, 0, new Float32Array(Math.floor(sampleRate * 0.2)).fill(-0.4));

    const result = recEngine.executeMagneticBounce({
      session,
      cassette,
      tape,
      sourceTrackIndices: [0, 1],
      targetTrackIndex: 2,
      durationSeconds: 0.2,
      processBounceAudio: () => new Float32Array(32).fill(0.25),
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('buffer incompleto');
    expect(tape.readSample(2, 100)).toBeCloseTo(-0.4, 6);
    expect(session.tracks[2].recordings).toHaveLength(1);
    expect(session.tracks[2].recordings[0].generation).toBe(1);
  });

  it('rechaza muestras no finitas antes de sobrescribir el bounce', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-bounce-nan', label: 'Bounce invalid sample' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TASCAM_244_CASSETTE_FORMAT.nominalSpeedMetersPerSec,
      sampleRate
    );
    const session = createInitialTascam244Session({
      id: 'sess-bounce-nan',
      cassetteId: cassette.id,
      sampleRate,
    });
    session.recordingMode = 'sync';
    const recEngine = new RecordingEngine();
    const endMeters = 0.09525 * 0.2;
    for (const trackIndex of [0, 1, 2]) {
      recEngine.commitRecordedRegion({
        session,
        cassette,
        trackIndex,
        startMeters: 0,
        endMeters,
        generation: 1,
        recordingLevel: 0,
        dbxEnabled: false,
      });
    }
    tape.writeBlock(2, 0, new Float32Array(Math.floor(sampleRate * 0.2)).fill(-0.4));

    const invalid = new Float32Array(Math.floor(sampleRate * 0.2)).fill(0.25);
    invalid[100] = Number.NaN;
    const result = recEngine.executeMagneticBounce({
      session,
      cassette,
      tape,
      sourceTrackIndices: [0, 1],
      targetTrackIndex: 2,
      durationSeconds: 0.2,
      processBounceAudio: () => invalid,
    });

    expect(result.ok).toBe(false);
    expect(result.error).toContain('muestra inválida');
    expect(tape.readSample(2, 100)).toBeCloseTo(-0.4, 6);
    expect(session.tracks[2].recordings[0].generation).toBe(1);
  });
});
