import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../engine/AudioEngine';
import { findMissingHardwareDevices } from '../../session/ProjectManager';

const SR = 44100;

describe('Bounce interno del TEAC 144: alineación con las pistas de origen', () => {
  it('la copia no se corre en el tiempo (sin flanger al reproducirlas juntas)', () => {
    const engine = new AudioEngine(undefined, { machineId: 'teac-144', sampleRate: SR });
    try {
      (engine as any).teacTapeColorEnabled = false;
      let seed = 1;
      const noise = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
      const input = Float32Array.from({ length: SR * 3 }, () => 0.1 * noise());
      engine.importFloat32ToTrack(0, input, SR, 'ruido', { setInputSelectTape: true });
      expect(engine.bounceTracks([0], 3).ok).toBe(true);

      const source = engine.readTapeRange(0, 0, SR * 3);
      const copy = engine.readTapeRange(3, 0, SR * 3);
      for (const seconds of [0.2, 1, 1.8, 2.6]) {
        const from = Math.floor(seconds * SR);
        let best = 0;
        let bestLag = 0;
        for (let lag = -50; lag <= 50; lag++) {
          let dot = 0;
          let a = 0;
          let b = 0;
          for (let i = from; i < from + 2048; i++) {
            dot += source[i] * copy[i + lag];
            a += source[i] ** 2;
            b += copy[i + lag] ** 2;
          }
          const corr = dot / Math.sqrt(a * b);
          if (corr > best) {
            best = corr;
            bestLag = lag;
          }
        }
        expect(Math.abs(bestLag)).toBeLessThanOrEqual(1);
        expect(best).toBeGreaterThan(0.98);
      }
    } finally {
      engine.dispose();
    }
  });
});

describe('Abrir un proyecto con la placa apagada', () => {
  it('avisa sin mostrar el identificador interno', () => {
    const id = 'f6b6185f625d3b88c1874a68e33eeb8a';
    const [missing] = findMissingHardwareDevices(
      [
        {
          channelNumber: 4,
          inputSelect: 'mic-line',
          audioInputDeviceId: id,
          audioInputDeviceLabel: id,
          audioInputChannel: 2,
          recArmed: false,
        },
      ],
      []
    );
    expect(missing.deviceLabel).toBe('placa sin conectar');
    expect(missing.deviceId).toBe(id);
  });
});
