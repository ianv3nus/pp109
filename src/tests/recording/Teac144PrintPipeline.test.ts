import { describe, expect, it } from 'vitest';
import { createCassetteState, SparseTapeMedium } from '../../cassette/Cassette';
import { Tascam244DspKernel } from '../../dsp/tape/TapeCoreKernel';
import { AudioEngine } from '../../engine/AudioEngine';
import { renderKernelOffline } from '../../engine/OfflineRenderer';
import { RecordingEngine } from '../../engine/RecordingEngine';
import { TransportEngine } from '../../engine/TransportEngine';
import { TEAC_144_HARDWARE_CONFIG } from '../../machines/teac144/Teac144Config';
import { createInitialTascam244Session } from '../../session/Session';

function makeTone(sampleRate: number, samples: number, frequencyHz: number): Float32Array {
  const output = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    output[i] = 0.22 * Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate);
  }
  return output;
}

describe('TEAC 144 print pipeline', () => {
  it('merges printed ranges and invalidates only samples overwritten or erased', () => {
    const cassette = createCassetteState({ id: 'cas-print-ranges', label: 'Print ranges' });
    const tape = new SparseTapeMedium(
      cassette.totalLengthMeters,
      TEAC_144_HARDWARE_CONFIG.cassette.defaultFormatSpec.nominalSpeedMetersPerSec,
      44100,
      4
    );
    tape.markPrintedRange(0, 100, 200);
    tape.markPrintedRange(0, 190, 240);
    tape.writeSample(0, 120, 0.5);
    tape.writeSample(0, 121, 0.5);

    expect(tape.hasPrintedRanges()).toBe(true);
    expect(tape.isSamplePrinted(0, 119)).toBe(true);
    expect(tape.isSamplePrinted(0, 120)).toBe(false);
    expect(tape.isSamplePrinted(0, 121)).toBe(false);
    expect(tape.isSamplePrinted(0, 122)).toBe(true);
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

  it('persists the print version on committed recording metadata', () => {
    const cassette = createCassetteState({ id: 'cas-print-region', label: 'Print region' });
    const session = createInitialTascam244Session({
      id: 'sess-print-region',
      cassetteId: cassette.id,
    });
    const engine = new RecordingEngine(TEAC_144_HARDWARE_CONFIG);
    const region = engine.commitRecordedRegion({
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
    expect(region.printVersion).toBe(1);
    expect(session.tracks[0].recordings[0].printVersion).toBe(1);
  });

  it('builds a coherent large PCM snapshot in cooperative tape-sized chunks', async () => {
    const sampleRate = 44100;
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      sampleRate,
    });
    try {
      const source = makeTone(sampleRate, 150000, 431);
      engine.getTapeMedium().writeBlock(0, 0, source);
      const snapshot = await engine.getTrackPcmBuffers();
      expect(snapshot.tracks[0].length).toBe(source.length);
      expect(snapshot.trackRevisions[0]).toBe(engine.getTapeMedium().getTrackRevision(0));
      for (let i = 0; i < source.length; i += 997) {
        expect(snapshot.tracks[0][i]).toBeCloseTo(source[i], 6);
      }
    } finally {
      engine.dispose();
    }
  });

  it('renders and writes a TEAC 144 final print through the production AudioEngine path', () => {
    const sampleRate = 44100;
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      sampleRate,
    });
    try {
      const tape = engine.getTapeMedium();
      const speed = engine.getHardwareConfig().cassette.defaultFormatSpec.nominalSpeedMetersPerSec;
      const source = makeTone(sampleRate, 4096, 997);
      tape.writeBlock(0, 0, source);
      const endMeters = (source.length / sampleRate) * speed;
      const printRegion = (
        engine as unknown as {
          printTeac144RecordedRegion: (
            trackIndex: 0,
            startMeters: number,
            endMeters: number,
            nrMode: 'dolby-b' | 'off'
          ) => boolean;
        }
      ).printTeac144RecordedRegion.bind(engine);

      expect(printRegion(0, 0, endMeters, 'dolby-b')).toBe(true);
      expect(tape.isSamplePrinted(0, 0)).toBe(true);
      const printed = new Float32Array(source.length);
      tape.readBlock(0, 0, printed, printed.length);
      let difference = 0;
      for (let i = 0; i < printed.length; i++) {
        expect(Number.isFinite(printed[i])).toBe(true);
        difference += Math.abs(printed[i] - source[i]);
      }
      expect(difference).toBeGreaterThan(0.01);
    } finally {
      engine.dispose();
    }
  });

  it('finalizes a region asynchronously and supports PCM Undo/Redo', async () => {
    const sampleRate = 44100;
    const engine = new AudioEngine(undefined, {
      machineId: 'teac-144',
      sampleRate,
    });
    try {
      const tape = engine.getTapeMedium();
      const speed = engine.getHardwareConfig().cassette.defaultFormatSpec.nominalSpeedMetersPerSec;
      const source = makeTone(sampleRate, 4096, 733);
      tape.writeBlock(0, 0, source);
      const endMeters = (source.length / sampleRate) * speed;
      const internals = engine as unknown as {
        session: ReturnType<AudioEngine['getSnapshot']>['session'];
        cassette: ReturnType<AudioEngine['getSnapshot']>['cassette'];
        enqueueTeac144PrintJobs: (jobs: Array<{
          trackIndex: 0;
          regionId: string;
          startMeters: number;
          endMeters: number;
          nrMode: 'dolby-b' | 'off';
        }>) => void;
        pendingTeac144Prints: Promise<void>;
      };
      const region = engine.recordingEngine.commitRecordedRegion({
        session: internals.session,
        cassette: internals.cassette,
        trackIndex: 0,
        startMeters: 0,
        endMeters,
        generation: 1,
        recordingLevel: 0,
        dbxEnabled: false,
        nrMode: 'dolby-b',
      });
      internals.enqueueTeac144PrintJobs([{
        trackIndex: 0,
        regionId: region.id,
        startMeters: 0,
        endMeters,
        nrMode: 'dolby-b',
      }]);
      await internals.pendingTeac144Prints;

      expect(engine.getTeac144PrintStatus()).toEqual({ pending: false, error: null });
      expect(engine.getSnapshot().session.tracks[0].recordings[0].printVersion).toBe(1);
      expect(tape.isSamplePrinted(0, 0)).toBe(true);
      expect(engine.getTapeEditHistoryStatus().canUndo).toBe(true);

      expect(await engine.undoTapeEdit()).toBe(true);
      expect(engine.getSnapshot().session.tracks[0].recordings[0].printVersion).toBeUndefined();
      expect(tape.isSamplePrinted(0, 0)).toBe(false);

      expect(await engine.redoTapeEdit()).toBe(true);
      expect(engine.getSnapshot().session.tracks[0].recordings[0].printVersion).toBe(1);
      expect(tape.isSamplePrinted(0, 0)).toBe(true);
    } finally {
      engine.dispose();
    }
  });

  it('bypasses playback head, tape stage and Dolby B for already printed samples', () => {
    const sampleRate = 44100;
    const cassette = createCassetteState({ id: 'cas-teac-print-bypass', label: 'TEAC print bypass' });
    const source = makeTone(sampleRate, 4096, 997);

    const render = (printed: boolean): Float32Array => {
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
        const result = renderKernelOffline({
          kernel,
          totalSamples: 1024,
          blockSize: 256,
          captureTrackOutputs: true,
        });
        return result.trackOutputs![0];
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
