import type { ProcessorParamSpec } from '../../dsp/effects/ProcessorRegistry';
import type { LinearFaderVisualStyle } from '../controls/LinearFader';
import type { RotaryKnobVisualStyle } from '../controls/RotaryKnob';

export type FxControlKind =
  | 'knob'
  | 'fader'
  | 'fader-vertical'
  | 'toggle'
  | 'button-bank'
  | 'rotary-selector';

export type FxChassisFinish =
  | 'brushed'
  | 'crinkle'
  | 'enamel'
  | 'hammertone'
  | 'rack'
  | 'bakelite'
  | 'walnut';

export interface FxChassisTheme {
  chassisBg: string;
  headerBg: string;
  panelBg: string;
  wellBg: string;
  borderColor: string;
  borderMuted: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentInk: string;
  accent2: string;
  ledOn: string;
  ledGlow: string;
  ledOff: string;
  finish: FxChassisFinish;
  /** 'stomp' renders a metallic stomp footswitch; 'rack' renders an illuminated power switch; 'industrial' renders a heavy toggle */
  bypassStyle: 'stomp' | 'rack' | 'industrial';
  badgeText: string;
  /** Whether to show decorative chassis corner screws */
  showScrews?: boolean;
}

export interface FxKnobTheme {
  ringBg: string;
  ringBorder: string;
  capBg: string;
  capBorder: string;
  capShape: 'round' | 'fluted' | 'chickenhead' | 'skirted' | 'metal' | 'bakelite';
  pointerColor: string;
  pointerWidth?: number;
  tickColor: string;
  tickActiveColor?: string;
}

export interface FxFaderTheme {
  slotBg: string;
  slotBorder: string;
  fillColor: string;
  capBg: string;
  capBorder: string;
  lineColor: string;
  tickColor: string;
}

export interface FxVisualIdentity {
  type: string;
  familyLabel: string;
  hasRealReference: boolean;
  chassis: FxChassisTheme;
  knob: FxKnobTheme;
  fader: FxFaderTheme;
  /** Optional per-param control kind override */
  paramControls?: Record<string, FxControlKind>;
  /** Optional per-param knob cap accent override (e.g. colored center caps on classic pedals) */
  paramCapColors?: Record<string, { capBg: string; pointerColor?: string }>;
  /** UI-only display labels for discrete params lacking valueLabels in UniversalProcessorDescriptors */
  paramDisplayLabels?: Record<string, readonly string[]>;
  /** Layout hint for knobs */
  knobSize?: 'sm' | 'md';
}

const DEFAULT_LIGHT_TICK = 'rgba(244, 242, 236, 0.72)';
const DEFAULT_DARK_TICK = 'rgba(20, 20, 18, 0.75)';

function makeIdentity(
  type: string,
  familyLabel: string,
  hasRealReference: boolean,
  chassis: Partial<FxChassisTheme> & Pick<FxChassisTheme, 'chassisBg' | 'accent' | 'finish' | 'badgeText'>,
  knob: Partial<FxKnobTheme> & Pick<FxKnobTheme, 'capBg' | 'pointerColor' | 'capShape'>,
  extra?: Pick<FxVisualIdentity, 'paramControls' | 'paramCapColors' | 'paramDisplayLabels' | 'knobSize'> & {
    fader?: Partial<FxFaderTheme>;
  }
): FxVisualIdentity {
  const isLight = chassis.ink ? isLightColor(chassis.ink) === false : false;
  const ink = chassis.ink ?? (isLight ? '#181715' : '#f2efe9');
  const inkMuted = chassis.inkMuted ?? (isLight ? '#44403a' : 'rgba(242, 239, 233, 0.72)');
  const accent = chassis.accent;
  const accentInk = chassis.accentInk ?? '#141311';
  const ledOn = chassis.ledOn ?? accent;
  return {
    type,
    familyLabel,
    hasRealReference,
    chassis: {
      chassisBg: chassis.chassisBg,
      headerBg: chassis.headerBg ?? 'rgba(0, 0, 0, 0.28)',
      panelBg: chassis.panelBg ?? 'rgba(0, 0, 0, 0.18)',
      wellBg: chassis.wellBg ?? 'rgba(10, 10, 12, 0.72)',
      borderColor: chassis.borderColor ?? 'rgba(0, 0, 0, 0.65)',
      borderMuted: chassis.borderMuted ?? (isLight ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.16)'),
      ink,
      inkMuted,
      accent,
      accentInk,
      accent2: chassis.accent2 ?? accent,
      ledOn,
      ledGlow: chassis.ledGlow ?? hexToRgba(ledOn, 0.75),
      ledOff: chassis.ledOff ?? '#321818',
      finish: chassis.finish,
      bypassStyle: chassis.bypassStyle ?? (hasRealReference ? 'stomp' : 'rack'),
      badgeText: chassis.badgeText,
      showScrews: chassis.showScrews ?? true,
    },
    knob: {
      ringBg: knob.ringBg ?? (isLight ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.52)'),
      ringBorder: knob.ringBorder ?? (isLight ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.18)'),
      capBg: knob.capBg,
      capBorder: knob.capBorder ?? 'rgba(0,0,0,0.72)',
      capShape: knob.capShape,
      pointerColor: knob.pointerColor,
      pointerWidth: knob.pointerWidth ?? 2.5,
      tickColor: knob.tickColor ?? (isLight ? DEFAULT_DARK_TICK : DEFAULT_LIGHT_TICK),
      tickActiveColor: knob.tickActiveColor ?? accent,
    },
    fader: {
      slotBg: extra?.fader?.slotBg ?? '#0b0c0f',
      slotBorder: extra?.fader?.slotBorder ?? 'rgba(0,0,0,0.75)',
      fillColor: extra?.fader?.fillColor ?? accent,
      capBg: extra?.fader?.capBg ?? (isLight ? '#242321' : '#d8d5ce'),
      capBorder: extra?.fader?.capBorder ?? 'rgba(0,0,0,0.72)',
      lineColor: extra?.fader?.lineColor ?? accent,
      tickColor: extra?.fader?.tickColor ?? inkMuted,
    },
    paramControls: extra?.paramControls,
    paramCapColors: extra?.paramCapColors,
    paramDisplayLabels: extra?.paramDisplayLabels,
    knobSize: extra?.knobSize ?? 'md',
  };
}

function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 140;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255, 160, 48, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ============================================================================
// INDIVIDUAL VISUAL IDENTITIES — ONE ENTRY FOR EVERY DESCRIPTOR IN C.A.S.E.
// Completely independent from active portastudio chassis tokens (--case-accent).
// ============================================================================

