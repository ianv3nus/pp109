import { BiquadFilter } from '../filters/BiquadFilter';
import { fastTanh } from '../filters/FastMath';
import { HalfBand2xStage, HB_COEFFS_S1_K12, HB_COEFFS_S2_K6 } from '../filters/HalfBandFir';
import { NOMINAL_0VU_INTERNAL } from '../preamps/ChannelPreamp';
import { StageMeterTelemetry } from '../metering/ChannelMeter';
import { StereoSamplePair } from './ProcessorRegistry';

/**
 * STAGE 1 — FORMAL DATA SPECIFICATION & EVIDENCE CLASSIFICATION
 * ============================================================
 * CASE REEL TAPE MACHINES — Independent Electroacoustic Open-Reel Analog Tape Emulation
 * Inspired functionally by Slate Digital Virtual Tape Machines (VTM), developed natively for C.A.S.E.
 *
 * Explicit evidence status per design discipline (post physical-fidelity remediation):
 *
 * [VERIFIED]
 * - Two machine classes and formats:
 *   1) Studer A827 (2" 16-track multitrack, 15 & 30 ips; NRG Recording inspiration).
 *      Architecture: transformer-coupled INPUT, transformerless electronically balanced OUTPUT.
 *   2) Studer A80 RC-2-1/2" (1/2" 2-track mastering variant ONLY — NOT 1/4", 15 & 30 ips).
 *      Architecture: transformer-coupled INPUT and transformer-coupled OUTPUT.
 * - Exclusive tape speeds: 15 ips (0.381 m/s) and 30 ips (0.762 m/s).
 * - Quantegy / Ampex 456 datasheet reference values (under published test conditions):
 *   Coercivity ~320 Oe, Retentivity ~1500 G, Oxide thickness ~12.7 µm (+6 / 370 nWb/m class,
 *   ~+12.3 dB @ 3% THD 1 kHz in manufacturer ref test setup).
 * - Quantegy GP9 datasheet reference values (under published test conditions):
 *   Coercivity ~370 Oe, Retentivity ~1600 G, Oxide thickness ~17.7 µm (+9 / 520 nWb/m class,
 *   ~+17.5 dB @ 3% THD 1 kHz in manufacturer ref test setup; ~+5.2 dB differential over 456).
 * - International equalization time-constant standards (distinct per speed):
 *   - NAB @ 15 ips: 3180 µs (~50 Hz LF) / 50 µs (~3183 Hz HF).
 *   - CCIR / IEC1 @ 15 ips: ∞ (flat LF) / 35 µs (~4547 Hz HF).
 *   - AES / IEC2 @ 30 ips: ∞ (flat LF) / 17.5 µs (~9095 Hz HF).
 *     (There is no standard NAB 30 ips curve with 3180 µs LF boost; 30 ips resolves cleanly to AES/IEC2.)
 * - VTM functional control set & calibration convention:
 *   -18 dBFS = nominal 0 VU ref, Calibration trim (-24..-12 dB where lower values drive tape hotter),
 *   Bias (Low/Normal/High), Bass Alignment, Wow & Flutter (0..100%), Noise Reduction (-80..0 dB,
 *   default -24 dB), Hiss Automute, VU Ballistics (Fast/Mid/Slow), I/O Link, and 8-group linking rules.
 * - C.A.S.E. internal nominal level (NOMINAL_0VU_INTERNAL = 0.1) & 48 kHz canonical project standard.
 *
 * [APPROXIMATION]
 * - Absolute 3% THD operating point relative to C.A.S.E.'s internal 0 VU (calibrated to +6..+6.8 dB
 *   for FG456 and +11.2..+12 dB for FG9 on A827 15 ips Normal so the differential matches ~+5.2 dB;
 *   exact physical nWb/m mapping to NOMINAL_0VU_INTERNAL depends on studio alignment 250 vs 320 nWb/m).
 * - Dedicated input/output iron-core transformer LF flux saturation, phase coupling, and winding bandwidth
 *   (architectural presence is VERIFIED from Studer manuals; exact core B-H curves are APPROXIMATION).
 * - Reduced Jiles-Atherton minor-loop hysteresis + AC-biased odd-dominant remanence transfer curve
 *   mapping 456 vs GP9 coercivity/retentivity/thickness to distinct knee, compression, and IMD behavior.
 * - Head pole-tip geometry, head-bump center frequencies & Q, calibrated record HF alignment trim,
 *   and Vicanek matched 2-pole analog magnitude filters avoiding bilinear Nyquist cramping at 44.1/48/96 kHz.
 * - Bounded 1st-order RC shelving approximations of NAB/CCIR-IEC1/AES-IEC2 pre/de-emphasis curves
 *   (preserving the ~+2.5 dB NAB-vs-CCIR 10 kHz pre-emphasis difference and flat linear small-signal path).
 * - Bass Alignment contour filter (calibrated head-bump/sub-low alignment range ±6 dB).
 * - Decoupled multi-component tape hiss, 1/f electronics noise, and signal-dependent modulation noise
 *   spectral densities with RMS bandwidth normalization across 15/30 ips, plus Hiss Automute hysteresis.
 * - Subjective 0..100% Wow & Flutter / Scrape / Contact AM modulation profiles (NOT IEC weighted % claim).
 *
 * [PENDING]
 * - Direct swept-sine & B-H analyzer laboratory measurements on physical NRG Studer A827 (2" 16-track)
 *   and Studer A80 RC-2-1/2" mastering hardware units with fresh Quantegy 456 vs GP9 batches.
 * - Direct bench characterization of Studer 1.022.302 / A80 output audio transformers and A827 input transformers.
 * - Exact batch-to-batch magnetic oxide thickness tolerance (12.7 vs 14.0 µm noted across historical 456 literature).
 * - Official manufacturer absolute 3% THD reference fluxivity mapping (185 vs 250 vs 320 nWb/m).
 *
 * [NOT_APPLICABLE]
 * - Audible 150 kHz ultrasonic AC bias oscillator carrier (modeled purely via effective electroacoustic bias
 *   transfer without injecting audible ultrasonic tone or Nyquist foldback).
 * - Cassette speeds (1-7/8 / 3-3/4 ips) and Dolby B / dbx Type II companders (Noise Reduction here is
 *   VTM-style additive noise floor attenuation + optional Hiss Automute).
 * - Cumulative aging, oxide wear, tape stretch, or automatic demagnetization.
 */
export type ReelTapeEvidenceTag = 'VERIFIED' | 'APPROXIMATION' | 'PENDING' | 'NOT_APPLICABLE';

export type ReelTapeMachineId = 'A827' | 'A80_RC';
export type ReelTapeFormulationId = 'FG456' | 'FG9';
export type ReelTapeSpeedIps = 15 | 30;
export type ReelTapeBiasLevel = 'LOW' | 'NORMAL' | 'HIGH';
export type ReelTapeCalibrationType = 'NAB' | 'CCIR';
export type ReelTapeEqStandardId = 'NAB' | 'CCIR_IEC1' | 'AES_IEC2';
export type ReelTapeVuBallistics = 'FAST' | 'MID' | 'SLOW';

export interface ReelTapeEqStandardSpec {
  readonly id: ReelTapeEqStandardId;
  readonly label: string;
  readonly speedIps: ReelTapeSpeedIps;
  readonly lfTimeConstUs: number | null; // null === ∞ (flat LF, no bass boost)
  readonly hfTimeConstUs: number;
  readonly lfCornerHz: number | null;
  readonly hfCornerHz: number;
  readonly hfCapHz: number; // Realistic record amp HF pole limit
  readonly lfCapHz: number | null; // Realistic NAB LF shelf limit
  readonly historicalNotes: string;
}

export const REEL_TAPE_EQ_STANDARDS: Readonly<Record<ReelTapeEqStandardId, ReelTapeEqStandardSpec>> = {
  NAB: {
    id: 'NAB',
    label: 'NAB (3180 µs / 50 µs)',
    speedIps: 15,
    lfTimeConstUs: 3180,
    hfTimeConstUs: 50,
    lfCornerHz: 1e6 / (2 * Math.PI * 3180), // ~50.05 Hz
    hfCornerHz: 1e6 / (2 * Math.PI * 50), // ~3183.1 Hz
    hfCapHz: 22000,
    lfCapHz: 18,
    historicalNotes: 'Estándar norteamericano a 15 ips (con realce LF 3180 µs y HF 50 µs).',
  },
  CCIR_IEC1: {
    id: 'CCIR_IEC1',
    label: 'CCIR / IEC1 (∞ / 35 µs)',
    speedIps: 15,
    lfTimeConstUs: null,
    hfTimeConstUs: 35,
    lfCornerHz: null,
    hfCornerHz: 1e6 / (2 * Math.PI * 35), // ~4547.3 Hz
    hfCapHz: 22000,
    lfCapHz: null,
    historicalNotes: 'Estándar europeo a 15 ips (sin realce LF; HF 35 µs, ~2.5 dB menos @ 10 kHz que NAB).',
  },
  AES_IEC2: {
    id: 'AES_IEC2',
    label: 'AES / IEC2 (∞ / 17.5 µs)',
    speedIps: 30,
    lfTimeConstUs: null,
    hfTimeConstUs: 17.5,
    lfCornerHz: null,
    hfCornerHz: 1e6 / (2 * Math.PI * 17.5), // ~9094.6 Hz
    hfCapHz: 32000,
    lfCapHz: null,
    historicalNotes: 'Estándar internacional único a 30 ips (sin realce LF; HF 17.5 µs).',
  },
};

/**
 * Resolves the historically accurate EQ standard for a given tape speed and calibration selector.
 * At 30 ips there is no standard NAB 3180 µs curve, so both selector positions map cleanly to AES / IEC2.
 */
export function resolveReelTapeEqStandard(
  speedIps: ReelTapeSpeedIps,
  calType: ReelTapeCalibrationType
): ReelTapeEqStandardId {
  if (speedIps === 30) return 'AES_IEC2';
  return calType === 'NAB' ? 'NAB' : 'CCIR_IEC1';
}

export interface ReelTapeEvidenceEntry {
  readonly aspect: string;
  readonly valueSummary: string;
  readonly status: ReelTapeEvidenceTag;
  readonly basis: string;
}

