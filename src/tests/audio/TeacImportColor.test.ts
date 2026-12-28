import { describe, it, expect } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';

describe('color al importar', () => {
  it('cambia la cinta solo cuando se pide', async () => {
    const engine = new AudioEngine(undefined, { machineId: 'teac-144' });
    engine.insertNewBlankCassette({ label: 'c', formulationId: 'tdk-sa', lengthCode: 'C-60' });
    const tone = new Float32Array(48000);
    for (let i = 0; i < tone.length; i++) tone[i] = 0.6 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    engine.importFloat32ToTrack(0, tone, 48000, 'x');
    const read = () => { const b = new Float32Array(20000); (engine as any).tape.readBlock(0, 10000, b, b.length); return b; };
    const rms = (b: Float32Array) => Math.sqrt(b.reduce((a, v) => a + v * v, 0) / b.length);
    const before = read();
    engine.applyTeacColorToImport(0);
    await (engine as any).teacColorRunner;
    const after = read();
    const diff = after.map((v, i) => v - before[i]) as Float32Array;
    expect(rms(diff)).toBeGreaterThan(1e-4);
    engine.dispose();
  });
});
