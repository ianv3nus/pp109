import type { EqualizerTopology } from '../../machines/MachineHardwareConfig';

export interface EqExtraBandParams {
  readonly highShelfGainDb?: number;
  readonly highShelfFreqHz?: number;
}

/**
 * Common channel-strip equalizer interface shared across Portastudio models
 * while keeping model-specific topologies strictly separated (e.g. 244 Parametric vs 144 Baxandall vs MG1212 3-Band).
 */
export interface ChannelEqualizer {
  readonly topology: EqualizerTopology;
  update(
    lowFreqHz: number,
    lowGainDb: number,
    highFreqHz: number,
    highGainDb: number,
    immediate?: boolean,
    extraBands?: EqExtraBandParams
  ): void;
  reset(): void;
  processSample(x: number): number;
  isIdentityAndZeroState?(): boolean;
  /** Los tres permiten procesar un bloque por adelantado y deshacerlo si hay que repetirlo. */
  isSteady?(): boolean;
  saveState?(out: Float64Array): void;
  restoreState?(from: Float64Array): void;
}