export const REEL_TAPE_EVIDENCE_TABLE: readonly ReelTapeEvidenceEntry[] = [
  {
    aspect: 'A827 Machine Format & Speeds',
    valueSummary: 'Studer A827 · 2" 16-Pistas · 15 / 30 ips (Entrada transf., Salida sin transf.)',
    status: 'VERIFIED',
    basis: 'Manual de servicio Studer A827 (2" 16-track multitrack, entrada aislada por transformador, salida balanceada electrónica).',
  },
  {
    aspect: 'A80 RC Machine Format & Speeds',
    valueSummary: 'Studer A80 RC-2-1/2" · ½" 2-Pistas · 15 / 30 ips (Entrada y Salida transf.)',
    status: 'VERIFIED',
    basis: 'Específico variante de mastering ½" 2 pistas (sin extrapolación de ¼"), transformadores de entrada y salida.',
  },
  {
    aspect: 'FG456 Magnetic Reference (Ampex/Quantegy 456)',
    valueSummary: '~320 Oe, ~1500 G, ~12.7 µm, +12.3 dB @ 3% THD ref (calibración interna APPROXIMATION)',
    status: 'VERIFIED',
    basis: 'Ficha técnica Quantegy 456 (variación histórica 12.7–14.0 µm y mapeo nWb/m→0 VU interno marcados PENDING).',
  },
  {
    aspect: 'FG9 Magnetic Reference (Quantegy GP9)',
    valueSummary: '~370 Oe, ~1600 G, ~17.7 µm, +17.5 dB @ 3% THD ref (~+5.2 dB diff sobre FG456)',
    status: 'VERIFIED',
    basis: 'Ficha técnica Quantegy GP9 en condiciones publicadas de ensayo.',
  },
  {
    aspect: 'EQ Standards (NAB / CCIR-IEC1 / AES-IEC2)',
    valueSummary: '15 ips: NAB (3180/50 µs), CCIR-IEC1 (∞/35 µs) · 30 ips: AES-IEC2 (∞/17.5 µs)',
    status: 'VERIFIED',
    basis: 'Estándares internacionales NAB / IEC1(CCIR) / IEC2(AES); 30 ips no usa 3180 µs LF.',
  },
  {
    aspect: 'Transformer Stage (A827 In / A80 RC In+Out)',
    valueSummary: 'Flujo LF Faraday + saturación de núcleo impar dominante + LPF devanado sin cramping',
    status: 'APPROXIMATION',
    basis: 'Presencia arquitectónica verificada en manuales Studer; curvas B-H de transformadores físicos PENDING.',
  },
  {
    aspect: 'HF Alignment & Matched Digital Filters (No Cramping)',
    valueSummary: 'Vicanek 2-pole matched LP + trim de alineación REC HF (A827 ±2 dB @ 15 ips)',
    status: 'APPROXIMATION',
    basis: 'Elimina el cramping bilineal en 44.1/48/96 kHz preservando diferencias entre máquinas, velocidades y cintas.',
  },
  {
    aspect: 'Head Bump Frequencies & Wavelength Doubling',
    valueSummary: 'A827 ~56/112 Hz · A80 RC ~46/92 Hz (f_30 = 2 × f_15)',
    status: 'APPROXIMATION',
    basis: 'Física de longitud de onda λ = v / f verificada; amplitud/Q calibrados sobre geometría típica.',
  },
  {
    aspect: 'AC-Biased Hysteresis, Bias HF & Harmonic Structure',
    valueSummary: 'Jiles-Atherton reducido + curva impar dominante (H3 > H2) + asimetría residual separada',
    status: 'APPROXIMATION',
    basis: 'Calibrado electroacústicamente; curvas B-H directas de cabezales/cintas físicos están PENDING.',
  },
  {
    aspect: 'Decoupled Noise Floor & Wow/Flutter (0..100%)',
    valueSummary: 'Hiss, electrónica 1/f y modulación totalmente desacoplados + normalización RMS 15/30 ips',
    status: 'APPROXIMATION',
    basis: 'Escala perceptiva tipo VTM (25%=bien mantenida, 50%=típica, 100%=desgastada), no % DIN/IEC absoluto.',
  },
  {
    aspect: '48 kHz Canonical Internal & 4x Linear-Phase OS',
    valueSummary: '4x polyphase FIR halfband + compensación PDC entera exacta',
    status: 'VERIFIED',
    basis: 'Estándar arquitectónico de C.A.S.E. y retardo de grupo medido.',
  },
];

export interface TransformerStageSpec {
  readonly label: string;
  readonly couplingHpfHz: number;
  readonly windingLpfHz: number;
  readonly windingQ: number;
  readonly fluxCornerHz: number; // LF core magnetization corner (Faraday ∫V dt)
  readonly satDriveScale: number; // Relative to NOMINAL_0VU_INTERNAL (higher = cleaner iron)
  readonly hfSatBlend: number; // Fraction of direct V saturation vs LF flux saturation
  readonly evenAsym: number; // Very subtle residual core/winding asymmetry (separate from tape!)
  readonly warmthShelfHz: number;
  readonly warmthDb: number;
}

export interface ReelTapeMachineSpec {
  readonly index: 0 | 1;
  readonly id: ReelTapeMachineId;
  readonly name: string;
  readonly role: string;
  readonly formatLabel: string;
  readonly trackWidthMm: number;
  readonly reproGapMeters: number;
  readonly baseSpacingMeters: number;
  readonly headBumpFreq15Hz: number;
  readonly headBumpGain15Db: number;
  readonly headBumpGain30Db: number;
  readonly headBumpQ: number;
  readonly subDipFreq15Hz: number;
  readonly subDipGain15Db: number;
  readonly noiseFloorOffsetDb: number; // Relative to A827 (A80 RC 1/2" 2-track has higher SNR)
  readonly flutterScale: number; // Mechanical transport stiffness multiplier
  readonly wowFreqHz: number;
  readonly flutterFreq15Hz: number;
  readonly scrapeFreq15Hz: number;
  readonly electronicsWarmthDb: number;
  readonly electronicsTransformerLPFHz: number;
  readonly inputTransformer: TransformerStageSpec | null;
  readonly outputTransformer: TransformerStageSpec | null;
}

export const REEL_TAPE_MACHINES: readonly [ReelTapeMachineSpec, ReelTapeMachineSpec] = [
  {
    index: 0,
    id: 'A827',
    name: 'Studer A827',
    role: 'Multitrack',
    formatLabel: '2" · 16 Pistas (NRG Recording)',
    trackWidthMm: 1.78,
    reproGapMeters: 0.0000026, // 2.6 µm effective multitrack head gap
    baseSpacingMeters: 0.00000245,
    headBumpFreq15Hz: 56,
    headBumpGain15Db: 1.65,
    headBumpGain30Db: 1.05,
    headBumpQ: 1.25,
    subDipFreq15Hz: 26,
    subDipGain15Db: -0.6,
    noiseFloorOffsetDb: 0.0,
    flutterScale: 1.0,
    wowFreqHz: 0.58,
    flutterFreq15Hz: 4.7,
    scrapeFreq15Hz: 185,
    electronicsWarmthDb: 0.12,
    electronicsTransformerLPFHz: 26000, // Clean transformerless active output stage
    // Studer A827 manual: transformer-coupled INPUT, transformerless electronically balanced OUTPUT
    inputTransformer: {
      label: 'A827 Input Isolation Transformer',
      couplingHpfHz: 11.5,
      windingLpfHz: 44000,
      windingQ: 0.707,
      fluxCornerHz: 48,
      satDriveScale: 16.5, // Very high headroom modern studio isolation iron
      hfSatBlend: 0.18,
      evenAsym: 0.011,
      warmthShelfHz: 105,
      warmthDb: 0.14,
    },
    outputTransformer: null, // Explicitly transformerless active output stage
  },
  {
    index: 1,
    id: 'A80_RC',
    name: 'Studer A80 RC',
    role: 'Mastering',
    formatLabel: '½" · 2 Pistas (A80 RC-2-1/2")',
    trackWidthMm: 5.3,
    reproGapMeters: 0.00000165, // 1.65 µm precision mastering gap
    baseSpacingMeters: 0.00000155,
    headBumpFreq15Hz: 46,
    headBumpGain15Db: 0.95,
    headBumpGain30Db: 0.55,
    headBumpQ: 1.05,
    subDipFreq15Hz: 22,
    subDipGain15Db: -0.25,
    noiseFloorOffsetDb: -2.8, // Wider ½" 2-track flux path -> higher intrinsic SNR
    flutterScale: 0.74, // Mastering servo transport stability
    wowFreqHz: 0.43,
    flutterFreq15Hz: 5.4,
    scrapeFreq15Hz: 230,
    electronicsWarmthDb: 0.08,
    electronicsTransformerLPFHz: 32000, // Mastering electronics bandwidth
    // Studer A80 RC manual: transformer-coupled INPUT (1.022.302 class) AND OUTPUT
    inputTransformer: {
      label: 'A80 RC Input Transformer',
      couplingHpfHz: 9.5,
      windingLpfHz: 38000,
      windingQ: 0.74,
      fluxCornerHz: 58,
      satDriveScale: 13.5, // Subtle iron core warmth at mastering levels
      hfSatBlend: 0.16,
      evenAsym: 0.009,
      warmthShelfHz: 85,
      warmthDb: 0.18,
    },
    outputTransformer: {
      label: 'A80 RC Output Line Transformer',
      couplingHpfHz: 8.5,
      windingLpfHz: 34000,
      windingQ: 0.76,
      fluxCornerHz: 52,
      satDriveScale: 12.2, // Classic output line transformer harmonic sheen
      hfSatBlend: 0.14,
      evenAsym: 0.008,
      warmthShelfHz: 75,
      warmthDb: 0.16,
    },
  },
];

export interface ReelTapeFormulationSpec {
  readonly index: 0 | 1;
  readonly id: ReelTapeFormulationId;
  readonly name: string;
  readonly operatingClass: string;
  readonly coercivityOe: number;
  readonly retentivityG: number;
  readonly oxideThicknessUm: number;
  readonly published3PctThdDb: number;
  readonly refSaturationScale: number; // Calibrated relative to NOMINAL_0VU_INTERNAL
  readonly lfFluxWeight: number;
  readonly hfSatCeilingMult: number;
  readonly hfThicknessFactor: number;
  readonly jaPinning: number;
  readonly jaReversibility: number;
  readonly jaAlpha: number;
  readonly asymRemanence: number; // Small residual AC-bias asymmetry ONLY (NOT electronics!)
  readonly kneeHardness: number; // Higher = cleaner below knee, firmer limiting above
  readonly nativeHissOffsetDb: number;
  readonly modNoiseDepth: number;
  readonly biasHfSlopeDb: number;
}

export const REEL_TAPE_FORMULATIONS: readonly [ReelTapeFormulationSpec, ReelTapeFormulationSpec] = [
  {
    index: 0,
    id: 'FG456',
    name: 'FG456 (ref. Ampex 456)',
    operatingClass: '+6 dB · 370 nWb/m',
    coercivityOe: 320,
    retentivityG: 1500,
    oxideThicknessUm: 12.7,
    published3PctThdDb: 12.3,
    // Calibrated with odd-dominant AC-biased curve so A827 / 15 ips / Bias Normal reaches
    // 3% THD at ~+9.7 dB over 0 VU (consistent with +12.3 dB ref @ 185 nWb/m shifted to 250 nWb/m = 0 VU;
    // exact nWb/m -> NOMINAL_0VU_INTERNAL mapping remains APPROXIMATION / PENDING).
    refSaturationScale: 3.85,
    lfFluxWeight: 1.34,
    hfSatCeilingMult: 0.94,
    hfThicknessFactor: 1.18,
    jaPinning: 0.42,
    jaReversibility: 0.36,
    jaAlpha: 0.16,
    // Physical AC-biased tape is strongly odd-symmetric (H3 dominates MOL).
    // Small residual asymmetry represents slight bias/domain imbalance separate from electronics.
    asymRemanence: 0.014,
    kneeHardness: 0.90,
    nativeHissOffsetDb: 0.0,
    modNoiseDepth: 0.00055,
    biasHfSlopeDb: 1.45,
  },
  {
    index: 1,
    id: 'FG9',
    name: 'FG9 (ref. Quantegy GP9)',
    operatingClass: '+9 dB · 520 nWb/m',
    coercivityOe: 370,
    retentivityG: 1600,
    oxideThicknessUm: 17.7,
    published3PctThdDb: 17.5,
    // Higher coercivity & high-density 17.7 µm coat -> ~+5.2 dB 3% THD differential over FG456
    refSaturationScale: 8.54,
    lfFluxWeight: 1.16, // Thicker coat holds stronger sub-low linearity without muddy overhang
    hfSatCeilingMult: 1.24,
    hfThicknessFactor: 0.96, // High-energy particle formulation preserves short-wavelength MOL
    jaPinning: 0.49, // 370/320 Oe coercivity ratio reflected in pinning threshold
    jaReversibility: 0.31,
    jaAlpha: 0.19,
    asymRemanence: 0.007,
    kneeHardness: 1.10,
    nativeHissOffsetDb: -1.7,
    modNoiseDepth: 0.00034,
    biasHfSlopeDb: 1.0,
  },
];

