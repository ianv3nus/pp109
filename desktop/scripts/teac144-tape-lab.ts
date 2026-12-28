/**
 * TEAC 144 standalone head/tape measurement lab.
 * Runs the actual production DSP stages in isolation; no CASE imports.
 * Usage: npx tsx desktop/scripts/teac144-tape-lab.ts
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Teac144RecordHeadStage, Teac144PlaybackHeadStage } from '../../src/dsp/heads/Teac144Head60574550';
import { MagneticTapeStage } from '../../src/dsp/tape/MagneticTapeStage';

const SR = 44100;
const DURATION = 1.0;
const N = Math.floor(SR * DURATION);
const LEVEL = 0.1;
const FREQUENCIES = [40, 80, 125, 250, 500, 1000, 2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000];

function makeTone(freq: number): Float32Array {
  const x = new Float32Array(N);
  for (let i = 0; i < N; i++) x[i] = LEVEL * Math.sin(2 * Math.PI * freq * i / SR);
  return x;
}
function amplitudeAt(x: Float32Array, freq: number): number {
  const start = Math.floor(N * 0.25);
  const count = N - start;
  let re = 0, im = 0;
  for (let i = start; i < N; i++) {
    const phase = 2 * Math.PI * freq * i / SR;
    re += x[i] * Math.cos(phase);
    im -= x[i] * Math.sin(phase);
  }
  return 2 * Math.hypot(re, im) / count;
}
function db(value: number): number { return 20 * Math.log10(Math.max(1e-12, value)); }
function renderVariant(input: Float32Array, useHead: boolean, useTape: boolean): Float32Array {
  const out = new Float32Array(N);
  const head = useHead ? new Teac144RecordHeadStage(SR) : null;
  const tape = useTape ? new MagneticTapeStage(SR, undefined, 0) : null;
  let pos = 0;
  // Keep production block API; fixed 256-frame chunks match the TEAC 144 target.
  while (pos < N) {
    const count = Math.min(256, N - pos);
    const src = input.subarray(pos, pos + count);
    const temp = new Float32Array(count);
    if (head) head.processRecordBlock(src, temp, count);
    else temp.set(src);
    if (tape) {
      const tapeOut = new Float32Array(count);
      tape.processRecordBlock(temp, tapeOut, count);
      out.set(tapeOut, pos);
    } else out.set(temp, pos);
    pos += count;
  }
  return out;
}
function bench(useHead: boolean, useTape: boolean, tracks = 4): number {
  const input = makeTone(1000);
  const start = performance.now();
  for (let track = 0; track < tracks; track++) renderVariant(input, useHead, useTape);
  return performance.now() - start;
}
async function main() {
  const rows: Array<Record<string, number>> = [];
  for (const f of FREQUENCIES) {
    const input = makeTone(f);
    const dry = amplitudeAt(input, f);
    const head = amplitudeAt(renderVariant(input, true, false), f);
    const tape = amplitudeAt(renderVariant(input, false, true), f);
    const combined = amplitudeAt(renderVariant(input, true, true), f);
    rows.push({
      frequencyHz: f,
      dryDb: db(dry / dry),
      recordHeadDb: db(head / dry),
      tapeRecordDb: db(tape / dry),
      headPlusTapeDb: db(combined / dry),
    });
  }
  const iterations = 7;
  const timing: Record<string, number> = {};
  for (const [name, h, t] of [['dry', false, false], ['head', true, false], ['tape', false, true], ['head+tape', true, true]] as const) {
    const samples: number[] = [];
    for (let i = 0; i < iterations; i++) samples.push(bench(h, t));
    samples.sort((a, b) => a - b);
    timing[name] = samples[Math.floor(samples.length / 2)];
  }
  const report = {
    title: 'TEAC 144 — isolated record head and magnetic tape DSP',
    source: 'Production classes: Teac144RecordHeadStage and MagneticTapeStage',
    sampleRate: SR,
    blockSize: 256,
    toneLevelPeak: LEVEL,
    toneDurationSeconds: DURATION,
    frequencyResponse: rows,
    fourTrackRenderMsMedian: timing,
    notes: [
      'These are measurements of the software emulation, not a physical TEAC 144.',
      'Frequency response uses steady-state single-tone amplitude; nonlinear harmonics are not represented by this table.',
      'Noise is excluded from this record-side measurement; playback-head and full record/playback loop require a separate calibrated pass.',
      'CPU timings are local-runtime dependent; compare variants on the same machine and runtime.'
    ]
  };
  const outDir = resolve('artifacts/teac144-tape-lab');
  await mkdir(outDir, { recursive: true });
  await writeFile(resolve(outDir, 'report.json'), JSON.stringify(report, null, 2));
  const csv = ['frequencyHz,dryDb,recordHeadDb,tapeRecordDb,headPlusTapeDb', ...rows.map(r =>
    [r.frequencyHz, r.dryDb, r.recordHeadDb, r.tapeRecordDb, r.headPlusTapeDb].join(',')
  )].join('\n');
  await writeFile(resolve(outDir, 'frequency-response.csv'), csv);
  console.log(JSON.stringify({ output: outDir, timing, frequencyPoints: rows.length }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
