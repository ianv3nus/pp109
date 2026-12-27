import { describe, expect, it } from 'vitest';
import {
  TEAC144_CHANNEL_UNITY,
  TEAC144_MASTER_UNITY,
  teac144ChannelGain,
  teac144MasterGain,
  teac144PanLeft,
  teac144PanRight,
} from '../../mixer/teac144Taper';

const db = (gain: number) => 20 * Math.log10(gain);

describe('Curvas del TEAC 144 según el esquema', () => {
  it('fader y master: máximos, 0 dB y silencio', () => {
    expect(db(teac144ChannelGain(1))).toBeCloseTo(5.7, 1);
    expect(db(teac144MasterGain(1))).toBeCloseTo(6.2, 1);
    expect(db(teac144ChannelGain(TEAC144_CHANNEL_UNITY))).toBeCloseTo(0, 1);
    expect(db(teac144MasterGain(TEAC144_MASTER_UNITY))).toBeCloseTo(0, 1);
    expect(db(teac144ChannelGain(0.5))).toBeCloseTo(-10.9, 1);
    expect(teac144ChannelGain(0)).toBe(0);
    expect(teac144MasterGain(0)).toBe(0);
  });

  it('paneo: centro -1,7 dB, extremos cerrados y simétrico', () => {
    expect(db(teac144PanLeft(0))).toBeCloseTo(-1.7, 1);
    expect(db(teac144PanRight(0))).toBeCloseTo(-1.7, 1);
    expect(teac144PanLeft(-1)).toBeCloseTo(1, 6);
    expect(teac144PanRight(-1)).toBe(0);
    expect(db(teac144PanLeft(0.5))).toBeCloseTo(-4.9, 1);
    expect(teac144PanLeft(0.3)).toBeCloseTo(teac144PanRight(-0.3), 9);
  });
});