export interface ReelTapeMachinesParams {
  machine: number; // 0 = A827 (2" 16-tr), 1 = A80 RC (1/2" 2-tr)
  tapeType: number; // 0 = FG456, 1 = FG9
  speed: number; // 0 = 15 ips, 1 = 30 ips
  bias: number; // 0 = LOW, 1 = NORMAL, 2 = HIGH
  inputGainDb: number; // -24..+24 dB
  outputGainDb: number; // -24..+24 dB
  ioLink: number; // 0 | 1 (UI / group inverse staging metadata; safe in DSP)
  calibrationDb: number; // -24..-12 dB (default -18)
  calibrationType: number; // 0 = NAB (15 ips) / AES (30 ips), 1 = CCIR-IEC1 (15 ips) / AES (30 ips)
  bassAlignmentDb: number; // -6..+6 dB
  wowFlutterPct: number; // 0..100 %
  noiseReductionDb: number; // -80..0 dB (default -24)
  hissAutomute: number; // 0 | 1
  vuBallistics: number; // 0 = FAST, 1 = MID, 2 = SLOW
  groupId: number; // 0 = Independent, 1..8 = VTM Group
  mix: number; // 0..1
}

export const DEFAULT_REEL_TAPE_PARAMS: Readonly<ReelTapeMachinesParams> = {
  machine: 0,
  tapeType: 0,
  speed: 0,
  bias: 1,
  inputGainDb: 0,
  outputGainDb: 0,
  ioLink: 0,
  calibrationDb: -18,
  calibrationType: 0,
  bassAlignmentDb: 0,
  wowFlutterPct: 25,
  noiseReductionDb: -24,
  hissAutomute: 0,
  vuBallistics: 1,
  groupId: 0,
  mix: 1,
};

// 4x linear-phase FIR oversampling cascade (exact 25 + 8 = 33 base-sample latency)
export const REEL_TAPE_OS_LATENCY_SAMPLES = 33;

const WOW_DELAY_RING_SIZE = 1024;
const WOW_DELAY_RING_MASK = WOW_DELAY_RING_SIZE - 1;
const DRY_ALIGN_RING_SIZE = 1024;
const DRY_ALIGN_RING_MASK = DRY_ALIGN_RING_SIZE - 1;

let globalReelTapeInstanceSeq = 1;

/**
 * Zero-allocation Transposed Direct Form II biquad using Vicanek's closed-form
 * matched analog-magnitude discretization (for 2nd-order lowpass filters).
 * Eliminates bilinear Nyquist cramping across 44.1 / 48 / 96 kHz without extra oversampling CPU.
 */
export class MatchedLowpass2Pole {
  private readonly sampleRate: number;
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;

  constructor(sampleRate: number) {
    this.sampleRate = Math.max(8000, sampleRate);
  }

  public reset(): void {
    this.z1 = 0;
    this.z2 = 0;
  }

  public setLowpass(freqHz: number, q: number): void {
    const fc = Math.max(20, freqHz);
    const safeQ = Math.max(0.25, Math.min(8, q));
    const fn = this.sampleRate * 0.5;
    // Cap impulse-invariant pole angle gently below Nyquist so super-Nyquist cutoffs
    // (e.g. 26–44 kHz at 44.1/48 kHz) preserve smooth monotonic magnitude with zero midband bow.
    const fcPole = Math.min(fc, this.sampleRate * 0.44);
    const w0 = (2 * Math.PI * fcPole) / this.sampleRate;

    const sigma = w0 / (2 * safeQ);
    let a1: number;
    const a2 = Math.exp(-2 * sigma);
    if (safeQ >= 0.5) {
      const wd = w0 * Math.sqrt(Math.max(0, 1 - 1 / (4 * safeQ * safeQ)));
      a1 = -2 * Math.exp(-sigma) * Math.cos(wd);
    } else {
      const wd = w0 * Math.sqrt(Math.max(0, 1 / (4 * safeQ * safeQ) - 1));
      a1 = -2 * Math.exp(-sigma) * Math.cosh(wd);
    }

    const A0 = (1 + a1 + a2) * (1 + a1 + a2);
    const A1 = (1 - a1 + a2) * (1 - a1 + a2);
    const A2 = -4 * a2;

    const analogM2 = (f: number) => {
      const u = f / fc;
      const d1 = 1 - u * u;
      return 1 / (d1 * d1 + (u / safeQ) * (u / safeQ));
    };

    const B0 = A0; // Exact 0 dB at DC
    const B1 = A1 * analogM2(fn); // Exact analog magnitude at Nyquist (no artificial zero!)

    // Fit interior point strictly below Nyquist so passband matches the true analog prototype
    const fMatch = Math.min(this.sampleRate * 0.33, Math.max(60, fc * 0.72));
    const wm = (2 * Math.PI * fMatch) / this.sampleRate;
    const sinHalf = Math.sin(0.5 * wm);
    const cosHalf = Math.cos(0.5 * wm);
    const phi0 = cosHalf * cosHalf;
    const phi1 = sinHalf * sinHalf;
    const phi2 = 4 * phi0 * phi1;

    const m2M = analogM2(fMatch);
    const Am = A0 * phi0 + A1 * phi1 + A2 * phi2;

    const r0 = Math.sqrt(Math.max(0, B0));
    const r1 = Math.sqrt(Math.max(0, B1));
    const s = 0.5 * (r0 + r1);

    let B2 = phi2 > 1e-12 ? (Am * m2M - B0 * phi0 - B1 * phi1) / phi2 : 0;
    if (B2 < -s * s) B2 = -s * s;
    if (B2 > s * s) B2 = s * s;

    const disc = Math.sqrt(Math.max(0, s * s + B2));
    const b0 = 0.5 * (s + disc);
    const b2 = 0.5 * (s - disc);
    const b1 = 0.5 * (r0 - r1);

    this.b0 = b0;
    this.b1 = b1;
    this.b2 = b2;
    this.a1 = a1;
    this.a2 = a2;
  }

  public processSample(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  public getMagnitudeDbAt(freqHz: number): number {
    const w = (2 * Math.PI * freqHz) / this.sampleRate;
    const cw1 = Math.cos(w);
    const sw1 = Math.sin(w);
    const cw2 = Math.cos(2 * w);
    const sw2 = Math.sin(2 * w);
    const nr = this.b0 + this.b1 * cw1 + this.b2 * cw2;
    const ni = -(this.b1 * sw1 + this.b2 * sw2);
    const dr = 1 + this.a1 * cw1 + this.a2 * cw2;
    const di = -(this.a1 * sw1 + this.a2 * sw2);
    const num = nr * nr + ni * ni;
    const den = Math.max(1e-24, dr * dr + di * di);
    return 10 * Math.log10(Math.max(1e-24, num / den));
  }
}

/**
 * Exact zero-allocation 1st-order analog RC shelf filter using matched-Z / high-frequency
 * bilinear normalization (cramping-free magnitude across 44.1 / 48 / 96 kHz).
 * Transfer shape: H(s) = G_norm * (1 + s / (2π fZero)) / (1 + s / (2π fPole))
 */
export class MatchedShelf1Pole {
  private readonly sampleRate: number;
  private b0 = 1;
  private b1 = 0;
  private a1 = 0;
  private z1 = 0;

  constructor(sampleRate: number) {
    this.sampleRate = Math.max(8000, sampleRate);
  }

  public reset(): void {
    this.z1 = 0;
  }

  public setZeroPole(fZeroHz: number, fPoleHz: number, normFreqHz = 1000): void {
    const fz = Math.max(1, fZeroHz);
    const fp = Math.max(1, fPoleHz);
    if (Math.abs(fz - fp) < 1e-6) {
      this.b0 = 1;
      this.b1 = 0;
      this.a1 = 0;
      return;
    }

    // Exact matched-pole decay; match analog ratio at both DC, Nyquist, and normFreqHz
    const a1 = -Math.exp((-2 * Math.PI * fp) / this.sampleRate);
    const A0 = (1 + a1) * (1 + a1);
    const A1 = (1 - a1) * (1 - a1);

    const fn = this.sampleRate * 0.5;
    const analogRatioSq = (f: number) => {
      const r1 = f / fz;
      const r2 = f / fp;
      return (1 + r1 * r1) / (1 + r2 * r2);
    };
    const normSq = 1 / analogRatioSq(normFreqHz);

    const m2Dc = normSq * analogRatioSq(0);
    const m2Nyq = normSq * analogRatioSq(fn);
    const r0 = Math.sqrt(A0 * m2Dc);
    const r1 = Math.sqrt(A1 * m2Nyq);

    // Preserve minimum-phase sign (b0 >= |b1|)
    this.b0 = 0.5 * (r0 + r1);
    this.b1 = 0.5 * (r0 - r1);
    this.a1 = a1;

    // Fine-trim exact 0 dB gain at normFreqHz (typically < 0.05 dB correction)
    const w = (2 * Math.PI * normFreqHz) / this.sampleRate;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const nr = this.b0 + this.b1 * cw;
    const ni = -this.b1 * sw;
    const dr = 1 + this.a1 * cw;
    const di = -this.a1 * sw;
    const curMag = Math.sqrt((nr * nr + ni * ni) / Math.max(1e-24, dr * dr + di * di));
    if (curMag > 1e-12) {
      const inv = 1 / curMag;
      this.b0 *= inv;
      this.b1 *= inv;
    }
  }

  public setIdentity(): void {
    this.b0 = 1;
    this.b1 = 0;
    this.a1 = 0;
  }

  /**
   * Configures this filter as the exact algebraic inverse of another minimum-phase 1-pole shelf.
   * Guarantees Rec * Repro === 1.000000 (0.000 dB error) from DC to Nyquist at every sample rate.
   */
  public setInverseOf(other: MatchedShelf1Pole): void {
    const invB0 = 1.0 / Math.max(1e-12, other.b0);
    this.b0 = invB0;
    this.b1 = other.a1 * invB0;
    this.a1 = other.b1 * invB0;
  }

  public processSample(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y;
    return y;
  }

  public getMagnitudeDbAt(freqHz: number): number {
    const w = (2 * Math.PI * freqHz) / this.sampleRate;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const nr = this.b0 + this.b1 * cw;
    const ni = -this.b1 * sw;
    const dr = 1 + this.a1 * cw;
    const di = -this.a1 * sw;
    return 10 * Math.log10(Math.max(1e-24, (nr * nr + ni * ni) / Math.max(1e-24, dr * dr + di * di)));
  }
}

/**
 * Dedicated audio-transformer physical stage (strictly SEPARATE from tape saturation).
 * Models:
 *  1. LF core coupling HPF
 *  2. Faraday-law LF magnetic flux integration (dΦ/dt = V => LF saturates iron more than HF)
 *  3. Smooth odd-dominant iron core saturation with tiny residual asymmetry (separate from tape!)
 *  4. Subtle iron warmth low shelf
 *  5. Matched cramping-free 2-pole winding LPF (44.1 / 48 / 96 kHz invariant)
 */
export class ReelTapeTransformerStage {
  private readonly couplingHpf: BiquadFilter;
  private readonly warmthShelf: BiquadFilter;
  private readonly windingLpf: MatchedLowpass2Pole;

  private active = false;
  private fluxAlpha = 0.01;
  private fluxState = 0;
  private invSatRef = 1;
  private satRef = 1;
  private hfSatBlend = 0.16;
  private evenAsym = 0;
  private tanhEvenAsym = 0;
  private invSech2Asym = 1;

  constructor(sampleRate: number) {
    this.couplingHpf = new BiquadFilter(sampleRate);
    this.warmthShelf = new BiquadFilter(sampleRate);
    this.windingLpf = new MatchedLowpass2Pole(sampleRate);
  }

  public configure(spec: TransformerStageSpec | null, sampleRate: number, immediate = false): void {
    if (!spec) {
      this.active = false;
      this.fluxState = 0;
      return;
    }
    this.active = true;
    const nyquistSafe = sampleRate * 0.45;
    this.couplingHpf.setParameters('highpass', Math.min(nyquistSafe, spec.couplingHpfHz), 0.707, 0, immediate);
    this.warmthShelf.setParameters('lowshelf', Math.min(nyquistSafe, spec.warmthShelfHz), 0.707, spec.warmthDb, immediate);
    this.windingLpf.setLowpass(spec.windingLpfHz, spec.windingQ);

    this.fluxAlpha = 1.0 - Math.exp((-2 * Math.PI * spec.fluxCornerHz) / Math.max(8000, sampleRate));
    this.satRef = NOMINAL_0VU_INTERNAL * spec.satDriveScale;
    this.invSatRef = 1.0 / this.satRef;
    this.hfSatBlend = spec.hfSatBlend;
    this.evenAsym = spec.evenAsym;
    this.tanhEvenAsym = Math.tanh(spec.evenAsym);
    const sech2 = 1.0 - this.tanhEvenAsym * this.tanhEvenAsym;
    this.invSech2Asym = 1.0 / Math.max(0.25, sech2);
  }

