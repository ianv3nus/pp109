import { teac144ChannelGain, teac144MasterGain, teac144PositionForGain } from '../../mixer/teac144Taper';

// Las pruebas expresan niveles en la escala antigua (0 dB en 7); aquí se traducen a la curva del 144.
const oldGain = (position: number) => Math.pow(position / 0.7, 1.8);

export const teac144ChannelPositionFor = (oldPosition: number) =>
  teac144PositionForGain(teac144ChannelGain, oldGain(oldPosition));

export const teac144MasterPositionFor = (oldPosition: number) =>
  teac144PositionForGain(teac144MasterGain, oldGain(oldPosition));