const RAW_IDENTITIES: FxVisualIdentity[] = [
  // --- UTILITY ---
  makeIdentity(
    'bypass',
    'Direct Signal Path',
    false,
    {
      chassisBg: '#272a2f',
      headerBg: '#1b1d21',
      accent: '#9ca3af',
      accentInk: '#111214',
      ledOn: '#6b7280',
      ledOff: '#1f2226',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'BYPASS',
    },
    { capBg: '#374151', pointerColor: '#e5e7eb', capShape: 'round' }
  ),

  // --- STUDIO EQ (Original hardware-inspired studio rack units) ---
  makeIdentity(
    'hpf-80hz',
    'Studio Filter Module',
    false,
    {
      chassisBg: '#2f3842',
      headerBg: '#212830',
      accent: '#6bb4e8',
      accentInk: '#0e1720',
      ledOn: '#4fd1c5',
      ledOff: '#1b2b2c',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'HPF',
    },
    { capBg: '#1f252c', pointerColor: '#6bb4e8', capShape: 'metal' },
    { paramControls: { slope: 'toggle' } }
  ),
  makeIdentity(
    'warm-tilt',
    'Analog Tilt EQ',
    false,
    {
      chassisBg: '#3a332b',
      headerBg: '#28231d',
      accent: '#e0a960',
      accentInk: '#1d160e',
      ledOn: '#f5b041',
      ledOff: '#362614',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'TILT EQ',
    },
    { capBg: '#26211c', pointerColor: '#f3c782', capShape: 'skirted' }
  ),
  makeIdentity(
    'parametric-bus-eq',
    'Stereo Bus EQ',
    false,
    {
      chassisBg: '#2d3138',
      headerBg: '#1f2228',
      accent: '#7ca8c9',
      accentInk: '#111920',
      ledOn: '#70b7ff',
      ledOff: '#1c2a38',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'BUS EQ',
    },
    { capBg: '#3c434d', pointerColor: '#f4f2ec', capShape: 'skirted' },
    {
      paramCapColors: {
        lowFreqHz: { capBg: '#355c7d', pointerColor: '#ffffff' },
        lowGainDb: { capBg: '#232830', pointerColor: '#98ccf2' },
        highFreqHz: { capBg: '#6e4c36', pointerColor: '#ffffff' },
        highGainDb: { capBg: '#232830', pointerColor: '#f2c198' },
      },
    }
  ),
  makeIdentity(
    'console-3band-eq',
    'Console Channel EQ',
    false,
    {
      chassisBg: '#3c4045',
      headerBg: '#2b2e33',
      accent: '#e09a3e',
      accentInk: '#1b130a',
      ledOn: '#7dd87d',
      ledOff: '#1d2d1d',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: '3-BAND EQ',
    },
    { capBg: '#26292e', pointerColor: '#f1efe9', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramCapColors: {
        lowFreqHz: { capBg: '#2c5a43', pointerColor: '#ffffff' },
        lowGainDb: { capBg: '#2c5a43', pointerColor: '#d4f5e4' },
        midFreqHz: { capBg: '#2d4c73', pointerColor: '#ffffff' },
        midGainDb: { capBg: '#2d4c73', pointerColor: '#d2e4fa' },
        midQ: { capBg: '#3e444c', pointerColor: '#f0b865' },
        highFreqHz: { capBg: '#7a332a', pointerColor: '#ffffff' },
        highGainDb: { capBg: '#7a332a', pointerColor: '#ffd4ce' },
      },
    }
  ),

  // --- REEL TAPE / GELOSO / TRANSFORMER ---
  makeIdentity(
    'case-reel-tape',
    'Studer A827 / A80 RC Reference',
    true,
    {
      chassisBg: '#33373d',
      headerBg: '#22262b',
      panelBg: 'rgba(18, 21, 25, 0.72)',
      wellBg: '#121519',
      ink: '#eef0f2',
      inkMuted: '#aab2bd',
      accent: '#e2a84b',
      accentInk: '#1b1408',
      accent2: '#6ec492',
      ledOn: '#ef4444',
      ledGlow: 'rgba(239, 68, 68, 0.85)',
      ledOff: '#3b1919',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'REEL TAPE',
    },
    { capBg: '#1f2329', pointerColor: '#f0f2f5', capShape: 'metal' },
    {
      paramCapColors: {
        inputGainDb: { capBg: '#28313c', pointerColor: '#f2b85e' },
        outputGainDb: { capBg: '#28313c', pointerColor: '#88d4a7' },
        calibrationDb: { capBg: '#3a342a', pointerColor: '#f5d28c' },
        bassAlignmentDb: { capBg: '#2c343d', pointerColor: '#98c6f0' },
        wowFlutterPct: { capBg: '#3d2f2b', pointerColor: '#f0a692' },
        noiseReductionDb: { capBg: '#282d33', pointerColor: '#d0d7df' },
      },
    }
  ),
  makeIdentity(
    'geloso-g257-tape',
    'Geloso G-257 (1962–1964)',
    true,
    {
      chassisBg: '#bfb9a8',
      headerBg: '#6e695c',
      panelBg: 'rgba(255, 252, 244, 0.42)',
      wellBg: '#23211c',
      borderColor: '#4c473d',
      borderMuted: 'rgba(54, 49, 41, 0.28)',
      ink: '#211f1a',
      inkMuted: '#4c473c',
      accent: '#8f3028',
      accentInk: '#fff7f5',
      accent2: '#3f5a4b',
      ledOn: '#ff9f43',
      ledGlow: 'rgba(255, 159, 67, 0.85)',
      ledOff: '#4f3520',
      finish: 'bakelite',
      bypassStyle: 'industrial',
      badgeText: 'GELOSO G-257',
    },
    {
      capBg: '#3b362f',
      capBorder: '#1a1714',
      pointerColor: '#f4ecd9',
      capShape: 'bakelite',
      tickColor: '#2d2922',
    },
    {
      fader: {
        slotBg: '#1c1a16',
        fillColor: '#8f3028',
        capBg: '#e8e0cf',
        lineColor: '#8f3028',
      },
    }
  ),
  makeIdentity(
    'geloso-g257-tube-amp',
    'Geloso G-257 Tube Mod',
    true,
    {
      chassisBg: '#5c594f',
      headerBg: '#3a372f',
      panelBg: 'rgba(22, 21, 18, 0.42)',
      wellBg: '#1b1814',
      ink: '#f4eedf',
      inkMuted: '#cec6b2',
      accent: '#d98a36',
      accentInk: '#1b1106',
      ledOn: '#ffaa3b',
      ledGlow: 'rgba(255, 170, 59, 0.88)',
      ledOff: '#402c18',
      finish: 'hammertone',
      bypassStyle: 'industrial',
      badgeText: 'TUBE AMP MOD',
    },
    { capBg: '#2e211b', pointerColor: '#f6ebd0', capShape: 'chickenhead' },
    {
      paramControls: {
        circuit: 'toggle',
        outputSystem: 'button-bank',
      },
    }
  ),
  makeIdentity(
    'line-transformer',
    'True Iron Transformer',
    true,
    {
      chassisBg: '#1e2c3a',
      headerBg: '#121b24',
      panelBg: 'rgba(10, 16, 23, 0.55)',
      wellBg: '#0b1017',
      borderColor: '#090e14',
      ink: '#e7eef5',
      inkMuted: '#99b0c7',
      accent: '#e6b24c',
      accentInk: '#1a1306',
      accent2: '#6ab0e8',
      ledOn: '#e6b24c',
      ledGlow: 'rgba(230, 178, 76, 0.85)',
      ledOff: '#382c16',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'LINE TX',
    },
    { capBg: '#12161c', pointerColor: '#e6b24c', capShape: 'metal' },
    {
      knobSize: 'sm',
      paramControls: {
        voicing: 'rotary-selector',
        oversampling: 'button-bank',
        crushX2: 'toggle',
        boost: 'toggle',
        dna: 'toggle',
        dcFilter: 'toggle',
      },
      paramDisplayLabels: {
        voicing: ['108X (UTC)', '4001B', 'V178', '111C', '1166', 'O-12'],
        oversampling: ['1×', '2×', '4×', '8×', '16×', '32×'],
        crushX2: ['1×', '×2 CRUSH'],
        boost: ['UNITY', '+3 dB'],
        dna: ['STD', 'DNA HR'],
        dcFilter: ['OFF', 'ON'],
      },
    }
  ),

  // --- DIRT / OVERDRIVE / FUZZ PEDALS ---
  makeIdentity(
    'proco-rat',
    'D.I.Y. PorCo Cat (RAT)',
    true,
    {
      chassisBg: '#1c1d20',
      headerBg: '#101113',
      panelBg: 'rgba(255, 255, 255, 0.04)',
      wellBg: '#0b0c0e',
      borderColor: '#050506',
      ink: '#f5f5f2',
      inkMuted: '#c5c7cc',
      accent: '#e8e6de',
      accentInk: '#141414',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.92)',
      ledOff: '#3d1010',
      finish: 'crinkle',
      bypassStyle: 'stomp',
      badgeText: 'PORCO CAT',
    },
    { capBg: '#121316', pointerColor: '#ffffff', capShape: 'chickenhead', pointerWidth: 3 },
    {
      paramControls: {
        version: 'rotary-selector',
        capMod: 'button-bank',
        opAmp: 'button-bank',
      },
      paramCapColors: {
        dist: { capBg: '#121316', pointerColor: '#ffffff' },
        filter: { capBg: '#121316', pointerColor: '#ffe066' },
        ruetz: { capBg: '#27292e', pointerColor: '#ff7070' },
      },
    }
  ),
  makeIdentity(
    'boss-sd1',
    'BOSS SD-1 Super OverDrive',
    true,
    {
      chassisBg: '#f0b800',
      headerBg: '#c99700',
      panelBg: 'rgba(20, 16, 4, 0.14)',
      wellBg: '#181611',
      borderColor: '#7a5c00',
      borderMuted: 'rgba(40, 28, 0, 0.32)',
      ink: '#17150e',
      inkMuted: '#3b3317',
      accent: '#17150e',
      accentInk: '#f7c92e',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#4f1212',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'SD-1',
    },
    { capBg: '#18191b', pointerColor: '#f5f5f5', capShape: 'fluted', tickColor: '#1f1c10' },
    { paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'boss-ds2',
    'BOSS DS-2 Turbo Distortion',
    true,
    {
      chassisBg: '#e45c17',
      headerBg: '#b8460e',
      panelBg: 'rgba(24, 10, 4, 0.18)',
      wellBg: '#171412',
      borderColor: '#732906',
      borderMuted: 'rgba(42, 16, 4, 0.35)',
      ink: '#181310',
      inkMuted: '#3d2214',
      accent: '#181310',
      accentInk: '#ff9c66',
      ledOn: '#ff2525',
      ledGlow: 'rgba(255, 37, 37, 0.92)',
      ledOff: '#47100c',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'DS-2',
    },
    { capBg: '#18191c', pointerColor: '#ffffff', capShape: 'fluted', tickColor: '#241710' },
    {
      paramControls: { turboMode: 'toggle', levelDb: 'knob' },
      paramDisplayLabels: { turboMode: ['TURBO I', 'TURBO II'] },
    }
  ),
  makeIdentity(
    'boss-hm2',
    'BOSS HM-2 Heavy Metal',
    true,
    {
      chassisBg: '#1a1a1d',
      headerBg: '#111113',
      panelBg: 'rgba(255, 106, 0, 0.08)',
      wellBg: '#0c0c0e',
      borderColor: '#050506',
      ink: '#f6ede6',
      inkMuted: '#f09a5b',
      accent: '#ff6a00',
      accentInk: '#160b00',
      ledOn: '#ff2a2a',
      ledGlow: 'rgba(255, 42, 42, 0.92)',
      ledOff: '#3d0f0f',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'HM-2',
    },
    { capBg: '#111214', pointerColor: '#ff6a00', capShape: 'fluted' },
    { paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'ehx-russian-big-muff',
    'EHX Russian Big Muff (1990)',
    true,
    {
      chassisBg: '#465239',
      headerBg: '#2e3625',
      panelBg: 'rgba(0, 0, 0, 0.22)',
      wellBg: '#181d14',
      borderColor: '#202619',
      ink: '#e8e4c8',
      inkMuted: '#cfc89e',
      accent: '#d9c45b',
      accentInk: '#1c190a',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#3b1515',
      finish: 'hammertone',
      bypassStyle: 'stomp',
      badgeText: 'BIG MUFF',
    },
    { capBg: '#171915', pointerColor: '#e8e4c8', capShape: 'skirted' },
    { paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'ehx-lpb1',
    'EHX LPB-1 Booster',
    true,
    {
      chassisBg: '#c9ccd1',
      headerBg: '#26282b',
      panelBg: 'rgba(0, 0, 0, 0.08)',
      wellBg: '#1a1c1f',
      borderColor: '#4c5056',
      borderMuted: 'rgba(0, 0, 0, 0.22)',
      ink: '#1a1b1e',
      inkMuted: '#41454c',
      accent: '#b82520',
      accentInk: '#ffffff',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#4f1818',
      finish: 'brushed',
      bypassStyle: 'stomp',
      badgeText: 'LPB-1',
    },
    { capBg: '#18191c', pointerColor: '#f3f4f6', capShape: 'fluted', tickColor: '#1f2226' }
  ),
  makeIdentity(
    'mxr-micro-amp',
    'MXR Micro Amp (M133)',
    true,
    {
      chassisBg: '#e4dfd3',
      headerBg: '#c8c1b1',
      panelBg: 'rgba(0, 0, 0, 0.06)',
      wellBg: '#201e1a',
      borderColor: '#7a7468',
      borderMuted: 'rgba(0, 0, 0, 0.2)',
      ink: '#1d1b18',
      inkMuted: '#4c473e',
      accent: '#1d1b18',
      accentInk: '#f4efe4',
      ledOn: '#ff2e2e',
      ledGlow: 'rgba(255, 46, 46, 0.9)',
      ledOff: '#4f1818',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'MICRO AMP',
    },
    { capBg: '#151515', pointerColor: '#ffffff', capShape: 'skirted', tickColor: '#262420' }
  ),
  makeIdentity(
    'zvex-fuzz-factory',
    'Z.Vex Fuzz Factory (1995)',
    true,
    {
      chassisBg: '#2d7a78',
      headerBg: '#1c4f4e',
      panelBg: 'rgba(0, 0, 0, 0.18)',
      wellBg: '#102424',
      borderColor: '#123635',
      ink: '#f6f3e8',
      inkMuted: '#d0e8e6',
      accent: '#ffd166',
      accentInk: '#1d1706',
      ledOn: '#ff4f4f',
      ledGlow: 'rgba(255, 79, 79, 0.9)',
      ledOff: '#3b1c1c',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'FUZZ FACTORY',
    },
    { capBg: '#e6e1d4', pointerColor: '#1f2933', capShape: 'chickenhead' },
    { knobSize: 'sm', paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'marshall-shredmaster',
    'Marshall ShredMaster (1991)',
    true,
    {
      chassisBg: '#1d1b19',
      headerBg: '#12100e',
      panelBg: 'rgba(197, 159, 89, 0.08)',
      wellBg: '#0d0c0a',
      borderColor: '#695328',
      ink: '#f5ecd8',
      inkMuted: '#d4b375',
      accent: '#d4a64a',
      accentInk: '#1a1306',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.92)',
      ledOff: '#3c1010',
      finish: 'brushed',
      bypassStyle: 'stomp',
      badgeText: 'SHREDMASTER',
    },
    { capBg: '#141311', pointerColor: '#e2bb6e', capShape: 'skirted' },
    { knobSize: 'sm', paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'dod-fx69-grunge',
    'DOD FX69 Grunge (1993)',
    true,
    {
      chassisBg: '#5e235c',
      headerBg: '#3e153c',
      panelBg: 'rgba(0, 0, 0, 0.22)',
      wellBg: '#1c0b1b',
      borderColor: '#2d0e2c',
      ink: '#fdebf8',
      inkMuted: '#ebb3dc',
      accent: '#ff52b8',
      accentInk: '#210415',
      ledOn: '#ff2b78',
      ledGlow: 'rgba(255, 43, 120, 0.92)',
      ledOff: '#3b0e20',
      finish: 'crinkle',
      bypassStyle: 'stomp',
      badgeText: 'FX69 GRUNGE',
    },
    { capBg: '#1c191f', pointerColor: '#ff70c8', capShape: 'fluted' },
    { paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'zvex-woolly-mammoth',
    'Z.Vex Woolly Mammoth',
    true,
    {
      chassisBg: '#3b4a3e',
      headerBg: '#263028',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#131814',
      borderColor: '#1b221c',
      ink: '#f1eee4',
      inkMuted: '#c6d1c6',
      accent: '#d99152',
      accentInk: '#1c1106',
      ledOn: '#ff6036',
      ledGlow: 'rgba(255, 96, 54, 0.9)',
      ledOff: '#3a1d14',
      finish: 'hammertone',
      bypassStyle: 'stomp',
      badgeText: 'WOOLLY',
    },
    { capBg: '#26231f', pointerColor: '#f2c18d', capShape: 'chickenhead' },
    { paramControls: { levelDb: 'knob' } }
  ),

  // --- MODULATION ---
  makeIdentity(
    'boss-ch1',
    'BOSS CH-1 Super Chorus',
    true,
    {
      chassisBg: '#2f8ec7',
      headerBg: '#1f6b99',
      panelBg: 'rgba(8, 24, 38, 0.18)',
      wellBg: '#0d2230',
      borderColor: '#14496a',
      ink: '#f3f9fd',
      inkMuted: '#d0e9f7',
      accent: '#ffffff',
      accentInk: '#0f3650',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#3c1317',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'CH-1',
    },
    { capBg: '#191c20', pointerColor: '#ffffff', capShape: 'fluted' }
  ),
  makeIdentity(
    'ehx-small-clone',
    'EHX Small Clone (1979)',
    true,
    {
      chassisBg: '#181a1f',
      headerBg: '#101216',
      panelBg: 'rgba(130, 195, 255, 0.08)',
      wellBg: '#0c0e11',
      borderColor: '#2c3c4f',
      ink: '#eff5fc',
      inkMuted: '#a6c8eb',
      accent: '#75b8ff',
      accentInk: '#0d1b29',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#3a1414',
      finish: 'brushed',
      bypassStyle: 'stomp',
      badgeText: 'SMALL CLONE',
    },
    { capBg: '#121316', pointerColor: '#9fd0ff', capShape: 'skirted' },
    {
      paramControls: { depthSwitch: 'toggle' },
      paramDisplayLabels: { depthSwitch: ['NORMAL', 'DEEP'] },
    }
  ),
  makeIdentity(
    'boss-bf3',
    'BOSS BF-3 Flanger',
    true,
    {
      chassisBg: '#6d3085',
      headerBg: '#4c1e5e',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#1e0e26',
      borderColor: '#351242',
      ink: '#f7eefc',
      inkMuted: '#e2c5f0',
      accent: '#f0b8ff',
      accentInk: '#240b2e',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#3a111a',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'BF-3',
    },
    { capBg: '#1a171c', pointerColor: '#ffffff', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: { mode: 'button-bank' },
      paramDisplayLabels: { mode: ['STANDARD', 'ULTRA', 'GATE/PAN'] },
    }
  ),
  makeIdentity(
    'boss-ph3',
    'BOSS PH-3 Phase Shifter',
    true,
    {
      chassisBg: '#37b54a',
      headerBg: '#248233',
      panelBg: 'rgba(6, 28, 10, 0.16)',
      wellBg: '#0c2410',
      borderColor: '#175922',
      ink: '#101f13',
      inkMuted: '#1c3b22',
      accent: '#122916',
      accentInk: '#b9f5c2',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#4a1816',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'PH-3',
    },
    { capBg: '#171917', pointerColor: '#f5f5f5', capShape: 'fluted', tickColor: '#132a17' },
    {
      paramControls: { mode: 'rotary-selector' },
      paramDisplayLabels: { mode: ['4-STG', '8-STG', '10-STG', '12-STG', 'RISE', 'FALL', 'STEP'] },
    }
  ),
  makeIdentity(
    'boss-vb2',
    'BOSS VB-2 Vibrato (1982)',
    true,
    {
      chassisBg: '#4c7fb0',
      headerBg: '#355c82',
      panelBg: 'rgba(0, 0, 0, 0.18)',
      wellBg: '#13212e',
      borderColor: '#233f59',
      ink: '#f0f6fc',
      inkMuted: '#c7ddf2',
      accent: '#ffdf6b',
      accentInk: '#1c1807',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#36141a',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'VB-2',
    },
    { capBg: '#1b1d22', pointerColor: '#ffe078', capShape: 'fluted' }
  ),
  makeIdentity(
    'boss-pn2',
    'BOSS PN-2 Tremolo/Pan',
    true,
    {
      chassisBg: '#586f87',
      headerBg: '#3d4f63',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#161e26',
      borderColor: '#2a3745',
      ink: '#f2f6fa',
      inkMuted: '#c4d3e3',
      accent: '#e0e6ed',
      accentInk: '#1a2430',
      ledOn: '#ff3333',
      ledGlow: 'rgba(255, 51, 51, 0.9)',
      ledOff: '#361518',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'PN-2',
    },
    { capBg: '#181a1e', pointerColor: '#ffffff', capShape: 'fluted' },
    {
      paramControls: { mode: 'button-bank' },
      paramDisplayLabels: { mode: ['PAN △', 'PAN ⊓', 'TREM △', 'TREM ⊓'] },
    }
  ),
  makeIdentity(
    'univibe-hendrix',
    'Uni-Vibe Estilo Hendrix',
    true,
    {
      chassisBg: '#232426',
      headerBg: '#161719',
      panelBg: 'rgba(255, 255, 255, 0.05)',
      wellBg: '#101012',
      borderColor: '#0b0b0c',
      ink: '#f4efe6',
      inkMuted: '#c9c2b5',
      accent: '#c94a38',
      accentInk: '#ffffff',
      ledOn: '#ff9233',
      ledGlow: 'rgba(255, 146, 51, 0.9)',
      ledOff: '#3a2212',
      finish: 'crinkle',
      bypassStyle: 'stomp',
      badgeText: 'UNI-VIBE',
    },
    { capBg: '#171717', pointerColor: '#f4efe6', capShape: 'skirted' },
    {
      paramControls: { mode: 'toggle' },
      paramDisplayLabels: { mode: ['CHORUS', 'VIBRATO'] },
    }
  ),

  // --- TIME: DELAYS, REVERBS & RACK ---
  makeIdentity(
    'boss-dm2',
    'BOSS DM-2 Analog Delay (1981)',
    true,
    {
      chassisBg: '#a6262a',
      headerBg: '#78191c',
      panelBg: 'rgba(0, 0, 0, 0.18)',
      wellBg: '#260b0c',
      borderColor: '#520f11',
      ink: '#fff2f2',
      inkMuted: '#f0c2c3',
      accent: '#ffe3a3',
      accentInk: '#2b1808',
      ledOn: '#ff4242',
      ledGlow: 'rgba(255, 66, 66, 0.92)',
      ledOff: '#3b0e0e',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'DM-2',
    },
    { capBg: '#18181a', pointerColor: '#ffffff', capShape: 'fluted' }
  ),
  makeIdentity(
    'ibanez-ad9',
    'Ibanez AD-9 Analog Delay (1982)',
    true,
    {
      chassisBg: '#c9387a',
      headerBg: '#942458',
      panelBg: 'rgba(0, 0, 0, 0.18)',
      wellBg: '#2a0d1b',
      borderColor: '#66153b',
      ink: '#fff2f8',
      inkMuted: '#f5bdd6',
      accent: '#ffd4e7',
      accentInk: '#360a1e',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.92)',
      ledOff: '#401018',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'AD-9',
    },
    { capBg: '#1d1a1f', pointerColor: '#ffb3d4', capShape: 'skirted' }
  ),
  makeIdentity(
    'boss-dd3',
    'BOSS DD-3 Digital Delay (1986)',
    true,
    {
      chassisBg: '#d8dbe0',
      headerBg: '#b8bdc5',
      panelBg: 'rgba(0, 0, 0, 0.06)',
      wellBg: '#1d2228',
      borderColor: '#767c85',
      borderMuted: 'rgba(0, 0, 0, 0.2)',
      ink: '#17202b',
      inkMuted: '#3b4a5e',
      accent: '#1f4f8a',
      accentInk: '#f4f8fc',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#4d1b1b',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'DD-3',
    },
    { capBg: '#17191d', pointerColor: '#ffffff', capShape: 'fluted', tickColor: '#1f2933' },
    {
      paramControls: { hold: 'toggle' },
      paramDisplayLabels: { hold: ['OFF', 'HOLD'] },
    }
  ),
  makeIdentity(
    'line6-dl4',
    'Line 6 DL4 Delay Modeler (1999)',
    true,
    {
      chassisBg: '#2e6b3e',
      headerBg: '#1d4728',
      panelBg: 'rgba(0, 0, 0, 0.22)',
      wellBg: '#0e2113',
      borderColor: '#13301b',
      ink: '#eef7ef',
      inkMuted: '#b8d9be',
      accent: '#c5e86c',
      accentInk: '#172406',
      ledOn: '#ff3a2b',
      ledGlow: 'rgba(255, 58, 43, 0.9)',
      ledOff: '#2e1612',
      finish: 'hammertone',
      bypassStyle: 'stomp',
      badgeText: 'DL4',
    },
    { capBg: '#171a18', pointerColor: '#d4f08c', capShape: 'skirted' },
    {
      knobSize: 'sm',
      paramControls: { model: 'rotary-selector' },
      paramDisplayLabels: {
        model: ['TUBE ECHO', 'TAPE ECHO', 'MULTI-HD', 'SWEEP', 'ANALOG', 'LO-RES', 'DIGITAL'],
      },
    }
  ),
  makeIdentity(
    'boss-rv3',
    'BOSS RV-3 Reverb/Delay',
    true,
    {
      chassisBg: '#5e6570',
      headerBg: '#41464f',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#181b20',
      borderColor: '#2c3038',
      ink: '#f0f3f7',
      inkMuted: '#c5cdd8',
      accent: '#f0c46c',
      accentInk: '#1f1707',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#381515',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'RV-3',
    },
    { capBg: '#1b1d22', pointerColor: '#f0c46c', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: { mode: 'rotary-selector' },
      paramDisplayLabels: {
        mode: ['D+R 1', 'D+R 2', 'D+R 3', 'ROOM', 'HALL', 'PLATE'],
      },
    }
  ),
  makeIdentity(
    'ehx-holy-grail',
    'EHX Holy Grail (2002)',
    true,
    {
      chassisBg: '#c5c9cf',
      headerBg: '#2b2d30',
      panelBg: 'rgba(0, 0, 0, 0.08)',
      wellBg: '#1b1d20',
      borderColor: '#4e5259',
      borderMuted: 'rgba(0, 0, 0, 0.2)',
      ink: '#17191c',
      inkMuted: '#3e424a',
      accent: '#9c2222',
      accentInk: '#ffffff',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#4f1b1b',
      finish: 'brushed',
      bypassStyle: 'stomp',
      badgeText: 'HOLY GRAIL',
    },
    { capBg: '#1a1b1f', pointerColor: '#ffffff', capShape: 'skirted', tickColor: '#202328' },
    {
      paramControls: { mode: 'button-bank' },
      paramDisplayLabels: { mode: ['SPRING', 'HALL', 'FLERB'] },
    }
  ),
  makeIdentity(
    'yamaha-spx90',
    'Yamaha SPX90 Rack (1985)',
    true,
    {
      chassisBg: '#202327',
      headerBg: '#141619',
      panelBg: 'rgba(0, 0, 0, 0.35)',
      wellBg: '#0c1612',
      borderColor: '#090b0d',
      ink: '#e8edf2',
      inkMuted: '#99b0a4',
      accent: '#5be38c',
      accentInk: '#0a1f12',
      ledOn: '#5be38c',
      ledGlow: 'rgba(91, 227, 140, 0.85)',
      ledOff: '#183022',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'SPX90',
    },
    { capBg: '#16191d', pointerColor: '#5be38c', capShape: 'metal' },
    {
      paramControls: { program: 'button-bank' },
      paramDisplayLabels: {
        program: ['HALL 1', 'HALL 2', 'ROOM', 'PLATE', 'EARLY R', 'GATE'],
      },
    }
  ),
  makeIdentity(
    'alesis-midiverb2',
    'Alesis Midiverb II (1987)',
    true,
    {
      chassisBg: '#1b1d20',
      headerBg: '#101214',
      panelBg: 'rgba(0, 0, 0, 0.3)',
      wellBg: '#140b0b',
      borderColor: '#09090b',
      ink: '#f0ece8',
      inkMuted: '#c7b8b8',
      accent: '#e84a43',
      accentInk: '#ffffff',
      ledOn: '#ff3b30',
      ledGlow: 'rgba(255, 59, 48, 0.88)',
      ledOff: '#361414',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'MIDIVERB II',
    },
    { capBg: '#16171a', pointerColor: '#ff645c', capShape: 'round' },
    {
      paramControls: { program: 'button-bank' },
      paramDisplayLabels: {
        program: ['HALL', 'ROOM', 'PLATE', 'BLOOM', 'REVERSE'],
      },
    }
  ),

  // --- PITCH & OCTAVERS ---
  makeIdentity(
    'boss-oc2',
    'BOSS OC-2 Octave (1982)',
    true,
    {
      chassisBg: '#5e3c28',
      headerBg: '#422819',
      panelBg: 'rgba(0, 0, 0, 0.18)',
      wellBg: '#1f120b',
      borderColor: '#2e1b10',
      ink: '#f7ece4',
      inkMuted: '#dec4b1',
      accent: '#f0c08a',
      accentInk: '#261409',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#381512',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'OC-2',
    },
    { capBg: '#191716', pointerColor: '#f5cfa0', capShape: 'fluted' },
    {
      paramControls: {
        directLevel: 'knob',
        oct1Level: 'knob',
        oct2Level: 'knob',
      },
    }
  ),
  makeIdentity(
    'digitech-whammy',
    'DigiTech Whammy (1989)',
    true,
    {
      chassisBg: '#b81f24',
      headerBg: '#851317',
      panelBg: 'rgba(0, 0, 0, 0.22)',
      wellBg: '#24090a',
      borderColor: '#5c0c0f',
      ink: '#fff5f5',
      inkMuted: '#f7c5c7',
      accent: '#ffd86b',
      accentInk: '#291c05',
      ledOn: '#ff3333',
      ledGlow: 'rgba(255, 51, 51, 0.92)',
      ledOff: '#421010',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'WHAMMY',
    },
    { capBg: '#17171a', pointerColor: '#ffd86b', capShape: 'chickenhead' },
    {
      paramControls: {
        mode: 'rotary-selector',
        pedal: 'fader',
      },
      paramDisplayLabels: {
        mode: ['+1 OCT', '+2 OCT', '-1 OCT', '-2 OCT', 'DIVE', '+5TH', 'DETUNE'],
      },
    }
  ),
  makeIdentity(
    'ehx-pog',
    'EHX POG (2005)',
    true,
    {
      chassisBg: '#cfc8be',
      headerBg: '#a61c24',
      panelBg: 'rgba(0, 0, 0, 0.08)',
      wellBg: '#1e1919',
      borderColor: '#665c53',
      borderMuted: 'rgba(0, 0, 0, 0.22)',
      ink: '#1f1a18',
      inkMuted: '#4c3f3b',
      accent: '#a61c24',
      accentInk: '#ffffff',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#4a1b1b',
      finish: 'brushed',
      bypassStyle: 'stomp',
      badgeText: 'POG',
    },
    { capBg: '#1f1e1d', pointerColor: '#ffffff', capShape: 'fluted', tickColor: '#292220' },
    {
      paramControls: {
        dryLevel: 'fader-vertical',
        subOctLevel: 'fader-vertical',
        octUpLevel: 'fader-vertical',
        lpToneHz: 'knob',
      },
      fader: {
        slotBg: '#171413',
        fillColor: '#a61c24',
        capBg: '#f4f0e8',
        lineColor: '#a61c24',
      },
    }
  ),
  makeIdentity(
    'boss-ps3',
    'BOSS PS-3 Digital Pitch Shifter',
    true,
    {
      chassisBg: '#3675a6',
      headerBg: '#235175',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#0e1f2e',
      borderColor: '#163852',
      ink: '#f0f7fc',
      inkMuted: '#c2def5',
      accent: '#9ee0ff',
      accentInk: '#0a2233',
      ledOn: '#ff2b2b',
      ledGlow: 'rgba(255, 43, 43, 0.9)',
      ledOff: '#36141a',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'PS-3',
    },
    { capBg: '#171a1f', pointerColor: '#ffffff', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: {
        mode: 'rotary-selector',
        expression: 'fader',
      },
    }
  ),
  makeIdentity(
    'boss-ps5',
    'BOSS PS-5 Super Shifter',
    true,
    {
      chassisBg: '#264fa1',
      headerBg: '#193670',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#0c1830',
      borderColor: '#10244d',
      ink: '#eef4ff',
      inkMuted: '#bfd4fc',
      accent: '#ffd45e',
      accentInk: '#211804',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#381318',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'PS-5',
    },
    { capBg: '#181a20', pointerColor: '#ffd45e', capShape: 'fluted' },
    {
      paramControls: { mode: 'button-bank' },
      paramDisplayLabels: { mode: ['PITCH', 'HARM', 'DETUNE', 'T-ARM'] },
    }
  ),

  // --- FILTERS, AUTO-WAH & RING MOD ---
  makeIdentity(
    'svf-filter',
    'State-Variable Filter',
    false,
    {
      chassisBg: '#2c353d',
      headerBg: '#1d242a',
      accent: '#59d2c8',
      accentInk: '#091f1d',
      ledOn: '#59d2c8',
      ledGlow: 'rgba(89, 210, 200, 0.85)',
      ledOff: '#152e2c',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'SVF FILTER',
    },
    { capBg: '#1a2026', pointerColor: '#59d2c8', capShape: 'skirted' },
    {
      paramControls: { mode: 'button-bank', cutoffHz: 'fader' },
      paramDisplayLabels: { mode: ['LP', 'BP', 'HP'] },
    }
  ),
  makeIdentity(
    'dod-fx25',
    'DOD FX25 Envelope Filter',
    true,
    {
      chassisBg: '#2b7a4b',
      headerBg: '#1c5433',
      panelBg: 'rgba(0, 0, 0, 0.18)',
      wellBg: '#0c2416',
      borderColor: '#123b23',
      ink: '#eefcf2',
      inkMuted: '#bce6c9',
      accent: '#f7db5c',
      accentInk: '#211c05',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#381515',
      finish: 'crinkle',
      bypassStyle: 'stomp',
      badgeText: 'FX25',
    },
    { capBg: '#181a18', pointerColor: '#f7db5c', capShape: 'fluted' }
  ),
  makeIdentity(
    'boss-ft2',
    'BOSS FT-2 Dynamic Filter',
    true,
    {
      chassisBg: '#4c2c70',
      headerBg: '#341c4f',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#180d24',
      borderColor: '#251238',
      ink: '#f6effc',
      inkMuted: '#d8c2ed',
      accent: '#f0b8ff',
      accentInk: '#240b2e',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#36131c',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'FT-2',
    },
    { capBg: '#1a171e', pointerColor: '#ffffff', capShape: 'fluted' },
    {
      paramControls: { mode: 'button-bank' },
      paramDisplayLabels: { mode: ['UP', 'DOWN', 'MANUAL'] },
    }
  ),
  makeIdentity(
    'lovetone-meatball',
    'Lovetone Meatball (1995)',
    true,
    {
      chassisBg: '#d8cfb8',
      headerBg: '#4a3b52',
      panelBg: 'rgba(74, 59, 82, 0.14)',
      wellBg: '#241e26',
      borderColor: '#4d4337',
      borderMuted: 'rgba(0, 0, 0, 0.2)',
      ink: '#211c17',
      inkMuted: '#4c4237',
      accent: '#6b3e75',
      accentInk: '#ffffff',
      ledOn: '#e85d04',
      ledGlow: 'rgba(232, 93, 4, 0.9)',
      ledOff: '#4f2c16',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'MEATBALL',
    },
    { capBg: '#4a3b52', pointerColor: '#fff5e0', capShape: 'chickenhead', tickColor: '#2c251e' },
    {
      knobSize: 'sm',
      paramControls: { filterMode: 'button-bank' },
      paramDisplayLabels: { filterMode: ['LP', 'BP', 'HP'] },
    }
  ),
  makeIdentity(
    'dod-fx13-gonkulator',
    'DOD FX13 Gonkulator',
    true,
    {
      chassisBg: '#4f555c',
      headerBg: '#363b40',
      panelBg: 'rgba(242, 201, 76, 0.1)',
      wellBg: '#1a1c1f',
      borderColor: '#24272b',
      ink: '#f6f7f8',
      inkMuted: '#e6d899',
      accent: '#f2c94c',
      accentInk: '#1f1905',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#361515',
      finish: 'crinkle',
      bypassStyle: 'stomp',
      badgeText: 'FX13 GONK',
    },
    { capBg: '#18191c', pointerColor: '#f2c94c', capShape: 'fluted' }
  ),
  makeIdentity(
    'moog-mf102',
    'Moog Moogerfooger MF-102',
    true,
    {
      chassisBg: '#1b1a18',
      headerBg: '#593720',
      panelBg: 'rgba(255, 255, 255, 0.04)',
      wellBg: '#0c0b0a',
      borderColor: '#6e4526',
      ink: '#f5f2eb',
      inkMuted: '#d6c5ad',
      accent: '#f0b63a',
      accentInk: '#1a1204',
      ledOn: '#ff382e',
      ledGlow: 'rgba(255, 56, 46, 0.9)',
      ledOff: '#381512',
      finish: 'walnut',
      bypassStyle: 'stomp',
      badgeText: 'MF-102',
    },
    { capBg: '#141312', pointerColor: '#ffffff', capShape: 'skirted' },
    {
      knobSize: 'sm',
      paramControls: { rangeHi: 'toggle', lfoWaveSq: 'toggle' },
      paramDisplayLabels: { rangeHi: ['LO', 'HI'], lfoWaveSq: ['SINE', 'SQUARE'] },
    }
  ),

  // --- DYNAMICS ---
  makeIdentity(
    'simple-compressor',
    'Studio Dynamics (1-Knob)',
    false,
    {
      chassisBg: '#363b42',
      headerBg: '#25292e',
      accent: '#f0a646',
      accentInk: '#1f1305',
      ledOn: '#f0a646',
      ledOff: '#382712',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'COMP',
    },
    { capBg: '#1c1f24', pointerColor: '#f0a646', capShape: 'skirted' }
  ),
  makeIdentity(
    'studio-compressor',
    'VCA Bus Compressor',
    false,
    {
      chassisBg: '#2c3036',
      headerBg: '#1d2024',
      accent: '#75b8e8',
      accentInk: '#0e1924',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'VCA COMP',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramCapColors: {
        thresholdDb: { capBg: '#20262e', pointerColor: '#f0b254' },
        ratio: { capBg: '#2b4766', pointerColor: '#ffffff' },
        makeupDb: { capBg: '#5e2f2b', pointerColor: '#ffffff' },
      },
    }
  ),
  makeIdentity(
    'dbx-160',
    'dbx 160',
    false,
    {
      chassisBg: '#25272b',
      headerBg: '#141518',
      accent: '#e8c24a',
      accentInk: '#111317',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'dbx 160',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
    }
  ),
  makeIdentity(
    'shure-level-loc',
    'Shure Level-Loc',
    false,
    {
      chassisBg: '#4a4c45',
      headerBg: '#303229',
      accent: '#d9d4c0',
      accentInk: '#111317',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'LEVEL-LOC',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: { distance: 'button-bank', voicing: 'button-bank' },
    }
  ),
  makeIdentity(
    'valley-dynamite',
    'Valley People Dyna-mite',
    false,
    {
      chassisBg: '#22262f',
      headerBg: '#12151c',
      accent: '#e06a3a',
      accentInk: '#111317',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'DYNA-MITE',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: { mode: 'button-bank', detector: 'button-bank', source: 'button-bank' },
    }
  ),
  makeIdentity(
    'dbx-166',
    'dbx 166',
    false,
    {
      chassisBg: '#25272b',
      headerBg: '#141518',
      accent: '#7fc4e8',
      accentInk: '#111317',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'dbx 166',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: { overEasy: 'button-bank', gateRate: 'button-bank' },
    }
  ),
  makeIdentity(
    'mxr-dual-limiter',
    'MXR Dual Limiter',
    false,
    {
      chassisBg: '#1c1d1f',
      headerBg: '#0e0f10',
      accent: '#e8e4d8',
      accentInk: '#111317',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'MXR 136',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
      paramControls: { ratio: 'button-bank', link: 'button-bank' },
    }
  ),
  makeIdentity(
    'be-cle-500',
    'Broadcast Electronics CLE-500',
    false,
    {
      chassisBg: '#5a5f66',
      headerBg: '#383c42',
      accent: '#e6b04a',
      accentInk: '#111317',
      ledOn: '#5ee08a',
      ledOff: '#152e1e',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'CLE-500',
    },
    { capBg: '#1c1f24', pointerColor: '#f4f2ec', capShape: 'fluted' },
    {
      knobSize: 'sm',
    }
  ),
  makeIdentity(
    'boss-cs3',
    'BOSS CS-3 Compression Sustainer',
    true,
    {
      chassisBg: '#2f5e9e',
      headerBg: '#204270',
      panelBg: 'rgba(0, 0, 0, 0.2)',
      wellBg: '#0d1c30',
      borderColor: '#152e4f',
      ink: '#f0f5fc',
      inkMuted: '#c2d8f5',
      accent: '#ffd870',
      accentInk: '#1f1705',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#36131a',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'CS-3',
    },
    { capBg: '#17191f', pointerColor: '#ffffff', capShape: 'fluted' },
    { paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'dod-fx84-milk-box',
    'DOD FX84 Milk Box',
    true,
    {
      chassisBg: '#e8e2d5',
      headerBg: '#2b6cb0',
      panelBg: 'rgba(43, 108, 176, 0.08)',
      wellBg: '#1a232e',
      borderColor: '#697787',
      borderMuted: 'rgba(0, 0, 0, 0.2)',
      ink: '#172330',
      inkMuted: '#3b4e63',
      accent: '#2b6cb0',
      accentInk: '#ffffff',
      ledOn: '#ff3030',
      ledGlow: 'rgba(255, 48, 48, 0.9)',
      ledOff: '#4f1818',
      finish: 'enamel',
      bypassStyle: 'stomp',
      badgeText: 'MILK BOX',
    },
    { capBg: '#2b6cb0', pointerColor: '#ffffff', capShape: 'fluted', tickColor: '#1f2e40' },
    { paramControls: { levelDb: 'knob' } }
  ),
  makeIdentity(
    'opto-compressor',
    'Optical Leveling Amplifier',
    false,
    {
      chassisBg: '#8f9499',
      headerBg: '#3a3e42',
      panelBg: 'rgba(0, 0, 0, 0.1)',
      wellBg: '#1a1c1e',
      borderColor: '#3f444a',
      borderMuted: 'rgba(0, 0, 0, 0.22)',
      ink: '#181a1c',
      inkMuted: '#34383d',
      accent: '#b83c2a',
      accentInk: '#ffffff',
      ledOn: '#ff9d2e',
      ledGlow: 'rgba(255, 157, 46, 0.9)',
      ledOff: '#4a2e16',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'OPTO LA',
    },
    { capBg: '#18191b', pointerColor: '#f5f2eb', capShape: 'skirted', tickColor: '#1f2226' }
  ),
  makeIdentity(
    'soft-limiter',
    'Analog Soft Limiter',
    false,
    {
      chassisBg: '#3a3632',
      headerBg: '#262320',
      accent: '#e08e52',
      accentInk: '#1c0f06',
      ledOn: '#f59e0b',
      ledOff: '#3a2610',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'SOFT LIM',
    },
    { capBg: '#201e1c', pointerColor: '#f0b17f', capShape: 'bakelite' }
  ),
  makeIdentity(
    'brickwall-limiter',
    'Mastering Brickwall Limiter',
    false,
    {
      chassisBg: '#22262c',
      headerBg: '#15181c',
      accent: '#ff6454',
      accentInk: '#1c0806',
      ledOn: '#ff4f40',
      ledOff: '#381512',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'BRICKWALL',
    },
    { capBg: '#15171b', pointerColor: '#ff7b6e', capShape: 'metal' }
  ),
  makeIdentity(
    'noise-gate',
    'Studio Noise Gate',
    false,
    {
      chassisBg: '#293038',
      headerBg: '#1b2026',
      accent: '#6ed4a4',
      accentInk: '#0a1f15',
      ledOn: '#6ed4a4',
      ledOff: '#152e22',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'GATE',
    },
    { capBg: '#1a1f24', pointerColor: '#6ed4a4', capShape: 'round' }
  ),
  makeIdentity(
    'dynamic-expander',
    'Dynamic Expander',
    false,
    {
      chassisBg: '#2f343c',
      headerBg: '#1f2329',
      accent: '#8cb8f0',
      accentInk: '#0e1929',
      ledOn: '#8cb8f0',
      ledOff: '#182436',
      finish: 'rack',
      bypassStyle: 'rack',
      badgeText: 'EXPANDER',
    },
    { capBg: '#1b1f24', pointerColor: '#8cb8f0', capShape: 'round' }
  ),

  // --- SPATIAL ---
  makeIdentity(
    'stereo-imager',
    'M/S Stereo Imager',
    false,
    {
      chassisBg: '#23323b',
      headerBg: '#162128',
      accent: '#5cd1e6',
      accentInk: '#081d21',
      ledOn: '#5cd1e6',
      ledOff: '#122b30',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'M/S IMAGER',
    },
    { capBg: '#161f26', pointerColor: '#5cd1e6', capShape: 'metal' },
    { paramControls: { width: 'fader' } }
  ),
  makeIdentity(
    'haas-spatializer',
    'Haas Depth Spatializer',
    false,
    {
      chassisBg: '#292e3d',
      headerBg: '#1a1e29',
      accent: '#a29bf5',
      accentInk: '#121026',
      ledOn: '#a29bf5',
      ledOff: '#201d38',
      finish: 'brushed',
      bypassStyle: 'rack',
      badgeText: 'HAAS',
    },
    { capBg: '#171a24', pointerColor: '#a29bf5', capShape: 'skirted' }
  ),

  // --- LEGACY HIDDEN COMPATIBILITY DESCRIPTORS (16) ---
  makeIdentity('tape-saturator', 'Legacy Tape Saturator', false, { chassisBg: '#3b332c', accent: '#e09f5a', finish: 'brushed', bypassStyle: 'rack', badgeText: 'TAPE SAT' }, { capBg: '#24201c', pointerColor: '#e09f5a', capShape: 'bakelite' }),
  makeIdentity('tube-overdrive', 'Legacy Tube Overdrive', false, { chassisBg: '#423124', accent: '#f0a642', finish: 'hammertone', bypassStyle: 'stomp', badgeText: 'TUBE OD' }, { capBg: '#1e1915', pointerColor: '#f0a642', capShape: 'chickenhead' }),
  makeIdentity('analog-distortion', 'Legacy Analog Distortion', false, { chassisBg: '#3a2220', accent: '#e85848', finish: 'crinkle', bypassStyle: 'stomp', badgeText: 'DIST' }, { capBg: '#1a1414', pointerColor: '#ff7d6e', capShape: 'fluted' }),
  makeIdentity('vintage-fuzz', 'Legacy Vintage Fuzz', false, { chassisBg: '#423a29', accent: '#d9c06c', finish: 'hammertone', bypassStyle: 'stomp', badgeText: 'FUZZ' }, { capBg: '#1e1c16', pointerColor: '#e6d085', capShape: 'skirted' }),
  makeIdentity('mono-chorus', 'Legacy Chorus Mono', false, { chassisBg: '#244761', accent: '#6ec4f0', finish: 'enamel', bypassStyle: 'stomp', badgeText: 'CHORUS' }, { capBg: '#171d24', pointerColor: '#90d4f5', capShape: 'fluted' }),
  makeIdentity('stereo-chorus', 'Legacy Chorus Stereo', false, { chassisBg: '#1f445c', accent: '#5fd4f5', finish: 'enamel', bypassStyle: 'rack', badgeText: 'ST CHORUS' }, { capBg: '#161e26', pointerColor: '#8ae0fa', capShape: 'fluted' }),
  makeIdentity('analog-flanger', 'Legacy Analog Flanger', false, { chassisBg: '#3f2854', accent: '#c08cf0', finish: 'enamel', bypassStyle: 'stomp', badgeText: 'FLANGER' }, { capBg: '#1c1524', pointerColor: '#d9b5f7', capShape: 'fluted' }),
  makeIdentity('optical-phaser', 'Legacy Optical Phaser', false, { chassisBg: '#593622', accent: '#f59842', finish: 'enamel', bypassStyle: 'stomp', badgeText: 'PHASER' }, { capBg: '#1e1712', pointerColor: '#f5b270', capShape: 'skirted' }),
  makeIdentity('mono-tremolo', 'Legacy Tremolo Mono', false, { chassisBg: '#2a4236', accent: '#6cd99c', finish: 'hammertone', bypassStyle: 'stomp', badgeText: 'TREM' }, { capBg: '#17211c', pointerColor: '#92e6b6', capShape: 'chickenhead' }),
  makeIdentity('tremolo-vibrato', 'Legacy Tremolo/Vibrato', false, { chassisBg: '#263f38', accent: '#5fd6bc', finish: 'hammertone', bypassStyle: 'rack', badgeText: 'TREM/VIB' }, { capBg: '#16211e', pointerColor: '#8ce6d2', capShape: 'chickenhead' }),
  makeIdentity('bbd-delay', 'Legacy BBD Delay', false, { chassisBg: '#542624', accent: '#eb8378', finish: 'enamel', bypassStyle: 'stomp', badgeText: 'BBD DELAY' }, { capBg: '#1c1414', pointerColor: '#f0a69e', capShape: 'fluted' }),
  makeIdentity('digital-pingpong-delay', 'Legacy Ping-Pong Delay', false, { chassisBg: '#253142', accent: '#7ab2f5', finish: 'rack', bypassStyle: 'rack', badgeText: 'PING-PONG' }, { capBg: '#171c24', pointerColor: '#a6ccfa', capShape: 'metal' }),
  makeIdentity('reverse-delay', 'Legacy Reverse Delay', false, { chassisBg: '#302742', accent: '#a78bfa', finish: 'rack', bypassStyle: 'rack', badgeText: 'REV DELAY' }, { capBg: '#181524', pointerColor: '#c4b5fd', capShape: 'metal' }),
  makeIdentity('spring-reverb', 'Legacy Spring Reverb', false, { chassisBg: '#383834', accent: '#d9b56c', finish: 'brushed', bypassStyle: 'rack', badgeText: 'SPRING' }, { capBg: '#1e1d1a', pointerColor: '#e6c98a', capShape: 'bakelite' }),
  makeIdentity('studio-plate-reverb', 'Legacy Plate Reverb', false, { chassisBg: '#2c333a', accent: '#99c4e0', finish: 'brushed', bypassStyle: 'rack', badgeText: 'PLATE' }, { capBg: '#191e24', pointerColor: '#c2def0', capShape: 'metal' }),
  makeIdentity('reverse-reverb', 'Legacy Reverse Reverb', false, { chassisBg: '#36293d', accent: '#d996e8', finish: 'rack', bypassStyle: 'rack', badgeText: 'REV VERB' }, { capBg: '#1d1621', pointerColor: '#e6b8f0', capShape: 'metal' }),
];

const FALLBACK_FX_IDENTITY: FxVisualIdentity = makeIdentity(
  'default',
  'C.A.S.E. Studio Processor',
  false,
  {
    chassisBg: '#2a2e34',
    headerBg: '#1c1f24',
    accent: '#e09a42',
    accentInk: '#1b1206',
    ledOn: '#e09a42',
    ledOff: '#362612',
    finish: 'rack',
    bypassStyle: 'rack',
    badgeText: 'FX UNIT',
  },
  { capBg: '#191c20', pointerColor: '#f2ede4', capShape: 'fluted' }
);

export const FX_VISUAL_IDENTITY_MAP: Readonly<Record<string, FxVisualIdentity>> = Object.freeze(
  RAW_IDENTITIES.reduce<Record<string, FxVisualIdentity>>((acc, item) => {
    acc[item.type] = item;
    return acc;
  }, {})
);

export function getFxVisualIdentity(processorType: string): FxVisualIdentity {
  return FX_VISUAL_IDENTITY_MAP[processorType] ?? FALLBACK_FX_IDENTITY;
}

export function getEffectiveParamValueLabels(
  spec: ProcessorParamSpec,
  identity: FxVisualIdentity
): readonly string[] | undefined {
  if (spec.valueLabels && spec.valueLabels.length > 0) return spec.valueLabels;
  return identity.paramDisplayLabels?.[spec.key];
}

export function resolveFxParamControlKind(
  spec: ProcessorParamSpec,
  identity: FxVisualIdentity,
  _routeKind?: 'insert' | 'parallel-fx'
): FxControlKind {
  const override = identity.paramControls?.[spec.key];
  if (override) return override;

  const labels = getEffectiveParamValueLabels(spec, identity);
  const hasExplicitLabels = Boolean(labels && labels.length >= 2);
  const span = spec.max - spec.min;
  const isContinuousUnit = Boolean(
    spec.unit && /^(hz|khz|ms|s|db|%|st|steps|°|deg|oct)$/i.test(spec.unit.trim())
  );
  const isIntegerDiscrete =
    Number.isInteger(spec.step) &&
    spec.step >= 1 &&
    Number.isInteger(spec.min) &&
    span >= 1 &&
    !isContinuousUnit;

  if (isIntegerDiscrete) {
    const count = Math.round(span / spec.step) + 1;
    if (count === 2 && (hasExplicitLabels || !spec.unit)) return 'toggle';
    if (count >= 3 && count <= 4 && hasExplicitLabels && labels!.length >= count) {
      return 'button-bank';
    }
    if (count >= 5 && count <= 12 && hasExplicitLabels && labels!.length >= count) {
      return 'rotary-selector';
    }
  }

  if (/(dryLevel|subOctLevel|octUpLevel|directLevel|oct1Level|oct2Level)$/i.test(spec.key)) {
    return 'fader-vertical';
  }
  if (
    spec.key === 'mix' ||
    spec.key === 'balance' ||
    spec.key === 'expression' ||
    spec.key === 'outGainDb' ||
    spec.key === 'outputLevelDb' ||
    /(freqHz|cutoffHz|toneHz|centerHz|bassMonoHz|sidechainHpfHz|ringFreqHz|lowFreqHz|midFreqHz|highFreqHz|lpToneHz|timeMs|delayTime|predelayMs|windowMs|sizeMs|attackMs|holdMs|decayMs|releaseMs|thresholdDb|rangeDb|wowFlutterPct|noiseReductionDb|stereoPhase|pitchSt|pitchA|pitchB)$/i.test(
      spec.key
    )
  ) {
    return 'fader';
  }
  return 'knob';
}

export function formatFxParamValue(
  rawVal: number,
  spec: Pick<ProcessorParamSpec, 'step' | 'unit' | 'min' | 'valueLabels'>,
  effectiveLabels?: readonly string[]
): string {
  const labels = effectiveLabels ?? spec.valueLabels;
  if (labels && labels.length > 0) {
    const idx = Math.max(0, Math.min(labels.length - 1, Math.round(rawVal - spec.min)));
    return labels[idx] ?? String(Math.round(rawVal));
  }
  if (spec.unit === 'steps') {
    const s = Math.round(rawVal);
    if (s <= -13) return '-24 st (-2 Oct)';
    if (s >= 13) return '+24 st (+2 Oct)';
    return `${s > 0 ? '+' : ''}${s} st`;
  }
  if (spec.unit === '%') {
    return `${Math.round(rawVal * 100)}%`;
  }
  if (spec.unit === 'Hz' && rawVal >= 1000) {
    return `${(rawVal / 1000).toFixed(2)} kHz`;
  }
  const decimals = Number.isInteger(spec.step) ? 0 : spec.step < 0.05 ? 2 : 1;
  return `${rawVal.toFixed(decimals)}${spec.unit ? ` ${spec.unit}` : ''}`;
}

export function buildFxKnobVisualStyle(
  identity: FxVisualIdentity,
  paramKey?: string
): RotaryKnobVisualStyle {
  const capOverride = paramKey ? identity.paramCapColors?.[paramKey] : undefined;
  return {
    hardwareClass: true,
    ringBg: identity.knob.ringBg,
    ringBorder: identity.knob.ringBorder,
    capBg: capOverride?.capBg ?? identity.knob.capBg,
    capBorder: identity.knob.capBorder,
    capShape: identity.knob.capShape,
    pointerColor: capOverride?.pointerColor ?? identity.knob.pointerColor,
    pointerWidth: identity.knob.pointerWidth,
    tickColor: identity.knob.tickColor,
    tickActiveColor: identity.knob.tickActiveColor,
    labelColor: identity.chassis.ink,
    valueColor: identity.chassis.accent,
    valueBg: identity.chassis.wellBg,
    valueBorder: identity.chassis.borderMuted,
    focusRingColor: identity.chassis.accent,
  };
}

export function buildFxFaderVisualStyle(
  identity: FxVisualIdentity,
  trackLengthPx?: number
): LinearFaderVisualStyle {
  return {
    hardwareClass: true,
    slotBg: identity.fader.slotBg,
    slotBorder: identity.fader.slotBorder,
    fillColor: identity.fader.fillColor,
    capBg: identity.fader.capBg,
    capBorder: identity.fader.capBorder,
    lineColor: identity.fader.lineColor,
    tickColor: identity.fader.tickColor,
    accentColor: identity.chassis.accent,
    labelColor: identity.chassis.ink,
    valueColor: identity.chassis.accent,
    valueBg: identity.chassis.wellBg,
    valueBorder: identity.chassis.borderMuted,
    focusRingColor: identity.chassis.accent,
    trackLengthPx,
  };
}