  public reset(): void {
    this.couplingHpf.resetState();
    this.warmthShelf.resetState();
    this.windingLpf.reset();
    this.fluxState = 0;
  }

  public isActive(): boolean {
    return this.active;
  }

  public processSample(x: number): number {
    if (!this.active) return x;
    let y = this.couplingHpf.processSample(x);
    y = this.warmthShelf.processSample(y);

    // Faraday-law LF core flux accumulator: LF excursions drive core saturation stronger than HF
    this.fluxState += this.fluxAlpha * (y - this.fluxState);
    const coreExc = this.fluxState * (1.0 - this.hfSatBlend) + y * this.hfSatBlend;
    const u = coreExc * this.invSatRef;
    const satDelta = ((fastTanh(u + this.evenAsym) - this.tanhEvenAsym) * this.invSech2Asym - u) * this.satRef;

    // Add nonlinear iron-core compression delta (unit derivative in small signal!)
    y = y + satDelta;
    y = this.windingLpf.processSample(y);
    return y;
  }
}

class ReelTapeChannelState {
  // Dedicated input / output transformers (null when machine stage is transformerless!)
  public readonly inputXfmr: ReelTapeTransformerStage;
  public readonly outputXfmr: ReelTapeTransformerStage;

  // Record / Repro electronics & calibration EQ filters
  public readonly recElecHpf: BiquadFilter;
  public readonly recElecWarm: BiquadFilter;
  public readonly recEqLow: MatchedShelf1Pole;
  public readonly recEqHigh: MatchedShelf1Pole;
  public readonly preBiasHf: BiquadFilter;
  // Record HF alignment trimmer (compensates physical gap/spacing loss for aligned ±2 dB spec)
  public readonly recAlignHf: MatchedLowpass2Pole;
  public readonly recAlignZero: MatchedShelf1Pole;

  public readonly headBumpFilter: BiquadFilter;
  public readonly headSubDipFilter: BiquadFilter;
  public readonly bassAlignmentFilter: BiquadFilter;
  public readonly gapSpacingLpf: MatchedLowpass2Pole;
  public readonly biasEraseShelf: BiquadFilter;
  public readonly reproEqLow: MatchedShelf1Pole;
  public readonly reproEqHigh: MatchedShelf1Pole;
  public readonly reproElecLpf: MatchedLowpass2Pole;

  // Static electronics 1/f pink noise state (independent PRNG stream)
  public pinkB0 = 0;
  public pinkB1 = 0;
  public pinkB2 = 0;
  public elecPrngState: number;
  public elecSeedInit: number;

  // Static oxide tape hiss state (independent PRNG stream)
  public hissLpState = 0;
  public hissPrngState: number;
  public hissSeedInit: number;

  // Signal-dependent modulation (asperity) noise state (STRICTLY DECOUPLED PRNG & filter!)
  public modNoiseLpState = 0;
  public modPrngState: number;
  public modSeedInit: number;

  // 4x polyphase oversampling around magnetic core
  public readonly osStage1: HalfBand2xStage;
  public readonly osStage2: HalfBand2xStage;

  // Core 4x hysteresis / flux pre-emphasis / HF slew limiting state
  public fluxPreX1 = 0;
  public fluxPreY1 = 0;
  public fluxPostX1 = 0;
  public fluxPostY1 = 0;
  public prevH = 0;
  public magIrr = 0;
  public magTotal = 0;
  public eddyState = 0;
  public slewState = 0;
  public modFluxEnv = 0;

  // Base-rate DC blocker
  public dcPrevIn = 0;
  public dcPrevOut = 0;

  // Transport Wow & Flutter fractional delay line
  public readonly wowBuf = new Float64Array(WOW_DELAY_RING_SIZE);
  public wowWriteIdx = 0;

  // Dry path alignment delay line
  public readonly dryDelayBuf = new Float64Array(DRY_ALIGN_RING_SIZE);
  public dryDelayIdx = 0;

  constructor(sampleRate: number, noiseSeed: number) {
    this.inputXfmr = new ReelTapeTransformerStage(sampleRate);
    this.outputXfmr = new ReelTapeTransformerStage(sampleRate);

    this.recElecHpf = new BiquadFilter(sampleRate);
    this.recElecWarm = new BiquadFilter(sampleRate);
    this.recEqLow = new MatchedShelf1Pole(sampleRate);
    this.recEqHigh = new MatchedShelf1Pole(sampleRate);
    this.preBiasHf = new BiquadFilter(sampleRate);
    this.recAlignHf = new MatchedLowpass2Pole(sampleRate);
    this.recAlignZero = new MatchedShelf1Pole(sampleRate);

    this.headBumpFilter = new BiquadFilter(sampleRate);
    this.headSubDipFilter = new BiquadFilter(sampleRate);
    this.bassAlignmentFilter = new BiquadFilter(sampleRate);
    this.gapSpacingLpf = new MatchedLowpass2Pole(sampleRate);
    this.biasEraseShelf = new BiquadFilter(sampleRate);
    this.reproEqLow = new MatchedShelf1Pole(sampleRate);
    this.reproEqHigh = new MatchedShelf1Pole(sampleRate);
    this.reproElecLpf = new MatchedLowpass2Pole(sampleRate);

    this.osStage1 = new HalfBand2xStage(HB_COEFFS_S1_K12, 0, false);
    this.osStage2 = new HalfBand2xStage(HB_COEFFS_S2_K6, 3, false);

    const base = (noiseSeed >>> 0) || 0x9e3779b9;
    this.hissSeedInit = base;
    this.elecSeedInit = (Math.imul(base ^ 0x85ebca6b, 0xc2b2ae35) >>> 0) || 0x243f6a88;
    this.modSeedInit = (Math.imul(base ^ 0x27d4eb2f, 0x165667b1) >>> 0) || 0x6a09e667;
    this.hissPrngState = this.hissSeedInit;
    this.elecPrngState = this.elecSeedInit;
    this.modPrngState = this.modSeedInit;
  }

  public setNoiseSeed(seed: number): void {
    const base = (seed >>> 0) || 0x9e3779b9;
    this.hissSeedInit = base;
    this.elecSeedInit = (Math.imul(base ^ 0x85ebca6b, 0xc2b2ae35) >>> 0) || 0x243f6a88;
    this.modSeedInit = (Math.imul(base ^ 0x27d4eb2f, 0x165667b1) >>> 0) || 0x6a09e667;
    this.hissPrngState = this.hissSeedInit;
    this.elecPrngState = this.elecSeedInit;
    this.modPrngState = this.modSeedInit;
  }

  public reset(): void {
    this.inputXfmr.reset();
    this.outputXfmr.reset();

    this.recElecHpf.resetState();
    this.recElecWarm.resetState();
    this.recEqLow.reset();
    this.recEqHigh.reset();
    this.preBiasHf.resetState();
    this.recAlignHf.reset();
    this.recAlignZero.reset();

    this.headBumpFilter.resetState();
    this.headSubDipFilter.resetState();
    this.bassAlignmentFilter.resetState();
    this.gapSpacingLpf.reset();
    this.biasEraseShelf.resetState();
    this.reproEqLow.reset();
    this.reproEqHigh.reset();
    this.reproElecLpf.reset();

    this.osStage1.reset();
    this.osStage2.reset();

    this.pinkB0 = 0;
    this.pinkB1 = 0;
    this.pinkB2 = 0;
    this.hissLpState = 0;
    this.modNoiseLpState = 0;
    this.hissPrngState = this.hissSeedInit;
    this.elecPrngState = this.elecSeedInit;
    this.modPrngState = this.modSeedInit;

    this.fluxPreX1 = 0;
    this.fluxPreY1 = 0;
    this.fluxPostX1 = 0;
    this.fluxPostY1 = 0;
    this.prevH = 0;
    this.magIrr = 0;
    this.magTotal = 0;
    this.eddyState = 0;
    this.slewState = 0;
    this.modFluxEnv = 0;

    this.dcPrevIn = 0;
    this.dcPrevOut = 0;

    this.wowBuf.fill(0);
    this.wowWriteIdx = 0;
    this.dryDelayBuf.fill(0);
    this.dryDelayIdx = 0;
  }

  private stepXorshift(state: number): number {
    let x = state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x === 0 ? 0x6d2b79f5 : x;
  }

  public nextHissUniform(): number {
    const x = this.stepXorshift(this.hissPrngState);
    this.hissPrngState = x;
    return (x / 2147483648.0) - 1.0;
  }

  public nextElecUniform(): number {
    const x = this.stepXorshift(this.elecPrngState);
    this.elecPrngState = x;
    return (x / 2147483648.0) - 1.0;
  }

  public nextModUniform(): number {
    const x = this.stepXorshift(this.modPrngState);
    this.modPrngState = x;
    return (x / 2147483648.0) - 1.0;
  }
}

export interface ReelTapeNoiseMask {
  tapeHiss: boolean;
  electronics: boolean;
  modulation: boolean;
}

/**
 * Pure TypeScript, zero-allocation electroacoustic DSP engine for CASE REEL TAPE MACHINES.
 * Shared identically by AudioWorklet, ScriptProcessorNode fallback, OfflineRenderer, and Vitest.
 */
export class ReelTapeMachinesDsp {
  public readonly sampleRate: number;
  private readonly chL: ReelTapeChannelState;
  private readonly chR: ReelTapeChannelState;
  private readonly centerWowDelaySamples: number;
  private totalLatencySamples: number;
  private maxOversamplingFactor = 32;
  private activeOsFactor: 2 | 4 = 4;
  private lastParamsRaw: Partial<ReelTapeMachinesParams> = { ...DEFAULT_REEL_TAPE_PARAMS };

  // Optional diagnostic isolation masks (default: all active)
  private noiseMask: ReelTapeNoiseMask = { tapeHiss: true, electronics: true, modulation: true };
  private magneticCoreBypassed = false;

  // Scratch oversampling arrays (zero heap allocations in processStereo)
  private readonly osScratch1 = new Float64Array(2);
  private readonly osScratch2 = new Float64Array(4);

  // Cached parameters & coefficients
  private machineIdx: 0 | 1 = 0;
  private tapeIdx: 0 | 1 = 0;
  private speedIdx: 0 | 1 = 0;
  private biasIdx: 0 | 1 | 2 = 1;
  private calTypeIdx: 0 | 1 = 0;
  private activeEqStandard: ReelTapeEqStandardId = 'NAB';
  private vuBallisticsIdx: 0 | 1 | 2 = 1;

  private inputGain = 1.0;
  private outputTrimGain = 1.0;
  private calDriveGain = 1.0;
  private calInvGain = 1.0;
  private hissAutomuteEnabled = false;

  // Core physics scalars
  private coreInvRef = 1.0 / (NOMINAL_0VU_INTERNAL * 3.85);
  private coreScaleBack = NOMINAL_0VU_INTERNAL * 3.85;
  private jaPinning = 0.42;
  private jaReversibility = 0.36;
  private jaAlpha = 0.16;
  private kneeHardness = 0.90;
  private coreAsymBias = 0.014;
  private tanhCoreAsymBias = 0;
  private invSech2CoreBias = 1;
  private hystMix = 0.13;
  private alphaEddy = 0.6;
  private alphaSlew = 0.5;
  private slewClampThresh = 1.0;
  private modFluxAlpha = 0.01;
  private modNoiseGain = 0;

  // Reciprocal Faraday flux pre/post shelf at 4x core rate
  private preB0 = 1;
  private preB1 = 0;
  private preA1 = 0;
  private postB0 = 1;
  private postB1 = 0;
  private postA1 = 0;

