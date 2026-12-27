import { TEAC144_CHANNEL_UNITY, TEAC144_MASTER_UNITY } from '../../mixer/teac144Taper';
import type { LinearFaderScaleMark } from './LinearFader';

const marks = (unity: number): readonly LinearFaderScaleMark[] => [
  ...[10, 7, 5, 3, 1, 0].map((n) => ({ pos: n / 10, text: String(n), major: n === 10 || n === 5 || n === 0 })),
  { pos: unity, text: '0dB', major: true, unity: true },
];

export const TEAC144_CHANNEL_SCALE_MARKS = marks(TEAC144_CHANNEL_UNITY);
export const TEAC144_MASTER_SCALE_MARKS = marks(TEAC144_MASTER_UNITY);