  private readonly dcCoeff: number;

  // Noise & Automute state
  private nrLinearScale = 0.0630957; // -24 dB default
  private hissFloorAmp = 0;
  private electronicsNoiseAmp = 0;
  private hissLpAlpha = 0.5;
  private modNoiseLpAlpha = 0.5;
  private automuteEnv = 0;
  private automuteGate = 1.0;
  private automuteHoldSamples = 0;
  private readonly automuteHoldLimit: number;
  private readonly automuteEnvAttack: number;
  private readonly automuteEnvRelease: number;
  private readonly automuteGateOpenCoeff: number;
  private readonly automuteGateCloseCoeff: number;

  // Transport Wow / Flutter / Scrape / Contact AM state
  private wowFlutterNorm = 0.25;
  private wowDelayDepthSamples = 0;
  private flutterDelayDepthSamples = 0;
  private scrapeDelayDepthSamples = 0;
  private amDepth = 0;
  private wowPhase = 0;
  private wowDriftPhase = 0;
  private flutterPhase = 0;
  private scrapePhase = 0;
  private wowPhaseInc = 0;
  private wowDriftPhaseInc = 0;
  private flutterPhaseInc = 0;
  private scrapePhaseInc = 0;

  // Purely visual VU Meter state (never affects audio path)
  private vuLevel = 0;
  private vuInstant = 0;
  private vuPeak = 0;
  private vuClip = false;
  private vuPeakHoldSamples = 0;
  private vuClipHoldSamples = 0;
  private vuRiseCoeff = 0.001;
  private vuFallCoeff = 0.001;
  private readonly vuPeakDropPerSample: number;
  private readonly vuPeakHoldLimit: number;
  private readonly vuClipHoldLimit: number;

  private hasCachedConfig = false;
  private lastCfgOsFactor = -1;
  private lastCfgMachineIdx = -1;
  private lastCfgTapeIdx = -1;
  private lastCfgSpeedIdx = -1;
  private lastCfgBiasIdx = -1;
  private lastCfgCalTypeIdx = -1;
  private lastCfgVuBallisticsIdx = -1;
  private lastCfgInputGainDb = NaN;
  private lastCfgOutputGainDb = NaN;
  private lastCfgCalibrationDb = NaN;
  private lastCfgBassAlignmentDb = NaN;
  private lastCfgWowFlutterPct = NaN;
  private lastCfgNoiseReductionDb = NaN;
  private lastCfgHissAutomute = false;

  constructor(sampleRate: number, initialParams?: Partial<ReelTapeMachinesParams>) {
    this.sampleRate = Math.max(8000, sampleRate);
    const seq = globalReelTapeInstanceSeq++;
    const seedL = Math.imul(seq * 2 + 1, 0x9e3779b1) >>> 0;
    const seedR = Math.imul(seq * 2 + 2, 0x85ebca6b) >>> 0;

    this.chL = new ReelTapeChannelState(this.sampleRate, seedL);
    this.chR = new ReelTapeChannelState(this.sampleRate, seedR);

    this.centerWowDelaySamples = Math.round(0.003 * this.sampleRate); // 3.0 ms center -> 144 @ 48 kHz
    this.totalLatencySamples = REEL_TAPE_OS_LATENCY_SAMPLES + this.centerWowDelaySamples;

    this.dcCoeff = Math.exp((-2 * Math.PI * 4.0) / this.sampleRate);

    this.automuteHoldLimit = Math.round(0.10 * this.sampleRate);
    this.automuteEnvAttack = 1 - Math.exp(-1 / (0.002 * this.sampleRate));
    this.automuteEnvRelease = 1 - Math.exp(-1 / (0.035 * this.sampleRate));
    this.automuteGateOpenCoeff = 1 - Math.exp(-1 / (0.004 * this.sampleRate));
    this.automuteGateCloseCoeff = 1 - Math.exp(-1 / (0.065 * this.sampleRate));

    this.vuPeakHoldLimit = Math.round(0.45 * this.sampleRate);
    this.vuClipHoldLimit = Math.round(0.6 * this.sampleRate);
    this.vuPeakDropPerSample = 1.6 / this.sampleRate;

    this.configure({ ...DEFAULT_REEL_TAPE_PARAMS, ...initialParams }, true);
  }

  public setDeterministicSeed(slotHash: number): void {
    const h = (slotHash >>> 0) || 0x243f6a88;
    const seedL = Math.imul(h ^ 0x9e3779b1, 0x85ebca6b) >>> 0;
    const seedR = Math.imul(h ^ 0xc2b2ae35, 0x27d4eb2f) >>> 0;
    this.chL.setNoiseSeed(seedL);
    this.chR.setNoiseSeed(seedR);
  }

  public getActiveEqStandard(): ReelTapeEqStandardId {
    return this.activeEqStandard;
  }

  public setNoiseIsolationMask(mask: Partial<ReelTapeNoiseMask>): void {
    this.noiseMask = {
      tapeHiss: mask.tapeHiss ?? true,
      electronics: mask.electronics ?? true,
      modulation: mask.modulation ?? true,
    };
  }

  public setMagneticCoreBypassed(bypassed: boolean): void {
    this.magneticCoreBypassed = bypassed;
  }

  public getLatencySamples(): number {
    return this.totalLatencySamples;
  }

  public getActiveOversamplingFactor(): 2 | 4 {
    return this.activeOsFactor;
  }

  public setMaxOversamplingFactor(maxFactor: number): void {
    const nextMax = maxFactor <= 2 ? 2 : 32;
    if (nextMax === this.maxOversamplingFactor) return;
    this.maxOversamplingFactor = nextMax;
    this.activeOsFactor = nextMax <= 2 ? 2 : 4;
    this.totalLatencySamples =
      (this.activeOsFactor === 2 ? 25 : REEL_TAPE_OS_LATENCY_SAMPLES) + this.centerWowDelaySamples;
    this.chL.osStage1.reset();
    this.chL.osStage2.reset();
    this.chR.osStage1.reset();
    this.chR.osStage2.reset();
    this.chL.dryDelayBuf.fill(0);
    this.chR.dryDelayBuf.fill(0);
    this.hasCachedConfig = false;
    this.configure(this.lastParamsRaw, false);
  }

  public isNoiseFloorSilent(): boolean {
    return this.nrLinearScale <= 0;
  }

  public reset(): void {
    this.chL.reset();
    this.chR.reset();
    this.automuteEnv = 0;
    this.automuteGate = this.hissAutomuteEnabled ? 0 : 1;
    this.automuteHoldSamples = 0;
    this.wowPhase = 0;
    this.wowDriftPhase = 0;
    this.flutterPhase = 0;
    this.scrapePhase = 0;
    this.vuLevel = 0;
    this.vuInstant = 0;
    this.vuPeak = 0;
    this.vuClip = false;
    this.vuPeakHoldSamples = 0;
    this.vuClipHoldSamples = 0;
  }

  public fillVuTelemetry(target: StageMeterTelemetry): void {
    target.vu = this.vuLevel;
    target.instant = this.vuInstant;
    target.peak = this.vuPeak;
    target.clip = this.vuClip;
  }

  public getVuTelemetry(): StageMeterTelemetry {
    return {
      vu: this.vuLevel,
      instant: this.vuInstant,
      peak: this.vuPeak,
      clip: this.vuClip,
    };
  }

  public configure(raw: Partial<ReelTapeMachinesParams>, immediate = false): void {
    const machineIdx = (Math.round(raw.machine ?? DEFAULT_REEL_TAPE_PARAMS.machine) >= 1 ? 1 : 0) as 0 | 1;
    const tapeIdx = (Math.round(raw.tapeType ?? DEFAULT_REEL_TAPE_PARAMS.tapeType) >= 1 ? 1 : 0) as 0 | 1;
    const speedIdx = (Math.round(raw.speed ?? DEFAULT_REEL_TAPE_PARAMS.speed) >= 1 ? 1 : 0) as 0 | 1;
    const rawBias = Math.round(raw.bias ?? DEFAULT_REEL_TAPE_PARAMS.bias);
    const biasIdx = (rawBias <= 0 ? 0 : rawBias >= 2 ? 2 : 1) as 0 | 1 | 2;
    const calTypeIdx = (Math.round(raw.calibrationType ?? DEFAULT_REEL_TAPE_PARAMS.calibrationType) >= 1 ? 1 : 0) as 0 | 1;
    const rawVuB = Math.round(raw.vuBallistics ?? DEFAULT_REEL_TAPE_PARAMS.vuBallistics);
    const vuBallisticsIdx = (rawVuB <= 0 ? 0 : rawVuB >= 2 ? 2 : 1) as 0 | 1 | 2;

    const inputGainDb = Math.max(-24, Math.min(24, raw.inputGainDb ?? DEFAULT_REEL_TAPE_PARAMS.inputGainDb));
    const outputGainDb = Math.max(-24, Math.min(24, raw.outputGainDb ?? DEFAULT_REEL_TAPE_PARAMS.outputGainDb));
    const calibrationDb = Math.max(-24, Math.min(-12, raw.calibrationDb ?? DEFAULT_REEL_TAPE_PARAMS.calibrationDb));
    const bassAlignmentDb = Math.max(-6, Math.min(6, raw.bassAlignmentDb ?? DEFAULT_REEL_TAPE_PARAMS.bassAlignmentDb));
    const wowFlutterPct = Math.max(0, Math.min(100, raw.wowFlutterPct ?? DEFAULT_REEL_TAPE_PARAMS.wowFlutterPct));
    const noiseReductionDb = Math.max(-80, Math.min(0, raw.noiseReductionDb ?? DEFAULT_REEL_TAPE_PARAMS.noiseReductionDb));
    const hissAutomuteEnabled = (raw.hissAutomute ?? DEFAULT_REEL_TAPE_PARAMS.hissAutomute) >= 0.5;

    this.lastParamsRaw.machine = machineIdx;
    this.lastParamsRaw.tapeType = tapeIdx;
    this.lastParamsRaw.speed = speedIdx;
    this.lastParamsRaw.bias = biasIdx;
    this.lastParamsRaw.calibrationType = calTypeIdx;
    this.lastParamsRaw.vuBallistics = vuBallisticsIdx;
    this.lastParamsRaw.inputGainDb = inputGainDb;
    this.lastParamsRaw.outputGainDb = outputGainDb;
    this.lastParamsRaw.calibrationDb = calibrationDb;
    this.lastParamsRaw.bassAlignmentDb = bassAlignmentDb;
    this.lastParamsRaw.wowFlutterPct = wowFlutterPct;
    this.lastParamsRaw.noiseReductionDb = noiseReductionDb;
    this.lastParamsRaw.hissAutomute = hissAutomuteEnabled ? 1 : 0;

    if (
      !immediate &&
      this.hasCachedConfig &&
      this.activeOsFactor === this.lastCfgOsFactor &&
      machineIdx === this.lastCfgMachineIdx &&
      tapeIdx === this.lastCfgTapeIdx &&
      speedIdx === this.lastCfgSpeedIdx &&
      biasIdx === this.lastCfgBiasIdx &&
      calTypeIdx === this.lastCfgCalTypeIdx &&
      vuBallisticsIdx === this.lastCfgVuBallisticsIdx &&
      hissAutomuteEnabled === this.lastCfgHissAutomute &&
      Math.abs(inputGainDb - this.lastCfgInputGainDb) < 1e-4 &&
      Math.abs(outputGainDb - this.lastCfgOutputGainDb) < 1e-4 &&
      Math.abs(calibrationDb - this.lastCfgCalibrationDb) < 1e-4 &&
      Math.abs(bassAlignmentDb - this.lastCfgBassAlignmentDb) < 1e-4 &&
      Math.abs(wowFlutterPct - this.lastCfgWowFlutterPct) < 1e-4 &&
      Math.abs(noiseReductionDb - this.lastCfgNoiseReductionDb) < 1e-4
    ) {
      return;
    }

    const topologyChanged =
      immediate ||
      machineIdx !== this.machineIdx ||
      tapeIdx !== this.tapeIdx ||
      speedIdx !== this.speedIdx ||
      calTypeIdx !== this.calTypeIdx;

    this.hasCachedConfig = true;
    this.lastCfgOsFactor = this.activeOsFactor;
    this.lastCfgMachineIdx = machineIdx;
    this.lastCfgTapeIdx = tapeIdx;
    this.lastCfgSpeedIdx = speedIdx;
    this.lastCfgBiasIdx = biasIdx;
    this.lastCfgCalTypeIdx = calTypeIdx;
    this.lastCfgVuBallisticsIdx = vuBallisticsIdx;
    this.lastCfgInputGainDb = inputGainDb;
    this.lastCfgOutputGainDb = outputGainDb;
    this.lastCfgCalibrationDb = calibrationDb;
    this.lastCfgBassAlignmentDb = bassAlignmentDb;
    this.lastCfgWowFlutterPct = wowFlutterPct;
    this.lastCfgNoiseReductionDb = noiseReductionDb;
    this.lastCfgHissAutomute = hissAutomuteEnabled;
    this.machineIdx = machineIdx;
    this.tapeIdx = tapeIdx;
    this.speedIdx = speedIdx;
    this.biasIdx = biasIdx;
    this.calTypeIdx = calTypeIdx;
    this.vuBallisticsIdx = vuBallisticsIdx;
    this.hissAutomuteEnabled = hissAutomuteEnabled;
    if (!hissAutomuteEnabled) {
      this.automuteGate = 1.0;
    } else if (immediate) {
      this.automuteGate = 0.0;
    }

    const mach = REEL_TAPE_MACHINES[machineIdx];
    const tape = REEL_TAPE_FORMULATIONS[tapeIdx];
    const is30Ips = speedIdx === 1;
    const speedIps: ReelTapeSpeedIps = is30Ips ? 30 : 15;
    const calTypeName: ReelTapeCalibrationType = calTypeIdx === 0 ? 'NAB' : 'CCIR';
    const eqStdId = resolveReelTapeEqStandard(speedIps, calTypeName);
    this.activeEqStandard = eqStdId;
    const eqSpec = REEL_TAPE_EQ_STANDARDS[eqStdId];
    const tapeVelocityMps = is30Ips ? 0.762 : 0.381; // Verified 30 ips vs 15 ips

    // ─── Gains & Calibration ────────────────────────────────────────────────
    this.inputGain = Math.pow(10, inputGainDb / 20);
    this.outputTrimGain = Math.pow(10, outputGainDb / 20);
    // Lower calibration dBFS (-24 vs -18) puts 0 VU ref lower -> +6 dB hotter tape flux & +6 VU
    this.calDriveGain = Math.pow(10, (-18 - calibrationDb) / 20);
    this.calInvGain = 1.0 / this.calDriveGain;

    // ─── Bias Coupling (NO ultrasonic carrier) ──────────────────────────────
    const biasDriveSensitivity = biasIdx === 0 ? 1.14 : biasIdx === 2 ? 0.94 : 1.0;
    const biasHeadroomMult = biasIdx === 0 ? 0.85 : biasIdx === 2 ? 1.11 : 1.0;
    const speedHeadroomMult = is30Ips ? (tapeIdx === 1 ? 1.06 : 1.07) : 1.0;
    const speedHfBoostMult = is30Ips ? 1.32 : 1.0;

    // ─── Core Magnetic Hysteresis & Transfer Parameters ──────────────────────
    // STRICTLY SEPARATE from input/output transformer distortion!
    const effRefPeak =
      NOMINAL_0VU_INTERNAL *
      tape.refSaturationScale *
      biasHeadroomMult *
      speedHeadroomMult /
      biasDriveSensitivity;

    this.coreInvRef = 1.0 / effRefPeak;
    this.coreScaleBack = effRefPeak;
    this.jaPinning = tape.jaPinning * (biasIdx === 0 ? 0.86 : biasIdx === 2 ? 1.12 : 1.0);
    this.jaReversibility = tape.jaReversibility;
    this.jaAlpha = tape.jaAlpha;
    this.kneeHardness = tape.kneeHardness;

    // Residual AC-bias magnetic asymmetry ONLY (no electronicsEvenBias mixed in!)
    const biasAsymScale = biasIdx === 0 ? 1.24 : biasIdx === 2 ? 0.86 : 1.0;
    this.coreAsymBias = tape.asymRemanence * biasAsymScale;
    this.tanhCoreAsymBias = Math.tanh(this.coreAsymBias);
    const sech2B = 1.0 - this.tanhCoreAsymBias * this.tanhCoreAsymBias;
    this.invSech2CoreBias = 1.0 / Math.max(0.25, sech2B);
    this.hystMix = tapeIdx === 0 ? 0.135 : 0.105;

    const coreRate = this.sampleRate * this.activeOsFactor;
    // Reciprocal Faraday / LF flux weighting shelf inside oversampled tape core
    const fluxK = tape.lfFluxWeight * (is30Ips ? 0.88 : 1.0);
    const fFlux = is30Ips ? 72 : 52;
    const gPre = Math.tan((Math.PI * Math.min(coreRate * 0.25, fFlux)) / coreRate);
    const denomPre = 1.0 + gPre;
    const denomPost = 1.0 + fluxK * gPre;
    this.preB0 = (1.0 + fluxK * gPre) / denomPre;
    this.preB1 = (fluxK * gPre - 1.0) / denomPre;
    this.preA1 = (gPre - 1.0) / denomPre;
    this.postB0 = denomPre / denomPost;
    this.postB1 = (gPre - 1.0) / denomPost;
    this.postA1 = (fluxK * gPre - 1.0) / denomPost;

    const eddyCornerHz = (is30Ips ? 18500 : 12800) * tape.hfSatCeilingMult * (biasIdx === 2 ? 0.82 : biasIdx === 0 ? 1.14 : 1.0);
    this.alphaEddy = Math.exp((-2 * Math.PI * Math.min(coreRate * 0.44, eddyCornerHz)) / coreRate);

    // HF Slew / Self-demagnetization dynamic compression corner at 4x core rate
    const slewHz = (is30Ips ? 19500 : 11200) * speedHfBoostMult * (tapeIdx === 1 ? 1.18 : 1.0);
    this.alphaSlew = 1.0 - Math.exp((-2 * Math.PI * Math.min(coreRate * 0.42, slewHz)) / coreRate);
    this.slewClampThresh = 0.72 * tape.hfSatCeilingMult * (is30Ips ? 1.38 : 1.0) * (biasIdx === 2 ? 0.82 : biasIdx === 0 ? 1.1 : 1.0);

    // ─── Decoupled Multi-Component Analog Noise Floor ────────────────────────
    this.nrLinearScale = noiseReductionDb <= -79.5 ? 0 : Math.pow(10, noiseReductionDb / 20);
    // Repro-referenced speed offset accounts for wider HF passband at 30 ips so 30 ips
    // measures genuinely quieter (~1.2–1.6 dB lower unweighted RMS) than 15 ips at output.
    const baseTapeNoiseDb = -55.0 + mach.noiseFloorOffsetDb + tape.nativeHissOffsetDb + (is30Ips ? -3.4 : 0.0);
    const baseTapeNoiseAmp = NOMINAL_0VU_INTERNAL * Math.pow(10, baseTapeNoiseDb / 20);

    const hissCornerHz = is30Ips ? 11500 : 8800;
    this.hissLpAlpha = 1.0 - Math.exp((-2 * Math.PI * Math.min(this.sampleRate * 0.42, hissCornerHz)) / this.sampleRate);
    // Normalize 1-pole LP output RMS variance so widening hissCornerHz at 30 ips doesn't artificially raise RMS noise!
    const hissVarNorm = Math.sqrt(Math.max(1e-6, (2.0 - this.hissLpAlpha) / this.hissLpAlpha));
    const refHissAlpha = 1.0 - Math.exp((-2 * Math.PI * Math.min(this.sampleRate * 0.42, 8800)) / this.sampleRate);
    const refVarNorm = Math.sqrt(Math.max(1e-6, (2.0 - refHissAlpha) / refHissAlpha));
    const bwRmsComp = hissVarNorm / refVarNorm;

    this.hissFloorAmp = baseTapeNoiseAmp * bwRmsComp * this.nrLinearScale;
    this.electronicsNoiseAmp = baseTapeNoiseAmp * 0.42 * this.nrLinearScale * (machineIdx === 1 ? 0.78 : 1.0);

    const modNoiseCornerHz = is30Ips ? 9600 : 7200;
    this.modNoiseLpAlpha = 1.0 - Math.exp((-2 * Math.PI * Math.min(this.sampleRate * 0.42, modNoiseCornerHz)) / this.sampleRate);
    this.modFluxAlpha = 1.0 - Math.exp(-1.0 / (0.008 * this.sampleRate));
    this.modNoiseGain =
      tape.modNoiseDepth *
      (machineIdx === 1 ? 0.72 : 1.0) *
      (is30Ips ? 0.82 : 1.0) *
      this.nrLinearScale;

    // ─── Transport Wow, Flutter, Scrape & AM (0..100%) ──────────────────────
    this.wowFlutterNorm = wowFlutterPct / 100.0;
    if (this.wowFlutterNorm <= 1e-6) {
      this.wowDelayDepthSamples = 0;
      this.flutterDelayDepthSamples = 0;
      this.scrapeDelayDepthSamples = 0;
      this.amDepth = 0;
    } else {
      const wfCurve = Math.pow(this.wowFlutterNorm, 1.35) * mach.flutterScale;
      const speedWowScale = is30Ips ? 0.72 : 1.0;

      const wowPeakSpeedRatio = 0.0038 * wfCurve * speedWowScale;
      const flutterPeakSpeedRatio = 0.0020 * wfCurve * (is30Ips ? 0.85 : 1.0);
      const scrapePeakSpeedRatio = 0.00075 * wfCurve * (is30Ips ? 0.88 : 1.0);

      const wowHz = mach.wowFreqHz * (is30Ips ? 1.15 : 1.0);
      const flutterHz = mach.flutterFreq15Hz * (is30Ips ? 1.24 : 1.0);
      const scrapeHz = mach.scrapeFreq15Hz * (is30Ips ? 1.28 : 1.0);

      this.wowPhaseInc = (2 * Math.PI * wowHz) / this.sampleRate;
      this.wowDriftPhaseInc = (2 * Math.PI * wowHz * 0.53) / this.sampleRate;
      this.flutterPhaseInc = (2 * Math.PI * flutterHz) / this.sampleRate;
      this.scrapePhaseInc = (2 * Math.PI * scrapeHz) / this.sampleRate;

      const maxExcursion = Math.max(8, this.centerWowDelaySamples - 6);
      const rawWowSamples = (wowPeakSpeedRatio / (2 * Math.PI * wowHz)) * this.sampleRate;
      const rawFlutterSamples = (flutterPeakSpeedRatio / (2 * Math.PI * flutterHz)) * this.sampleRate;
      const rawScrapeSamples = (scrapePeakSpeedRatio / (2 * Math.PI * scrapeHz)) * this.sampleRate;

      this.wowDelayDepthSamples = Math.min(maxExcursion * 0.78, rawWowSamples);
      this.flutterDelayDepthSamples = Math.min(maxExcursion * 0.16, rawFlutterSamples);
      this.scrapeDelayDepthSamples = Math.min(maxExcursion * 0.04, rawScrapeSamples);
      this.amDepth = Math.min(0.032, 0.026 * wfCurve);
    }

    // ─── VU Meter Ballistics (visual-only) ──────────────────────────────────
    const vuRiseSec = vuBallisticsIdx === 0 ? 0.025 : vuBallisticsIdx === 1 ? 0.095 : 0.165;
    const vuFallSec = vuBallisticsIdx === 0 ? 0.045 : vuBallisticsIdx === 1 ? 0.145 : 0.260;
    this.vuRiseCoeff = 1.0 - Math.exp(-1.0 / (vuRiseSec * this.sampleRate));
    this.vuFallCoeff = 1.0 - Math.exp(-1.0 / (vuFallSec * this.sampleRate));

    // ─── Electroacoustic Filter Stages (Matched, Cramping-Free) ──────────────
    const nyquistSafe = this.sampleRate * 0.45;

    // 1. Bias HF interaction (LOW boosts top air slightly; HIGH introduces genuine bias self-erasure)
    const preBiasHfDb = biasIdx === 0 ? 1.15 : biasIdx === 2 ? -0.45 : 0.0;
    const reproBiasEraseDb =
      biasIdx === 2
        ? -tape.biasHfSlopeDb * (is30Ips ? 0.74 : 1.0)
        : biasIdx === 0
        ? 0.45
        : 0.0;

    // 2. Repro Head Geometry (Head Bump + Gap/Thickness Loss + Bass Alignment)
    const bumpHz = Math.min(nyquistSafe, mach.headBumpFreq15Hz * (is30Ips ? 2.0 : 1.0));
    const bumpGainDb = is30Ips ? mach.headBumpGain30Db : mach.headBumpGain15Db;
    const subDipHz = Math.min(nyquistSafe, mach.subDipFreq15Hz * (is30Ips ? 2.0 : 1.0));
    const subDipGainDb = mach.subDipGain15Db * (is30Ips ? 0.6 : 1.0);
    const bassAlignFreqHz = Math.min(nyquistSafe, bumpHz * 1.15);

    // Physical gap + oxide thickness/spacing HF cutoff derived from λ = v / f
    const effSpacing = mach.baseSpacingMeters * tape.hfThicknessFactor;
    const gapCutoffHz = (0.443 * tapeVelocityMps) / mach.reproGapMeters;
    const spacingCutoffHz = (0.11 * tapeVelocityMps) / effSpacing;
    const combinedHeadCutoffHz =
      1.0 / Math.sqrt(1.0 / (gapCutoffHz * gapCutoffHz) + 1.0 / (spacingCutoffHz * spacingCutoffHz));
    const reproHeadLpfHz = Math.max(8500, combinedHeadCutoffHz);

    // Calibrated record HF alignment zero (models Studer REC HF alignment trimmer for reference tape).
    // Brings aligned A827 @ 15 ips into ~±2 dB @ 16 kHz / ~-2.5..-3.5 dB @ 20 kHz while preserving
    // authentic physical differences: 30 ips > 15 ips, A80 RC > A827, FG9 > FG456, Bias LOW > NRM > HIGH!
    const refAlignZeroHz =
      (machineIdx === 0 ? 15000 : 21000) * (is30Ips ? 1.85 : 1.0);
    const refAlignPoleHz = is30Ips ? 52000 : 38000;

    // Transformers (independent of tape core!)
    this.chL.inputXfmr.configure(mach.inputTransformer, this.sampleRate, topologyChanged);
    this.chR.inputXfmr.configure(mach.inputTransformer, this.sampleRate, topologyChanged);
    this.chL.outputXfmr.configure(mach.outputTransformer, this.sampleRate, topologyChanged);
    this.chR.outputXfmr.configure(mach.outputTransformer, this.sampleRate, topologyChanged);

    this.configureChannelFilters(
      this.chL,
      nyquistSafe,
      mach.electronicsWarmthDb,
      machineIdx === 1 ? 75 : 115,
      eqSpec,
      preBiasHfDb,
      refAlignZeroHz,
      refAlignPoleHz,
      bumpHz,
      mach.headBumpQ,
      bumpGainDb,
      subDipHz,
      subDipGainDb,
      bassAlignFreqHz,
      bassAlignmentDb,
      reproHeadLpfHz,
      reproBiasEraseDb,
      mach.electronicsTransformerLPFHz,
      topologyChanged
    );
    this.configureChannelFilters(
      this.chR,
      nyquistSafe,
      mach.electronicsWarmthDb,
      machineIdx === 1 ? 75 : 115,
      eqSpec,
      preBiasHfDb,
      refAlignZeroHz,
      refAlignPoleHz,
      bumpHz,
      mach.headBumpQ,
      bumpGainDb,
      subDipHz,
      subDipGainDb,
      bassAlignFreqHz,
      bassAlignmentDb,
      reproHeadLpfHz,
      reproBiasEraseDb,
      mach.electronicsTransformerLPFHz,
      topologyChanged
    );
  }

  private configureChannelFilters(
    ch: ReelTapeChannelState,
    nyquistSafe: number,
    warmthDb: number,
    warmthHz: number,
    eqSpec: ReelTapeEqStandardSpec,
    preBiasHfDb: number,
    alignZeroHz: number,
    alignPoleHz: number,
    bumpHz: number,
    bumpQ: number,
    bumpGainDb: number,
    subDipHz: number,
    subDipGainDb: number,
    bassAlignHz: number,
    bassAlignmentDb: number,
    headLpfHz: number,
    reproBiasEraseDb: number,
    reproElecLpfHz: number,
    immediate: boolean
  ): void {
    const recHpfHz = this.machineIdx === 1 ? 10.5 : 13.0;
    ch.recElecHpf.setParameters('highpass', Math.min(nyquistSafe, recHpfHz), 0.707, 0, immediate);
    ch.recElecWarm.setParameters('lowshelf', Math.min(nyquistSafe, warmthHz), 0.707, warmthDb, immediate);

    // Exact matched 1-pole RC time-constant EQ standards with exact algebraic inverse on playback:
    // - NAB 15 ips: 3180 µs LF + 50 µs HF
    // - CCIR-IEC1 15 ips: flat LF + 35 µs HF
    // - AES-IEC2 30 ips: flat LF + 17.5 µs HF
    if (eqSpec.lfCornerHz !== null && eqSpec.lfCapHz !== null) {
      ch.recEqLow.setZeroPole(eqSpec.lfCornerHz, eqSpec.lfCapHz, 1000);
      ch.reproEqLow.setInverseOf(ch.recEqLow);
    } else {
      ch.recEqLow.setIdentity();
      ch.reproEqLow.setIdentity();
    }
    ch.recEqHigh.setZeroPole(eqSpec.hfCornerHz, eqSpec.hfCapHz, 1000);
    ch.reproEqHigh.setInverseOf(ch.recEqHigh);

    ch.preBiasHf.setParameters('highshelf', Math.min(nyquistSafe, 7500), 0.65, preBiasHfDb, immediate);
    ch.recAlignZero.setZeroPole(alignZeroHz, alignPoleHz, 1000);
    ch.recAlignHf.setLowpass(Math.max(48000, alignPoleHz * 1.4), 0.707);

    ch.headBumpFilter.setParameters('peaking', bumpHz, bumpQ, bumpGainDb, immediate);
    ch.headSubDipFilter.setParameters('peaking', subDipHz, 1.35, subDipGainDb, immediate);
    ch.bassAlignmentFilter.setParameters('lowshelf', bassAlignHz, 0.72, bassAlignmentDb, immediate);
    // Cramping-free matched 2-pole analog magnitude filters!
    ch.gapSpacingLpf.setLowpass(headLpfHz, 0.68);
    ch.biasEraseShelf.setParameters('highshelf', Math.min(nyquistSafe, 8200), 0.62, reproBiasEraseDb, immediate);
    ch.reproElecLpf.setLowpass(reproElecLpfHz, 0.707);
  }

  /**
   * 4x Oversampled Magnetic Tape Core (Flux pre-emphasis -> HF slew self-compression ->
   * Reduced Jiles-Atherton hysteresis -> Odd-dominant AC-biased saturation -> Flux de-emphasis).
   * Strictly bounded, monotonically responsive, zero foldback aliasing, zero NaN/Inf.
   */
  private evalCoreSample(ch: ReelTapeChannelState, xRec: number): number {
    if (this.magneticCoreBypassed) return xRec;

    // 1. Frequency-dependent magnetic flux excursion (Faraday pre-emphasis)
    const xFlux =
      this.preB0 * xRec + this.preB1 * ch.fluxPreX1 - this.preA1 * ch.fluxPreY1;
    ch.fluxPreX1 = xRec;
    ch.fluxPreY1 = xFlux;

    // 2. Smooth high-frequency magnetic self-demagnetization / slew compression
    const prevSlew = ch.slewState;
    const dx = xFlux - prevSlew;
    const normDx = dx * this.coreInvRef;
    const slewScale = this.slewClampThresh;
    const compressedNormDx = slewScale * fastTanh(normDx / slewScale);
    const nextSlew = prevSlew + this.alphaSlew * (compressedNormDx * this.coreScaleBack);
    ch.slewState = nextSlew;

    const xEffective = xFlux * 0.62 + nextSlew * 0.38;
    const hInst = xEffective * this.coreInvRef;

    // Track instantaneous magnetization envelope for decoupled modulation noise (asperity)
    const absH = hInst >= 0 ? hInst : -hInst;
    ch.modFluxEnv += this.modFluxAlpha * (absH - ch.modFluxEnv);

    // 3. Reduced Jiles-Atherton hysteresis minor-loop memory
    const c = this.jaReversibility;
    const kPin = this.jaPinning;
    const alpha = this.jaAlpha;
    const asym = this.coreAsymBias;
    const tanhAsym = this.tanhCoreAsymBias;

    const dH = hInst - ch.prevH;
    const hEff = hInst + alpha * ch.magTotal;
    const mAn = fastTanh(hEff + asym) - tanhAsym;
    const absDH = dH >= 0 ? dH : -dH;
    const dMAn = mAn - ch.magIrr;
    if (dH * dMAn > 0 && absDH > 1e-12) {
      const wIrr = absDH / (kPin + absDH);
      ch.magIrr += dMAn * (wIrr * 1.1 < 1.0 ? wIrr * 1.1 : 1.0);
      if (ch.magIrr > 1.25) ch.magIrr = 1.25;
      else if (ch.magIrr < -1.25) ch.magIrr = -1.25;
    }
    ch.magTotal = (1 - c) * ch.magIrr + c * mAn;
    ch.prevH = hInst;

    // 4. Eddy damping
    const eddy = this.alphaEddy * ch.eddyState + (1 - this.alphaEddy) * ch.magTotal;
    ch.eddyState = eddy;

    // 5. Monotonic unit-slope AC-biased magnetic saturation transfer curve (odd-dominant H3 > H2)
    const kh = this.kneeHardness;
    const hScaled = hInst * kh;
    const shaped = ((fastTanh(hScaled + asym) - tanhAsym) * this.invSech2CoreBias) / kh;
    const hystDelta = (ch.magTotal - eddy) * this.hystMix;
    const hSmoothWeight = Math.sqrt(hInst * hInst + 1e-6);
    const satFlux = (shaped + hystDelta * (hSmoothWeight / (1 + hSmoothWeight))) * this.coreScaleBack;

    // 6. Exact reciprocal flux differentiation shelf (linear gain === 1.000)
    const coreOut =
      this.postB0 * satFlux + this.postB1 * ch.fluxPostX1 - this.postA1 * ch.fluxPostY1;
    ch.fluxPostX1 = satFlux;
    ch.fluxPostY1 = coreOut;
    return coreOut;
  }

  /**
   * Generates three STRICTLY DECOUPLED noise components (independent PRNG streams & filters):
   *  1. Static tape oxide hiss
   *  2. Static electronics 1/f pink noise
   *  3. Signal-dependent magnetic asperity / modulation noise
   */
  private generateChannelAnalogNoise(ch: ReelTapeChannelState): number {
    if (this.nrLinearScale <= 0) return 0;

    let total = 0;

    if (this.noiseMask.electronics) {
      const wElec = ch.nextElecUniform();
      ch.pinkB0 = 0.99765 * ch.pinkB0 + wElec * 0.099046;
      ch.pinkB1 = 0.96300 * ch.pinkB1 + wElec * 0.2965164;
      ch.pinkB2 = 0.57000 * ch.pinkB2 + wElec * 1.0526913;
      const pink = (ch.pinkB0 + ch.pinkB1 + ch.pinkB2 + wElec * 0.1848) * 0.11;
      total += pink * this.electronicsNoiseAmp;
    }

    if (this.noiseMask.tapeHiss) {
      const wHiss = ch.nextHissUniform();
      ch.hissLpState += this.hissLpAlpha * (wHiss - ch.hissLpState);
      total += ch.hissLpState * this.hissFloorAmp;
    }

    if (this.noiseMask.modulation) {
      const wMod = ch.nextModUniform();
      ch.modNoiseLpState += this.modNoiseLpAlpha * (wMod - ch.modNoiseLpState);
      total += ch.modNoiseLpState * (ch.modFluxEnv * this.modNoiseGain);
    }

    return total * this.automuteGate;
  }

  private processTransportModulation(
    ch: ReelTapeChannelState,
    sampleIn: number,
    channelOffsetRad: number
  ): number {
    const wIdx = ch.wowWriteIdx;
    ch.wowBuf[wIdx] = sampleIn;

    let out: number;
    if (this.wowFlutterNorm <= 1e-6) {
      const rIdx = (wIdx - this.centerWowDelaySamples) & WOW_DELAY_RING_MASK;
      out = ch.wowBuf[rIdx];
    } else {
      const modWow =
        Math.sin(this.wowPhase) * 0.78 + Math.sin(this.wowDriftPhase) * 0.22;
      const modFlutter = Math.sin(this.flutterPhase + channelOffsetRad);
      const modScrape = Math.sin(this.scrapePhase + channelOffsetRad * 1.7);

      const delayDelta =
        modWow * this.wowDelayDepthSamples +
        modFlutter * this.flutterDelayDepthSamples +
        modScrape * this.scrapeDelayDepthSamples;

      const totalDelay = Math.max(
        2.0,
        Math.min(WOW_DELAY_RING_SIZE - 5.0, this.centerWowDelaySamples + delayDelta)
      );

      const intDelay = Math.floor(totalDelay);
      const frac = totalDelay - intDelay;

      const idx0 = (wIdx - intDelay + 1) & WOW_DELAY_RING_MASK;
      const idx1 = (wIdx - intDelay) & WOW_DELAY_RING_MASK;
      const idx2 = (wIdx - intDelay - 1) & WOW_DELAY_RING_MASK;
      const idx3 = (wIdx - intDelay - 2) & WOW_DELAY_RING_MASK;

      const y0 = ch.wowBuf[idx0];
      const y1 = ch.wowBuf[idx1];
      const y2 = ch.wowBuf[idx2];
      const y3 = ch.wowBuf[idx3];

      const c0 = y1;
      const c1 = 0.5 * (y2 - y0);
      const c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
      const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
      const delayedSample = ((c3 * frac + c2) * frac + c1) * frac + c0;

      // Subtle coherent tape-head contact AM
      const amGain = 1.0 + this.amDepth * (0.65 * modFlutter + 0.35 * modWow);
      out = delayedSample * amGain;
    }

    ch.wowWriteIdx = (wIdx + 1) & WOW_DELAY_RING_MASK;
    return out;
  }

  private getAlignedDry(ch: ReelTapeChannelState, dryIn: number): number {
    const buf = ch.dryDelayBuf;
    const wIdx = ch.dryDelayIdx;
    buf[wIdx] = dryIn;
    const rIdx = (wIdx - this.totalLatencySamples) & DRY_ALIGN_RING_MASK;
    const delayed = buf[rIdx];
    ch.dryDelayIdx = (wIdx + 1) & DRY_ALIGN_RING_MASK;
    return delayed;
  }

  /**
   * Conceptual REC PASS (Input -> Input Transformer -> Record Electronics -> Pre-Emphasis EQ ->
   * Record HF Alignment -> Bias Pre -> Oversampled Tape Core -> DC Blocker -> Analog Noise).
   */
  private processRecordPass(ch: ReelTapeChannelState, sampleIn: number): number {
    let rec = sampleIn * this.inputGain * this.calDriveGain;
    // Dedicated input isolation transformer (present on both A827 and A80 RC per Studer manuals)
    rec = ch.inputXfmr.processSample(rec);
    rec = ch.recElecHpf.processSample(rec);
    rec = ch.recElecWarm.processSample(rec);

    // Record EQ (matched NAB 3180/50 µs, CCIR-IEC1 ∞/35 µs, or AES-IEC2 ∞/17.5 µs) + HF Alignment + Bias Pre
    rec = ch.recEqLow.processSample(rec);
    rec = ch.recEqHigh.processSample(rec);
    rec = ch.recAlignZero.processSample(rec);
    rec = ch.recAlignHf.processSample(rec);
    rec = ch.preBiasHf.processSample(rec);

    // 2x/4x Linear-Phase Oversampled Nonlinear Magnetic Tape Core
    const s1 = this.osScratch1;
    let tapeSig: number;
    ch.osStage1.upsample(rec, s1, 0);
    if (this.activeOsFactor === 2) {
      s1[0] = this.evalCoreSample(ch, s1[0]);
      s1[1] = this.evalCoreSample(ch, s1[1]);
      tapeSig = ch.osStage1.downsample(s1[0], s1[1]);
    } else {
      const s2 = this.osScratch2;
      ch.osStage2.upsampleBlock(s1, 2, s2);
      s2[0] = this.evalCoreSample(ch, s2[0]);
      s2[1] = this.evalCoreSample(ch, s2[1]);
      s2[2] = this.evalCoreSample(ch, s2[2]);
      s2[3] = this.evalCoreSample(ch, s2[3]);
      ch.osStage2.downsampleBlock(s2, 2, s1);
      tapeSig = ch.osStage1.downsample(s1[0], s1[1]);
    }

    // Transparent DC blocker (prevents residual asymmetry DC accumulation)
    const dcOut = tapeSig - ch.dcPrevIn + this.dcCoeff * ch.dcPrevOut;
    ch.dcPrevIn = tapeSig;
    ch.dcPrevOut = dcOut;

    // Add decoupled uncorrelated tape/modulation/electronics noise (respecting Hiss Automute)
    return dcOut + this.generateChannelAnalogNoise(ch);
  }

  /**
   * Conceptual PLAY / REPRO PASS (Transport Modulation -> Head Geometry & Loss -> Bass Alignment ->
   * Bias Self-Erasure -> Inverse De-Emphasis EQ -> Repro Electronics -> Output Transformer if present).
   */
  private processReproPass(
    ch: ReelTapeChannelState,
    tapeSig: number,
    channelPhaseOffsetRad: number
  ): number {
    let repro = this.processTransportModulation(ch, tapeSig, channelPhaseOffsetRad);

    repro = ch.headSubDipFilter.processSample(repro);
    repro = ch.headBumpFilter.processSample(repro);
    repro = ch.bassAlignmentFilter.processSample(repro);
    repro = ch.gapSpacingLpf.processSample(repro);
    repro = ch.biasEraseShelf.processSample(repro);

    // Exact inverse Repro De-Emphasis EQ + Repro Electronics Bandwidth
    repro = ch.reproEqLow.processSample(repro);
    repro = ch.reproEqHigh.processSample(repro);
    repro = ch.reproElecLpf.processSample(repro);

    // Dedicated output line transformer (A80 RC ONLY; A827 is transformerless electronically balanced!)
    repro = ch.outputXfmr.processSample(repro);
    return repro * this.calInvGain * this.outputTrimGain;
  }

  private processChannelPipeline(
    ch: ReelTapeChannelState,
    sampleIn: number,
    channelPhaseOffsetRad: number
  ): number {
    const tapeSig = this.processRecordPass(ch, sampleIn);
    const repro = this.processReproPass(ch, tapeSig, channelPhaseOffsetRad);
    return Number.isFinite(repro) ? repro : sampleIn;
  }

  private updateTransportPhasesAndAutomute(inL: number, inR: number): void {
    if (this.wowFlutterNorm > 1e-6) {
      const twoPi = Math.PI * 2;
      this.wowPhase += this.wowPhaseInc;
      if (this.wowPhase >= twoPi) this.wowPhase -= twoPi;
      this.wowDriftPhase += this.wowDriftPhaseInc;
      if (this.wowDriftPhase >= twoPi) this.wowDriftPhase -= twoPi;
      this.flutterPhase += this.flutterPhaseInc;
      if (this.flutterPhase >= twoPi) this.flutterPhase -= twoPi;
      this.scrapePhase += this.scrapePhaseInc;
      if (this.scrapePhase >= twoPi) this.scrapePhase -= twoPi;
    }

    if (this.hissAutomuteEnabled) {
      const inAbs = Math.max(Math.abs(inL), Math.abs(inR)) * this.inputGain;
      const envCoeff = inAbs > this.automuteEnv ? this.automuteEnvAttack : this.automuteEnvRelease;
      this.automuteEnv += envCoeff * (inAbs - this.automuteEnv);

      const openThresh = 0.00025;
      const closeThresh = 0.0001;
      if (this.automuteEnv >= openThresh) {
        this.automuteHoldSamples = this.automuteHoldLimit;
        this.automuteGate += this.automuteGateOpenCoeff * (1.0 - this.automuteGate);
      } else if (this.automuteHoldSamples > 0) {
        this.automuteHoldSamples -= 1;
        this.automuteGate += this.automuteGateOpenCoeff * (1.0 - this.automuteGate);
      } else if (this.automuteEnv <= closeThresh) {
        this.automuteGate += this.automuteGateCloseCoeff * (0.0 - this.automuteGate);
      }
    } else {
      this.automuteGate = 1.0;
    }
  }

  private updateVuTelemetry(wetL: number, wetR: number): void {
    const calScale = this.calDriveGain / NOMINAL_0VU_INTERNAL;
    const monoFluxAbs = Math.max(Math.abs(wetL), Math.abs(wetR)) * calScale;

    this.vuInstant = monoFluxAbs;
    const coeff = monoFluxAbs > this.vuLevel ? this.vuRiseCoeff : this.vuFallCoeff;
    this.vuLevel += coeff * (monoFluxAbs - this.vuLevel);

    if (monoFluxAbs >= this.vuPeak) {
      this.vuPeak = monoFluxAbs;
      this.vuPeakHoldSamples = this.vuPeakHoldLimit;
    } else if (this.vuPeakHoldSamples > 0) {
      this.vuPeakHoldSamples -= 1;
    } else {
      this.vuPeak = Math.max(this.vuLevel, this.vuPeak - this.vuPeakDropPerSample);
    }

    if (monoFluxAbs >= 1.4125) {
      this.vuClip = true;
      this.vuClipHoldSamples = this.vuClipHoldLimit;
    } else if (this.vuClipHoldSamples > 0) {
      this.vuClipHoldSamples -= 1;
    } else {
      this.vuClip = false;
    }
  }

  public process(inL: number, inR: number, dryRef: StereoSamplePair, wetOut: StereoSamplePair): void {
    this.updateTransportModulatorsAndDry(inL, inR, dryRef);

    const outL = this.processChannelPipeline(this.chL, inL, 0);
    const outR = this.processChannelPipeline(this.chR, inR, 0.35);

    wetOut.left = outL;
    wetOut.right = outR;
    this.updateVuTelemetry(outL, outR);
  }

  private updateTransportModulatorsAndDry(inL: number, inR: number, dryRef: StereoSamplePair): void {
    this.updateTransportPhasesAndAutomute(inL, inR);
    dryRef.left = this.getAlignedDry(this.chL, inL);
    dryRef.right = this.getAlignedDry(this.chR, inR);
  }

  public processMonoBlended(sample: number, mix: number, dryMix: number): number {
    this.updateTransportPhasesAndAutomute(sample, sample);
    const alignedDry = this.getAlignedDry(this.chL, sample);
    const wet = this.processChannelPipeline(this.chL, sample, 0);
    this.updateVuTelemetry(wet, wet);
    const out = alignedDry * dryMix + wet * mix;
    return Number.isFinite(out) ? out : sample;
  }
}
