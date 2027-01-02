import {
  type UniversalProcessorDescriptor,
  universalProcessorRegistry,
} from './ProcessorRegistry';
import { DEFAULT_EHX_LPB1_PARAMS } from './EhxLpb1Processor';
import { DEFAULT_GELOSO_G257_PARAMS } from './GelosoG257TapeProcessor';
import { DEFAULT_GELOSO_TUBE_AMP_PARAMS } from './GelosoG257TubeAmpProcessor';
import {
  GELOSO_G257_TAPE_NAME,
  GELOSO_G257_TAPE_TYPE,
  GELOSO_G257_TUBE_AMP_MOD_NAME,
  GELOSO_G257_TUBE_AMP_MOD_TYPE,
} from './GelosoFamilyManifest';
import { DEFAULT_MXR_MICRO_AMP_PARAMS } from './MxrMicroAmpProcessor';
import { DEFAULT_REEL_TAPE_PARAMS } from './ReelTapeMachinesProcessor';

export type BuiltinUniversalProcessorType =
  | 'bypass'
  | 'hpf-80hz'
  | 'warm-tilt'
  | 'parametric-bus-eq'
  | 'console-3band-eq'
  | 'case-reel-tape'
  | 'geloso-g257-tape'
  | 'geloso-g257-tube-amp'
  | 'line-transformer'
  | 'proco-rat'
  | 'boss-sd1'
  | 'boss-ds2'
  | 'boss-hm2'
  | 'ehx-russian-big-muff'
  | 'ehx-lpb1'
  | 'mxr-micro-amp'
  | 'zvex-fuzz-factory'
  | 'marshall-shredmaster'
  | 'dod-fx69-grunge'
  | 'zvex-woolly-mammoth'
  | 'boss-ch1'
  | 'ehx-small-clone'
  | 'boss-bf3'
  | 'boss-ph3'
  | 'boss-vb2'
  | 'boss-pn2'
  | 'univibe-hendrix'
  | 'boss-dm2'
  | 'ibanez-ad9'
  | 'boss-dd3'
  | 'line6-dl4'
  | 'boss-rv3'
  | 'ehx-holy-grail'
  | 'yamaha-spx90'
  | 'alesis-midiverb2'
  | 'boss-oc2'
  | 'digitech-whammy'
  | 'ehx-pog'
  | 'boss-ps3'
  | 'boss-ps5'
  | 'svf-filter'
  | 'dod-fx25'
  | 'boss-ft2'
  | 'lovetone-meatball'
  | 'dod-fx13-gonkulator'
  | 'moog-mf102'
  | 'simple-compressor'
  | 'studio-compressor'
  | 'dbx-160'
  | 'dbx-166'
  | 'mxr-dual-limiter'
  | 'be-cle-500'
  | 'shure-level-loc'
  | 'valley-dynamite'
  | 'boss-cs3'
  | 'dod-fx84-milk-box'
  | 'opto-compressor'
  | 'soft-limiter'
  | 'brickwall-limiter'
  | 'noise-gate'
  | 'dynamic-expander'
  | 'stereo-imager'
  | 'haas-spatializer'
  // Legacy aliases
  | 'tape-saturator'
  | 'tube-overdrive'
  | 'analog-distortion'
  | 'vintage-fuzz'
  | 'mono-chorus'
  | 'stereo-chorus'
  | 'analog-flanger'
  | 'optical-phaser'
  | 'mono-tremolo'
  | 'tremolo-vibrato'
  | 'bbd-delay'
  | 'digital-pingpong-delay'
  | 'reverse-delay'
  | 'spring-reverb'
  | 'studio-plate-reverb'
  | 'reverse-reverb';

export type UniversalProcessorType = BuiltinUniversalProcessorType | (string & {});

export const UNIVERSAL_PROCESSOR_CATALOG: readonly UniversalProcessorDescriptor[] = [
  {
    type: 'bypass',
    name: 'Bypass (Directo)',
    category: 'utility',
    description: 'Paso directo sin alteración de señal.',
    stereoCapable: true,
    defaultLatencySamples: 0,
    params: [],
  },
  // ─── ECUALIZADORES DE ESTUDIO ────────────────────────────────────────────
  {
    type: 'hpf-80hz',
    name: 'Filtro Pasa-Altos (HPF)',
    category: 'eq',
    description: 'Elimina subgraves y retumbo mecánico antes de EQ o cinta.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'cutoffHz', label: 'Frecuencia', min: 30, max: 320, step: 5, defaultValue: 80, unit: 'Hz' },
      {
        key: 'slope',
        label: 'Pendiente',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: 0,
        unit: '',
        valueLabels: ['12 dB/oct', '24 dB/oct'],
      },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'warm-tilt',
    name: 'Tilt Analógico Cálido',
    category: 'eq',
    description: 'Modelado suave de agudos estilo consola analógica.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'freqHz', label: 'Pivote', min: 800, max: 6000, step: 100, defaultValue: 2500, unit: 'Hz' },
      { key: 'gainDb', label: 'Inclinación', min: -9, max: 9, step: 0.5, defaultValue: -2.5, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'parametric-bus-eq',
    name: 'EQ Estéreo de Bus (2 Bandas)',
    category: 'eq',
    description: 'Realce/corte paramétrico de graves y agudos para subgrupos, retornos y Master.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'lowFreqHz', label: 'Graves Freq', min: 45, max: 400, step: 5, defaultValue: 110, unit: 'Hz' },
      { key: 'lowGainDb', label: 'Graves Ganancia', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'highFreqHz', label: 'Agudos Freq', min: 1500, max: 10000, step: 100, defaultValue: 5000, unit: 'Hz' },
      { key: 'highGainDb', label: 'Agudos Ganancia', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'console-3band-eq',
    name: 'EQ Clásico de Consola (3 Bandas)',
    category: 'eq',
    description: 'Ecualizador británico de 3 bandas con graves/agudos shelving y medios semiparamétricos.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'lowFreqHz', label: 'Graves Freq', min: 40, max: 250, step: 5, defaultValue: 90, unit: 'Hz' },
      { key: 'lowGainDb', label: 'Graves', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'midFreqHz', label: 'Medios Freq', min: 250, max: 5000, step: 25, defaultValue: 1100, unit: 'Hz' },
      { key: 'midGainDb', label: 'Medios', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'midQ', label: 'Medios Q', min: 0.5, max: 4.0, step: 0.1, defaultValue: 1.2, unit: '' },
      { key: 'highFreqHz', label: 'Agudos Freq', min: 2500, max: 14000, step: 250, defaultValue: 8000, unit: 'Hz' },
      { key: 'highGainDb', label: 'Agudos', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  // ─── 1. DISTORSIÓN, OVERDRIVE Y FUZZ ─────────────────────────────────────
  {
    type: 'case-reel-tape',
    name: 'CASE Reel Tape Machines (Studer A827 / A80 RC)',
    category: 'saturation',
    description:
      'Emulación electroacústica de magnetófonos de bobina abierta Studer A827 (2" 16 pistas) y Studer A80 RC-2-1/2" (½" 2 pistas) con cintas FG456/FG9, 15/30 ips, Bias, NAB/CCIR-IEC1/AES-IEC2, transformadores por arquitectura, Wow & Flutter, Bass Alignment, Noise Reduction y enlace de 8 grupos.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 177,
    params: [
      { key: 'machine', label: 'Máquina (0=A827 / 1=A80 RC)', min: 0, max: 1, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.machine, unit: '' },
      { key: 'tapeType', label: 'Cinta (0=FG456 / 1=FG9)', min: 0, max: 1, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.tapeType, unit: '' },
      { key: 'speed', label: 'Velocidad (0=15 / 1=30 ips)', min: 0, max: 1, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.speed, unit: '' },
      { key: 'bias', label: 'Bias (0=Low / 1=Norm / 2=High)', min: 0, max: 2, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.bias, unit: '' },
      { key: 'inputGainDb', label: 'Input Gain', min: -24, max: 24, step: 0.1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.inputGainDb, unit: 'dB' },
      { key: 'outputGainDb', label: 'Output Gain', min: -24, max: 24, step: 0.1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.outputGainDb, unit: 'dB' },
      { key: 'ioLink', label: 'I/O Link', min: 0, max: 1, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.ioLink, unit: '' },
      { key: 'calibrationDb', label: 'Calibration', min: -24, max: -12, step: 0.5, defaultValue: DEFAULT_REEL_TAPE_PARAMS.calibrationDb, unit: 'dB' },
      { key: 'calibrationType', label: 'EQ (0=NAB / 1=CCIR-IEC1; 30 ips=AES-IEC2)', min: 0, max: 1, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.calibrationType, unit: '' },
      { key: 'bassAlignmentDb', label: 'Bass Alignment', min: -6, max: 6, step: 0.2, defaultValue: DEFAULT_REEL_TAPE_PARAMS.bassAlignmentDb, unit: 'dB' },
      { key: 'wowFlutterPct', label: 'Wow & Flutter', min: 0, max: 100, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.wowFlutterPct, unit: '%' },
      { key: 'noiseReductionDb', label: 'Noise Reduction', min: -80, max: 0, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.noiseReductionDb, unit: 'dB' },
      { key: 'hissAutomute', label: 'Hiss Automute', min: 0, max: 1, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.hissAutomute, unit: '' },
      { key: 'vuBallistics', label: 'VU Ballistics (0=Fast/1=Mid/2=Slow)', min: 0, max: 2, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.vuBallistics, unit: '' },
      { key: 'groupId', label: 'Grupo (0=Indep / 1..8)', min: 0, max: 8, step: 1, defaultValue: DEFAULT_REEL_TAPE_PARAMS.groupId, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_REEL_TAPE_PARAMS.mix, unit: '%' },
    ],
  },
  {
    type: GELOSO_G257_TAPE_TYPE,
    name: GELOSO_G257_TAPE_NAME,
    category: 'saturation',
    description:
      'Grabador de cinta abierta mono Geloso G-257 (4,75 cm/s, cinta 3", válvulas 12AX7 + EL95, bias 35 kHz/0,28 A en cabezal combinado G/R, 80 Hz–6,5 kHz).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 177,
    commercialDistribution: 'case-full',
    productFamily: 'geloso',
    params: [
      { key: 'recordLevelDb', label: 'Record Level', min: -12, max: 24, step: 0.5, defaultValue: DEFAULT_GELOSO_G257_PARAMS.recordLevelDb, unit: 'dB' },
      { key: 'playbackLevelDb', label: 'Playback Level', min: -18, max: 18, step: 0.5, defaultValue: DEFAULT_GELOSO_G257_PARAMS.playbackLevelDb, unit: 'dB' },
      { key: 'noise', label: 'Noise', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_G257_PARAMS.noise, unit: '%' },
      { key: 'wowFlutter', label: 'Wow & Flutter', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_G257_PARAMS.wowFlutter, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_G257_PARAMS.mix, unit: '%' },
    ],
  },
  {
    type: GELOSO_G257_TUBE_AMP_MOD_TYPE,
    name: GELOSO_G257_TUBE_AMP_MOD_NAME,
    category: 'saturation',
    description:
      'Conversión valvular de guitarra Geloso G-257 (Original EL95 vs Champ Mod 12AX7 0,022 µF) con transformador 257/2 (100/12694), interacción con carga, 4 sistemas de parlante/gabinete y salida LINE.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 33,
    commercialDistribution: 'case-full',
    productFamily: 'geloso',
    params: [
      {
        key: 'circuit',
        label: 'Circuito',
        min: 0,
        max: 1,
        step: 1,
        defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.circuit,
        unit: '',
        valueLabels: ['G-257 Original', 'Champ Mod'],
      },
      { key: 'gain', label: 'Gain (12AX7)', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.gain, unit: '%' },
      { key: 'tone', label: 'Tone', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.tone, unit: '%' },
      { key: 'master', label: 'Master (EL95)', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.master, unit: '%' },
      {
        key: 'outputSystem',
        label: 'Sistema de Salida',
        min: 0,
        max: 4,
        step: 1,
        defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.outputSystem,
        unit: '',
        valueLabels: ['Original 5"', 'Jensen P8R (4Ω)', 'Celestion Blue (8Ω)', 'Greenback (8Ω)', 'LINE (Sin Cab)'],
      },
      { key: 'outputLevelDb', label: 'Nivel Salida', min: -18, max: 12, step: 0.5, defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.outputLevelDb, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: DEFAULT_GELOSO_TUBE_AMP_PARAMS.mix, unit: '%' },
    ],
  },
  {
    type: 'line-transformer',
    name: 'Transformador de Línea (True Iron)',
    category: 'saturation',
    description:
      'Saturador magnético de transformador de línea con 6 voicings (108X, 4001B, V178, 111C, 1166, O-12), flujo dependiente de frecuencia, histéresis, Morph, DNA y oversampling lineal 1×–32×.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 25,
    params: [
      {
        key: 'voicing',
        label: 'Voicing (0:108X 1:4001B 2:V178 3:111C 4:1166 5:O-12)',
        min: 0,
        max: 5,
        step: 1,
        defaultValue: 0,
        unit: '',
      },
      { key: 'crushDb', label: 'Crush (Drive)', min: 0, max: 24, step: 0.5, defaultValue: 6.0, unit: 'dB' },
      { key: 'crushX2', label: 'Crush ×2 (0=1× / 1=2×)', min: 0, max: 1, step: 1, defaultValue: 0, unit: '' },
      { key: 'boost', label: 'Entrada (0=Unity / 1=Boost +3dB)', min: 0, max: 1, step: 1, defaultValue: 0, unit: '' },
      { key: 'strength', label: 'Strength (5.0 Ref)', min: 0, max: 10, step: 0.2, defaultValue: 5.0, unit: '' },
      { key: 'morph', label: 'Morph (Armónicos Pares)', min: 0, max: 1, step: 0.02, defaultValue: 0, unit: '%' },
      { key: 'dna', label: 'DNA (Alta Fidelidad Núcleo)', min: 0, max: 1, step: 1, defaultValue: 0, unit: '' },
      {
        key: 'oversampling',
        label: 'Oversampling (0:1× 1:2× 2:4× 3:8× 4:16× 5:32×)',
        min: 0,
        max: 5,
        step: 1,
        defaultValue: 1,
        unit: '',
      },
      { key: 'dcFilter', label: 'DC Filter (0=Off / 1=On)', min: 0, max: 1, step: 1, defaultValue: 1, unit: '' },
      { key: 'outGainDb', label: 'Out Gain', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'proco-rat',
    name: 'D.I.Y. PorCo Cat',
    category: 'saturation',
    description:
      'Emulación D.I.Y. multiversión del ProCo RAT (1979): 6 modos de diodos (Si 1N914, Turbo LED, Ge 1N34A Dirty, MOSFET, Asimétrico y Lift), selector de capacitores (10nF/22nF/100nF), Op-Amp LM308/OP07 y Ruetz Mod (47Ω→1kΩ).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      {
        key: 'version',
        label: 'Diodos / Versión',
        min: 0,
        max: 5,
        step: 1,
        defaultValue: 0,
        unit: '',
        valueLabels: [
          'Si 1N914 (RAT 79)',
          'LED (Turbo RAT)',
          'Ge 1N34A (Dirty)',
          'MOSFET (Fat)',
          'Asimétrico (Si+LED)',
          'Lift (Sin Diodos)',
        ],
      },
      {
        key: 'capMod',
        label: 'Cap. Entrada',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 1,
        unit: '',
        valueLabels: ['Tight (10nF)', 'Stock (22nF)', 'Fat (100nF)'],
      },
      {
        key: 'opAmp',
        label: 'Op-Amp / Slew',
        min: 0,
        max: 2,
        step: 1,
        defaultValue: 0,
        unit: '',
        valueLabels: ['LM308 (30pF)', 'LM308 (100pF)', 'OP07 (Rápido)'],
      },
      { key: 'dist', label: 'Distortion', min: 0.05, max: 1, step: 0.02, defaultValue: 0.52, unit: '%' },
      { key: 'ruetz', label: 'Ruetz Mod (47Ω→1kΩ)', min: 0, max: 1, step: 0.02, defaultValue: 0, unit: '%' },
      { key: 'filter', label: 'Filter (Recorte)', min: 0, max: 1, step: 0.02, defaultValue: 0.38, unit: '%' },
      { key: 'levelDb', label: 'Volume', min: -18, max: 6, step: 0.5, defaultValue: -2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-sd1',
    name: 'BOSS SD-1 Super OverDrive (1981)',
    category: 'saturation',
    description: 'Overdrive asimétrico clásico con medios destacados, graves controlados y calidez armónica.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'drive', label: 'Drive', min: 0.05, max: 1, step: 0.02, defaultValue: 0.48, unit: '%' },
      { key: 'tone', label: 'Tone', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'levelDb', label: 'Level', min: -14, max: 6, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-ds2',
    name: 'BOSS DS-2 Turbo Distortion (1987)',
    category: 'saturation',
    description: 'Distorsión potente con selector Turbo I (clásico) y Turbo II (realce agresivo de medios).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'turboMode', label: 'Modo (0=I / 1=II)', min: 0, max: 1, step: 1, defaultValue: 1, unit: '' },
      { key: 'dist', label: 'Dist', min: 0.05, max: 1, step: 0.02, defaultValue: 0.58, unit: '%' },
      { key: 'tone', label: 'Tone', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'levelDb', label: 'Level', min: -18, max: 6, step: 0.5, defaultValue: -2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-hm2',
    name: 'BOSS HM-2 Heavy Metal (1983)',
    category: 'saturation',
    description: 'Distorsión extrema con ecualización característica de graves y agudos tipo motosierra.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'dist', label: 'Dist', min: 0.05, max: 1, step: 0.02, defaultValue: 0.72, unit: '%' },
      { key: 'low', label: 'Color Low', min: 0, max: 1, step: 0.02, defaultValue: 0.85, unit: '%' },
      { key: 'high', label: 'Color High', min: 0, max: 1, step: 0.02, defaultValue: 0.85, unit: '%' },
      { key: 'levelDb', label: 'Level', min: -18, max: 6, step: 0.5, defaultValue: -3, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'ehx-russian-big-muff',
    name: 'EHX Russian Big Muff (1990)',
    category: 'saturation',
    description: 'Fuzz denso de transistores en cascada, graves abundantes y sustain prolongado.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'sustain', label: 'Sustain', min: 0.05, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'tone', label: 'Tone', min: 0, max: 1, step: 0.02, defaultValue: 0.45, unit: '%' },
      { key: 'levelDb', label: 'Volume', min: -18, max: 6, step: 0.5, defaultValue: -2.5, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'ehx-lpb1',
    name: 'EHX LPB-1 Linear Power Booster (1968)',
    category: 'saturation',
    description:
      'Booster clásico de un transistor NPN (2N5133/2N5088) en emisor común: hasta +26 dB, filtro de entrada 0.1 µF y saturación asimétrica cálida.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      {
        key: 'boost',
        label: 'Boost',
        min: 0,
        max: 1,
        step: 0.02,
        defaultValue: DEFAULT_EHX_LPB1_PARAMS.boost,
        unit: '%',
      },
      {
        key: 'mix',
        label: 'Mezcla',
        min: 0,
        max: 1,
        step: 0.02,
        defaultValue: DEFAULT_EHX_LPB1_PARAMS.mix,
        unit: '%',
      },
    ],
  },
  {
    type: 'mxr-micro-amp',
    name: 'MXR Micro Amp (M133, 1978)',
    category: 'saturation',
    description:
      'Booster limpio con operacional BIFET TL061 a 9V en configuración no inversora: alta impedancia (6.88 MΩ), respuesta plana y hasta +26.7 dB con potenciómetro C500k.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      {
        key: 'gain',
        label: 'Gain',
        min: 0,
        max: 1,
        step: 0.02,
        defaultValue: DEFAULT_MXR_MICRO_AMP_PARAMS.gain,
        unit: '%',
      },
      {
        key: 'mix',
        label: 'Mezcla',
        min: 0,
        max: 1,
        step: 0.02,
        defaultValue: DEFAULT_MXR_MICRO_AMP_PARAMS.mix,
        unit: '%',
      },
    ],
  },
  {
    type: 'zvex-fuzz-factory',
    name: 'Z.Vex Fuzz Factory (1995)',
    category: 'saturation',
    description: 'Fuzz experimental de germanio con oscilaciones controlables, gating y realimentación.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'drive', label: 'Drive', min: 0.05, max: 1, step: 0.02, defaultValue: 0.68, unit: '%' },
      { key: 'gate', label: 'Gate', min: 0, max: 1, step: 0.02, defaultValue: 0.25, unit: '%' },
      { key: 'comp', label: 'Comp', min: 0, max: 1, step: 0.02, defaultValue: 0.4, unit: '%' },
      { key: 'stab', label: 'Stab (Estabilidad)', min: 0, max: 1, step: 0.02, defaultValue: 0.8, unit: '%' },
      { key: 'levelDb', label: 'Volume', min: -18, max: 6, step: 0.5, defaultValue: -3, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'marshall-shredmaster',
    name: 'Marshall ShredMaster (1991)',
    category: 'saturation',
    description: 'Distorsión británica potente de alta ganancia con control paramétrico de Contour.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'gain', label: 'Gain', min: 0.05, max: 1, step: 0.02, defaultValue: 0.62, unit: '%' },
      { key: 'bass', label: 'Bass', min: 0, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
      { key: 'contour', label: 'Contour', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
      { key: 'treble', label: 'Treble', min: 0, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
      { key: 'levelDb', label: 'Volume', min: -18, max: 6, step: 0.5, defaultValue: -2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dod-fx69-grunge',
    name: 'DOD FX69 Grunge (1993)',
    category: 'saturation',
    description: 'Distorsión exagerada, comprimida y agresiva con ecualización Butt y Face.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'grunge', label: 'Grunge', min: 0.05, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'butt', label: 'Butt (Graves)', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'face', label: 'Face (Mordida)', min: 0, max: 1, step: 0.02, defaultValue: 0.7, unit: '%' },
      { key: 'levelDb', label: 'Loud', min: -18, max: 6, step: 0.5, defaultValue: -3, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'zvex-woolly-mammoth',
    name: 'Z.Vex Woolly Mammoth',
    category: 'saturation',
    description: 'Fuzz específico para bajo y subgraves contundentes con control Pinch, EQ y Wool.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'wool', label: 'Wool (Fuzz)', min: 0.05, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'pinch', label: 'Pinch (Gate)', min: 0, max: 1, step: 0.02, defaultValue: 0.28, unit: '%' },
      { key: 'eq', label: 'EQ', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'levelDb', label: 'Output', min: -18, max: 6, step: 0.5, defaultValue: -2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  // ─── 2. CHORUS, FLANGER, PHASER Y MODULACIÓN ─────────────────────────────
  {
    type: 'boss-ch1',
    name: 'BOSS CH-1 Super Chorus (Estéreo)',
    category: 'modulation',
    description: 'Chorus estéreo cristalino con EQ de tono y modulación L/R en cuadratura para Master.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Rate', min: 0.15, max: 4.8, step: 0.05, defaultValue: 0.9, unit: 'Hz' },
      { key: 'depthMs', label: 'Depth', min: 0.4, max: 6.5, step: 0.1, defaultValue: 2.6, unit: 'ms' },
      { key: 'eq', label: 'EQ Brillo', min: 0, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
      { key: 'mix', label: 'E.Level (Mix)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  {
    type: 'ehx-small-clone',
    name: 'EHX Small Clone (1979)',
    category: 'modulation',
    description: 'Chorus analógico profundo y ondulante con selector de profundidad Suave/Profundo.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Rate', min: 0.15, max: 4.5, step: 0.05, defaultValue: 0.75, unit: 'Hz' },
      { key: 'depthSwitch', label: 'Depth (0=Norm/1=Deep)', min: 0, max: 1, step: 1, defaultValue: 1, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  {
    type: 'boss-bf3',
    name: 'BOSS BF-3 Flanger',
    category: 'modulation',
    description: 'Flanger con modos Standard, Ultra, Gate/Pan y barridos con resonancia.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0=Std/1=Ult/2=Gate)', min: 0, max: 2, step: 1, defaultValue: 0, unit: '' },
      { key: 'rateHz', label: 'Rate', min: 0.05, max: 3.5, step: 0.05, defaultValue: 0.35, unit: 'Hz' },
      { key: 'depthMs', label: 'Depth', min: 0.3, max: 4.8, step: 0.1, defaultValue: 2.2, unit: 'ms' },
      { key: 'manualMs', label: 'Manual', min: 0.4, max: 5.0, step: 0.1, defaultValue: 1.4, unit: 'ms' },
      { key: 'resonance', label: 'Resonance', min: -0.85, max: 0.85, step: 0.05, defaultValue: 0.55, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
    ],
  },
  {
    type: 'boss-ph3',
    name: 'BOSS PH-3 Phase Shifter',
    category: 'modulation',
    description: 'Phaser digital multietapa (4/8/10/12 etapas, Rise, Fall y Step).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Stage/Modo (0-6)', min: 0, max: 6, step: 1, defaultValue: 1, unit: '' },
      { key: 'rateHz', label: 'Rate', min: 0.08, max: 5.5, step: 0.05, defaultValue: 0.5, unit: 'Hz' },
      { key: 'depth', label: 'Depth', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.78, unit: '%' },
      { key: 'resonance', label: 'Resonance', min: -0.8, max: 0.8, step: 0.05, defaultValue: 0.48, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
    ],
  },
  {
    type: 'boss-vb2',
    name: 'BOSS VB-2 Vibrato (1982)',
    category: 'modulation',
    description: 'Vibrato BBD de tono puro, expresivo e inestable con tiempo de entrada Rise Time.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Rate', min: 0.5, max: 10.5, step: 0.1, defaultValue: 4.5, unit: 'Hz' },
      { key: 'depthMs', label: 'Depth', min: 0.2, max: 3.6, step: 0.1, defaultValue: 1.4, unit: 'ms' },
      { key: 'riseSec', label: 'Rise Time', min: 0, max: 1.5, step: 0.05, defaultValue: 0.1, unit: 's' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-pn2',
    name: 'BOSS PN-2 Tremolo / Pan (1990)',
    category: 'modulation',
    description: 'Tremolo y autopan estéreo (onda triangular/cuadrada) exclusivo para Master y buses.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0-1 Pan / 2-3 Trem)', min: 0, max: 3, step: 1, defaultValue: 0, unit: '' },
      { key: 'rateHz', label: 'Rate', min: 0.4, max: 12, step: 0.1, defaultValue: 3.8, unit: 'Hz' },
      { key: 'depth', label: 'Depth', min: 0, max: 1, step: 0.02, defaultValue: 0.75, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'univibe-hendrix',
    name: 'Uni-Vibe Estilo Hendrix',
    category: 'modulation',
    description: 'Modulación óptica de 4 fotocélulas con carácter pulsante asimétrico entre Chorus y Vibrato.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0=Chorus/1=Vib)', min: 0, max: 1, step: 1, defaultValue: 0, unit: '' },
      { key: 'speedHz', label: 'Speed', min: 0.2, max: 7.5, step: 0.05, defaultValue: 1.8, unit: 'Hz' },
      { key: 'intensity', label: 'Intensity', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.8, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.85, unit: '%' },
    ],
  },
  // ─── 3. DELAY Y ECHO ─────────────────────────────────────────────────────
  {
    type: 'boss-dm2',
    name: 'BOSS DM-2 Analog Delay (1981)',
    category: 'time',
    description: 'Delay analógico BBD de repeticiones oscuras, cálidas y saturación orgánica en feedback.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'timeMs', label: 'Repeat Rate', min: 20, max: 320, step: 5, defaultValue: 210, unit: 'ms' },
      { key: 'intensity', label: 'Intensity (FB)', min: 0, max: 0.88, step: 0.02, defaultValue: 0.45, unit: '%' },
      { key: 'mix', label: 'Echo Level', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
    ],
  },
  {
    type: 'ibanez-ad9',
    name: 'Ibanez AD-9 Analog Delay (1982)',
    category: 'time',
    description: 'Delay analógico con repeticiones suaves, redondeadas y caída musical equilibrada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'timeMs', label: 'Delay Time', min: 20, max: 320, step: 5, defaultValue: 240, unit: 'ms' },
      { key: 'repeat', label: 'Repeat', min: 0, max: 0.86, step: 0.02, defaultValue: 0.42, unit: '%' },
      { key: 'mix', label: 'Delay Level', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
    ],
  },
  {
    type: 'boss-dd3',
    name: 'BOSS DD-3 Digital Delay (1986)',
    category: 'time',
    description: 'Delay digital clásico, preciso y definido con modo Hold para congelar repeticiones.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'timeMs', label: 'Delay Time', min: 15, max: 800, step: 5, defaultValue: 300, unit: 'ms' },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.86, step: 0.02, defaultValue: 0.42, unit: '%' },
      { key: 'hold', label: 'Hold (0=Off/1=On)', min: 0, max: 1, step: 1, defaultValue: 0, unit: '' },
      { key: 'mix', label: 'E.Level (Mix)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
    ],
  },
  {
    type: 'line6-dl4',
    name: 'Line 6 DL4 Delay Modeler (1999)',
    category: 'time',
    description: 'Modelador estéreo (Digital, Tape, Analog, Ping-Pong, Sweep, Reverse, Looper) para Master.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'model', label: 'Modelo (0-6)', min: 0, max: 6, step: 1, defaultValue: 3, unit: '' },
      { key: 'timeMs', label: 'Delay Time', min: 40, max: 1500, step: 10, defaultValue: 340, unit: 'ms' },
      { key: 'repeats', label: 'Repeats', min: 0, max: 0.88, step: 0.02, defaultValue: 0.48, unit: '%' },
      { key: 'tweak', label: 'Tweak (Mod)', min: 0, max: 1, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'tweez', label: 'Tweez (Tono)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'mix', label: 'Mix (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.45, unit: '%' },
    ],
  },
  // ─── 4. REVERB Y EFECTOS ESPACIALES ──────────────────────────────────────
  {
    type: 'boss-rv3',
    name: 'BOSS RV-3 Digital Reverb / Delay (1994)',
    category: 'time',
    description: 'Reverb digital estéreo combinada con delay (Room, Hall, Plate y Delay+Reverb).',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0-2 D+Rev / 3-5 Rev)', min: 0, max: 5, step: 1, defaultValue: 1, unit: '' },
      { key: 'timeMs', label: 'Time', min: 30, max: 750, step: 10, defaultValue: 260, unit: 'ms' },
      { key: 'decay', label: 'Decay', min: 0.2, max: 0.94, step: 0.02, defaultValue: 0.68, unit: '%' },
      { key: 'toneHz', label: 'Tone LP', min: 1500, max: 10000, step: 100, defaultValue: 4800, unit: 'Hz' },
      { key: 'balance', label: 'Balance Del/Rev', min: 0, max: 1, step: 0.05, defaultValue: 0.6, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
    ],
  },
  {
    type: 'ehx-holy-grail',
    name: 'EHX Holy Grail (2002)',
    category: 'time',
    description: 'Reverb estéreo clásica con modos Spring, Hall y Flerb (reverb + flanger).',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0=Spring/1=Hall/2=Flerb)', min: 0, max: 2, step: 1, defaultValue: 0, unit: '' },
      { key: 'reverb', label: 'Reverb', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.62, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  {
    type: 'yamaha-spx90',
    name: 'Yamaha SPX90 Rack (1985)',
    category: 'time',
    description: 'Procesador de rack multiefecto: Hall, Room, Plate, Gate Reverb, Reverse Reverb y Symphonic.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'program', label: 'Programa (0-5)', min: 0, max: 5, step: 1, defaultValue: 2, unit: '' },
      { key: 'decay', label: 'Decay / Size', min: 0.2, max: 0.94, step: 0.02, defaultValue: 0.72, unit: '%' },
      { key: 'predelayMs', label: 'Pre-Delay', min: 0, max: 85, step: 2, defaultValue: 18, unit: 'ms' },
      { key: 'damping', label: 'Damping', min: 0.1, max: 0.85, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  {
    type: 'alesis-midiverb2',
    name: 'Alesis Midiverb II Rack (1987)',
    category: 'time',
    description: 'Rack de reverberación digital 16-bit con Bright Hall, Chamber, Plate, Bloom y Reverse Reverb.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'program', label: 'Programa (0-3 Rev / 4 Reverse)', min: 0, max: 4, step: 1, defaultValue: 4, unit: '' },
      { key: 'decay', label: 'Decay', min: 0.2, max: 0.94, step: 0.02, defaultValue: 0.74, unit: '%' },
      { key: 'damping', label: 'Damping', min: 0.1, max: 0.85, step: 0.02, defaultValue: 0.32, unit: '%' },
      { key: 'width', label: 'Amplitud Estéreo', min: 0, max: 1, step: 0.05, defaultValue: 0.9, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  // ─── 5. PITCH, OCTAVADORES Y EXPERIMENTALES ──────────────────────────────
  {
    type: 'boss-oc2',
    name: 'BOSS OC-2 Octave (1982)',
    category: 'pitch',
    description: 'Octavador analógico monofónico con mezcla independiente de señal directa, -1 octava y -2 octavas.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'directLevel', label: 'Direct Level', min: 0, max: 1, step: 0.02, defaultValue: 0.75, unit: '%' },
      { key: 'oct1Level', label: 'Oct 1 (-1 Oct)', min: 0, max: 1, step: 0.02, defaultValue: 0.7, unit: '%' },
      { key: 'oct2Level', label: 'Oct 2 (-2 Oct)', min: 0, max: 1, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'digitech-whammy',
    name: 'DigiTech Whammy (1989)',
    category: 'pitch',
    description: 'Pitch shifter controlado por pedal de expresión (+1/+2/-1/-2 Oct, Dive Bomb, +5th y Detune).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0-6)', min: 0, max: 6, step: 1, defaultValue: 0, unit: '' },
      { key: 'pedal', label: 'Pedal Expresión', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'ehx-pog',
    name: 'EHX POG (2005)',
    category: 'pitch',
    description: 'Octavador polifónico con seguimiento limpio de acordes para Sub Octava (-1) y Octava Arriba (+1).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'dryLevel', label: 'Dry', min: 0, max: 1, step: 0.02, defaultValue: 0.8, unit: '%' },
      { key: 'subOctLevel', label: 'Sub Octave (-1)', min: 0, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
      { key: 'octUpLevel', label: 'Octave Up (+1)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'lpToneHz', label: 'LP Filter', min: 1000, max: 9000, step: 100, defaultValue: 5800, unit: 'Hz' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-ps3',
    name: 'BOSS PS-3 Digital Pitch Shifter/Delay (1994)',
    category: 'pitch',
    description:
      'Pitch Shifter y Delay digital de 11 modos (32 kHz / 16-bit): 3 delays (32–2000 ms), Detune, Pitch Fast/Slow (±2 oct), Inverse (reverso), Dual Detune, Detune+Pitch, Dual Pitch (salidas A/B diferenciadas) y Expression.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      {
        key: 'mode',
        label: 'Modo (1–11)',
        min: 1,
        max: 11,
        step: 1,
        defaultValue: 5,
        unit: '',
        valueLabels: [
          '1: Delay 32–125ms',
          '2: Delay 125–500ms',
          '3: Delay 500–2000ms',
          '4: Detune',
          '5: Pitch Fast',
          '6: Pitch Slow',
          '7: Inverse (Rev)',
          '8: Dual Detune',
          '9: Detune + Pitch',
          '10: Dual Pitch',
          '11: Expression',
        ],
      },
      { key: 'balance', label: 'Balance (Dry/FX)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
      { key: 'feedback', label: 'Feedback (M1–7)', min: 0, max: 0.92, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'delayTime', label: 'Delay Time (M1–3)', min: 0, max: 1, step: 0.02, defaultValue: 0.45, unit: '%' },
      { key: 'pitchA', label: 'Pitch A (±2 Oct)', min: -13, max: 13, step: 1, defaultValue: 12, unit: 'steps' },
      { key: 'pitchB', label: 'Pitch B (±2 Oct)', min: -13, max: 13, step: 1, defaultValue: -12, unit: 'steps' },
      { key: 'expression', label: 'Expression (M11)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-ps5',
    name: 'BOSS PS-5 Super Shifter (1999)',
    category: 'pitch',
    description: 'Pitch Shifter, Harmonist, Detune y T.Arm/Flutter con rango de ±24 semitonos.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0=Pitch/1=Harm/2=Det/3=Arm)', min: 0, max: 3, step: 1, defaultValue: 0, unit: '' },
      { key: 'pitchSt', label: 'Pitch', min: -24, max: 24, step: 1, defaultValue: 12, unit: 'st' },
      { key: 'balance', label: 'Balance', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'speed', label: 'Speed / Damping', min: 0, max: 1, step: 0.02, defaultValue: 0.4, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  // ─── 6. FILTROS, AUTO-WAH Y EFECTOS ESPECIALES ───────────────────────────
  {
    type: 'svf-filter',
    name: 'Filtro Resonante Variable (LP/BP/HP)',
    category: 'filter',
    description: 'Filtro TPT analógico multimodo (0=LP, 1=BP, 2=HP) con resonancia y empuje de entrada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0 LP/1 BP/2 HP)', min: 0, max: 2, step: 1, defaultValue: 0, unit: '' },
      { key: 'cutoffHz', label: 'Corte', min: 40, max: 12000, step: 20, defaultValue: 2200, unit: 'Hz' },
      { key: 'resonance', label: 'Resonancia Q', min: 0.5, max: 8.0, step: 0.1, defaultValue: 1.2, unit: '' },
      { key: 'drive', label: 'Saturación Entrada', min: 0.8, max: 3.0, step: 0.1, defaultValue: 1.0, unit: '×' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dod-fx25',
    name: 'DOD FX25 Envelope Filter (80s)',
    category: 'filter',
    description: 'Auto-wah analógico sensible a la dinámica de ejecución con barrido bandpass vocal.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'sensitivity', label: 'Sensitivity', min: 0.1, max: 2.0, step: 0.05, defaultValue: 0.9, unit: '' },
      { key: 'range', label: 'Range', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'mix', label: 'Blend (Mix)', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-ft2',
    name: 'BOSS FT-2 Dynamic Filter (1986)',
    category: 'filter',
    description: 'Filtro dinámico con modo Up, Down y Manual más control de Cutoff, Sens y Q.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo (0=Up/1=Down/2=Man)', min: 0, max: 2, step: 1, defaultValue: 0, unit: '' },
      { key: 'cutoffHz', label: 'Cutoff', min: 90, max: 2200, step: 20, defaultValue: 320, unit: 'Hz' },
      { key: 'sensitivity', label: 'Sens', min: 0.1, max: 2.0, step: 0.05, defaultValue: 1.0, unit: '' },
      { key: 'q', label: 'Q (Resonancia)', min: 0.7, max: 7.0, step: 0.1, defaultValue: 2.6, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'lovetone-meatball',
    name: 'Lovetone Meatball (1995)',
    category: 'filter',
    description: 'Filtro experimental con envolvente Attack/Decay, resonancia extrema y modulación LFO.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'filterMode', label: 'Filtro (0 LP/1 BP/2 HP)', min: 0, max: 2, step: 1, defaultValue: 0, unit: '' },
      { key: 'sensitivity', label: 'Sensitivity', min: 0.1, max: 2.2, step: 0.05, defaultValue: 1.1, unit: '' },
      { key: 'attackMs', label: 'Attack', min: 2, max: 120, step: 2, defaultValue: 14, unit: 'ms' },
      { key: 'decayMs', label: 'Decay', min: 30, max: 600, step: 10, defaultValue: 180, unit: 'ms' },
      { key: 'cutoffHz', label: 'Intensity / Cutoff', min: 80, max: 2600, step: 20, defaultValue: 260, unit: 'Hz' },
      { key: 'resonance', label: 'Resonance', min: 0.8, max: 9.0, step: 0.2, defaultValue: 3.4, unit: '' },
      { key: 'modDepth', label: 'Modulación LFO', min: 0, max: 1, step: 0.02, defaultValue: 0.25, unit: '%' },
      { key: 'mix', label: 'Blend (Mix)', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dod-fx13-gonkulator',
    name: 'DOD FX13 Gonkulator (90s)',
    category: 'filter',
    description: 'Ring modulator metálico e inarmónico combinado con distorsión Grunge (Suck/Smear/Heave).',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'suck', label: 'Suck (Distorsión)', min: 0.05, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'smear', label: 'Smear (Ring Mod)', min: 0, max: 1, step: 0.02, defaultValue: 0.72, unit: '%' },
      { key: 'ringFreqHz', label: 'Portadora', min: 90, max: 320, step: 2, defaultValue: 138, unit: 'Hz' },
      { key: 'heaveDb', label: 'Heave (Nivel)', min: -16, max: 6, step: 0.5, defaultValue: -2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'moog-mf102',
    name: 'Moog Moogerfooger MF-102 Ring Modulator',
    category: 'filter',
    description: 'Ring modulator Moog independiente con oscilador portador Lo/Hi, LFO dual y etapa Drive.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'drive', label: 'Drive', min: 0.6, max: 4.0, step: 0.1, defaultValue: 1.4, unit: '×' },
      { key: 'rangeHi', label: 'Rango (0=Lo / 1=Hi)', min: 0, max: 1, step: 1, defaultValue: 1, unit: '' },
      { key: 'frequency', label: 'Frequency', min: 0, max: 1, step: 0.01, defaultValue: 0.42, unit: '%' },
      { key: 'lfoWaveSq', label: 'LFO (0=Sin / 1=Sq)', min: 0, max: 1, step: 1, defaultValue: 0, unit: '' },
      { key: 'lfoRateHz', label: 'LFO Rate', min: 0.1, max: 22, step: 0.1, defaultValue: 2.2, unit: 'Hz' },
      { key: 'lfoAmount', label: 'LFO Amount', min: 0, max: 1, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.02, defaultValue: 0.7, unit: '%' },
    ],
  },
  // ─── 7. DINÁMICA ─────────────────────────────────────────────────────────
  {
    type: 'simple-compressor',
    name: 'Compresor Sencillo (1 Perilla)',
    category: 'dynamics',
    description: 'Compresor general de estudio de manejo sencillo e inmediato para nivelar pistas rápido.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'amount', label: 'Compresión', min: 0, max: 1, step: 0.02, defaultValue: 0.45, unit: '%' },
      { key: 'speed', label: 'Respuesta (Rápido/Lento)', min: 0, max: 1, step: 0.05, defaultValue: 0.35, unit: '' },
      { key: 'makeupDb', label: 'Ganancia', min: -6, max: 12, step: 0.5, defaultValue: 1.5, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'studio-compressor',
    name: 'Compresor VCA Avanzado',
    category: 'dynamics',
    description: 'Compresor de estudio completo con Attack, Release, Ratio, Threshold, Knee, SC HPF y Makeup.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdDb', label: 'Threshold', min: -40, max: 0, step: 0.5, defaultValue: -14, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', min: 1.2, max: 20, step: 0.2, defaultValue: 4.0, unit: ':1' },
      { key: 'attackMs', label: 'Attack', min: 0.2, max: 80, step: 0.5, defaultValue: 8, unit: 'ms' },
      { key: 'releaseMs', label: 'Release', min: 15, max: 1200, step: 5, defaultValue: 140, unit: 'ms' },
      { key: 'kneeDb', label: 'Knee', min: 0, max: 18, step: 0.5, defaultValue: 4, unit: 'dB' },
      { key: 'makeupDb', label: 'Makeup Gain', min: -6, max: 18, step: 0.5, defaultValue: 3, unit: 'dB' },
      { key: 'sidechainHpfHz', label: 'SC HPF', min: 20, max: 250, step: 5, defaultValue: 40, unit: 'Hz' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dbx-160',
    name: 'dbx 160 (1976)',
    category: 'dynamics',
    description: 'Compresor VCA con detección RMS y codo duro. Threshold, relación (40 = infinito) y salida, como el original.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdDb', label: 'Threshold', min: -30, max: 20, step: 0.5, defaultValue: -10, unit: 'dB' },
      { key: 'ratio', label: 'Compression', min: 1, max: 40, step: 0.5, defaultValue: 4, unit: ':1' },
      { key: 'outputDb', label: 'Output Gain', min: -20, max: 20, step: 0.5, defaultValue: 3, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'shure-level-loc',
    name: 'Shure Level-Loc M62 (1968)',
    category: 'dynamics',
    description: 'Nivelador de relación muy alta con tres distancias. Como en la versión de Black Lion, admite empujar la entrada hasta saturar y mezclar en paralelo.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'inputDb', label: 'Input Level', min: -12, max: 42, step: 0.5, defaultValue: 6, unit: 'dB' },
      { key: 'distance', label: 'Distancia', min: 0, max: 2, step: 1, defaultValue: 1, unit: '', valueLabels: ['6" o menos', '12"', '18" o más'] },
      { key: 'voicing', label: 'Voz', min: 0, max: 1, step: 1, defaultValue: 0, unit: '', valueLabels: ['Fábrica', 'Vintage'] },
      { key: 'outputDb', label: 'Salida', min: -24, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'valley-dynamite',
    name: 'Valley People Dyna-mite (1981)',
    category: 'dynamics',
    description: 'Limitador, de-esser, expansor y compuerta con detector Average, Peak o Gate.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'mode', label: 'Modo', min: 0, max: 1, step: 1, defaultValue: 0, unit: '', valueLabels: ['Limit', 'Expand'] },
      { key: 'detector', label: 'Detector', min: 0, max: 2, step: 1, defaultValue: 1, unit: '', valueLabels: ['Average', 'Peak', 'Gate'] },
      { key: 'source', label: 'Fuente', min: 0, max: 1, step: 1, defaultValue: 0, unit: '', valueLabels: ['Interna', 'De-ess / FM'] },
      { key: 'thresholdDb', label: 'Threshold', min: -40, max: 12, step: 0.5, defaultValue: -12, unit: 'dB' },
      { key: 'releaseSec', label: 'Release', min: 0.05, max: 5, step: 0.05, defaultValue: 0.25, unit: 's' },
      { key: 'rangeDb', label: 'Range', min: 0, max: 60, step: 1, defaultValue: 60, unit: 'dB' },
      { key: 'outputDb', label: 'Output', min: -15, max: 15, step: 0.5, defaultValue: -6, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dbx-166',
    name: 'dbx 166',
    category: 'dynamics',
    description: 'Compresor/limitador estéreo con detección RMS, OverEasy, compuerta de 40 dB y PeakStop.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdDb', label: 'Threshold', min: -40, max: 20, step: 0.5, defaultValue: -8, unit: 'dB' },
      { key: 'ratio', label: 'Compression', min: 1, max: 40, step: 0.5, defaultValue: 3, unit: ':1' },
      { key: 'outputDb', label: 'Output Gain', min: -20, max: 20, step: 0.5, defaultValue: 2, unit: 'dB' },
      { key: 'overEasy', label: 'Codo', min: 0, max: 1, step: 1, defaultValue: 1, unit: '', valueLabels: ['Duro', 'OverEasy'] },
      { key: 'gateDb', label: 'Gate (-60 = off)', min: -60, max: -10, step: 1, defaultValue: -60, unit: 'dB' },
      { key: 'gateRate', label: 'Gate Rate', min: 0, max: 1, step: 1, defaultValue: 0, unit: '', valueLabels: ['Rápida', 'Lenta'] },
      { key: 'peakStopDb', label: 'PeakStop', min: 0, max: 22, step: 0.5, defaultValue: 22, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'mxr-dual-limiter',
    name: 'MXR Dual Limiter 136',
    category: 'dynamics',
    description: 'Limitador de dos canales por PWM: 4:1 o infinito, hasta 24 dB. Input fija desde dónde limita y Output el nivel máximo.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'inputMarkDb', label: 'Input (umbral)', min: -30, max: 10, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'outputMarkDb', label: 'Output', min: -30, max: 10, step: 0.5, defaultValue: 4, unit: 'dB' },
      { key: 'attackMs', label: 'Attack', min: 0.5, max: 50, step: 0.5, defaultValue: 5, unit: 'ms' },
      { key: 'releaseMs', label: 'Release', min: 100, max: 5000, step: 100, defaultValue: 500, unit: 'ms' },
      { key: 'ratio', label: 'Relación', min: 0, max: 1, step: 1, defaultValue: 0, unit: '', valueLabels: ['4:1', 'Infinito:1'] },
      { key: 'link', label: 'Canales', min: 0, max: 1, step: 1, defaultValue: 0, unit: '', valueLabels: ['Stereo Link', 'Dual Mono'] },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'be-cle-500',
    name: 'Broadcast Electronics CLE-500',
    category: 'dynamics',
    description: 'Compresor, limitador y expansor de radio de tres controles.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'inputDb', label: 'Input Level', min: -20, max: 30, step: 0.5, defaultValue: 6, unit: 'dB' },
      { key: 'tightness', label: 'Promedio / Picos', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
      { key: 'outputDb', label: 'Output Level', min: -18, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'boss-cs3',
    name: 'BOSS CS-3 Compression Sustainer (1986)',
    category: 'dynamics',
    description: 'Pedal compresor con controles dedicados de Attack, Sustain, Tone y Level.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'sustain', label: 'Sustain', min: 0.05, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
      { key: 'attack', label: 'Attack', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
      { key: 'tone', label: 'Tone', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'levelDb', label: 'Level', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dod-fx84-milk-box',
    name: 'DOD FX84 Milk Box Compressor (90s)',
    category: 'dynamics',
    description: 'Pedal compresor con carácter cremoso, expansor de agudos (Hi Exp) y pegada en graves.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'comp', label: 'Compression', min: 0.05, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'hiExp', label: 'Hi Exp', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
      { key: 'low', label: 'Low (Cream)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
      { key: 'levelDb', label: 'Level', min: -12, max: 12, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'opto-compressor',
    name: 'Compresor Óptico LA-Style',
    category: 'dynamics',
    description: 'Compresión musical dependiente de RMS con ataque suave y recuperación natural.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdDb', label: 'Umbral', min: -28, max: 6, step: 0.5, defaultValue: -10, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', min: 1.5, max: 10, step: 0.5, defaultValue: 4, unit: ':1' },
      { key: 'attackMs', label: 'Ataque', min: 5, max: 80, step: 1, defaultValue: 16, unit: 'ms' },
      { key: 'releaseMs', label: 'Release', min: 40, max: 450, step: 10, defaultValue: 160, unit: 'ms' },
      { key: 'makeupDb', label: 'Makeup', min: -6, max: 12, step: 0.5, defaultValue: 2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'soft-limiter',
    name: 'Limitador Analógico Suave',
    category: 'dynamics',
    description: 'Control de picos suave con lookahead opcional para proteger buses o Master.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdMult', label: 'Umbral', min: 0.8, max: 4.0, step: 0.1, defaultValue: 2.2, unit: '×VU' },
      { key: 'drive', label: 'Empuje', min: 0.5, max: 2.5, step: 0.05, defaultValue: 1.0, unit: '×' },
      { key: 'lookaheadMs', label: 'Lookahead', min: 0, max: 5, step: 0.5, defaultValue: 0, unit: 'ms' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'brickwall-limiter',
    name: 'Limitador Brickwall de Estudio',
    category: 'dynamics',
    description: 'Techo de pico estricto con lookahead de 2 ms para masterización y protección final.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 96,
    params: [
      { key: 'ceilingDb', label: 'Techo', min: -12, max: 0, step: 0.5, defaultValue: -1.0, unit: 'dB' },
      { key: 'gainDb', label: 'Empuje', min: 0, max: 18, step: 0.5, defaultValue: 3.0, unit: 'dB' },
      { key: 'releaseMs', label: 'Release', min: 10, max: 400, step: 5, defaultValue: 80, unit: 'ms' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'noise-gate',
    name: 'Puerta de Ruido (Noise Gate)',
    category: 'dynamics',
    description: 'Atenúa soplido o fugas debajo del umbral con histéresis, Hold y rango configurable.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdDb', label: 'Threshold', min: -60, max: -6, step: 1, defaultValue: -28, unit: 'dB' },
      { key: 'attackMs', label: 'Attack', min: 0.5, max: 30, step: 0.5, defaultValue: 3, unit: 'ms' },
      { key: 'holdMs', label: 'Hold', min: 10, max: 400, step: 5, defaultValue: 60, unit: 'ms' },
      { key: 'releaseMs', label: 'Release', min: 20, max: 800, step: 10, defaultValue: 160, unit: 'ms' },
      { key: 'rangeDb', label: 'Atenuación', min: -60, max: 0, step: 1, defaultValue: -36, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'dynamic-expander',
    name: 'Expansor Dinámico',
    category: 'dynamics',
    description: 'Expande el rango dinámico debajo del umbral sin corte abrupto.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'thresholdDb', label: 'Threshold', min: -50, max: -6, step: 1, defaultValue: -24, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', min: 1.2, max: 6.0, step: 0.2, defaultValue: 2.2, unit: ':1' },
      { key: 'attackMs', label: 'Attack', min: 1, max: 40, step: 0.5, defaultValue: 6, unit: 'ms' },
      { key: 'releaseMs', label: 'Release', min: 30, max: 600, step: 10, defaultValue: 150, unit: 'ms' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  // ─── PROCESADORES ESTÉREO E IMAGEN ESPACIAL (SOLO MASTER) ─────────────────
  {
    type: 'stereo-imager',
    name: 'Procesador Estéreo M/S',
    category: 'spatial',
    description: 'Control Mid/Side de amplitud estéreo, balance L/R y centrado mono de subgraves.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'width', label: 'Amplitud M/S', min: 0, max: 2.0, step: 0.05, defaultValue: 1.25, unit: '×' },
      { key: 'balance', label: 'Balance L/R', min: -1, max: 1, step: 0.05, defaultValue: 0, unit: '' },
      { key: 'bassMonoHz', label: 'Mono < Hz', min: 20, max: 250, step: 5, defaultValue: 90, unit: 'Hz' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  {
    type: 'haas-spatializer',
    name: 'Espacializador Haas / Profundidad',
    category: 'spatial',
    description: 'Ensanchamiento psicoacústico con retardo Haas, realce lateral y crossfeed natural.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'delayMs', label: 'Retardo Haas', min: 0.4, max: 22, step: 0.2, defaultValue: 6.5, unit: 'ms' },
      { key: 'sideBoostDb', label: 'Realce Lateral', min: -6, max: 6, step: 0.5, defaultValue: 1.5, unit: 'dB' },
      { key: 'crossfeed', label: 'Crossfeed', min: 0, max: 0.6, step: 0.02, defaultValue: 0.2, unit: '%' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.8, unit: '%' },
    ],
  },
];

/**
 * Hidden backward-compatibility descriptor lookup for sessions/tests referencing
 * pre-CASE 1.0 generic processor IDs. Never listed in active UI catalogs.
 */
export const LEGACY_HIDDEN_DESCRIPTORS: Record<string, UniversalProcessorDescriptor> = {
  'tape-saturator': {
    type: 'tape-saturator',
    name: 'Saturador Armónico Válvula/Cinta (Legacy)',
    category: 'saturation',
    description: 'Compatibilidad heredada reemplazada por CASE Reel Tape Machines.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'drive', label: 'Saturación', min: 0.5, max: 6.0, step: 0.1, defaultValue: 2.2, unit: '×' },
      { key: 'biasColor', label: 'Asimetría', min: -1, max: 1, step: 0.05, defaultValue: 0.25, unit: '' },
      { key: 'outputDb', label: 'Nivel Salida', min: -12, max: 6, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  'tube-overdrive': {
    type: 'tube-overdrive',
    name: 'Overdrive de Válvula (Legacy)',
    category: 'saturation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'drive', label: 'Overdrive', min: 1, max: 15, step: 0.25, defaultValue: 4.5, unit: '×' },
      { key: 'warmth', label: 'Calidez Par', min: 0, max: 1, step: 0.05, defaultValue: 0.65, unit: '' },
      { key: 'toneHz', label: 'Tono LP', min: 1200, max: 8500, step: 100, defaultValue: 4200, unit: 'Hz' },
      { key: 'outputDb', label: 'Nivel Salida', min: -12, max: 6, step: 0.5, defaultValue: 0, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  'analog-distortion': {
    type: 'analog-distortion',
    name: 'Distorsión Analógica (Legacy)',
    category: 'saturation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'drive', label: 'Distorsión', min: 1, max: 25, step: 0.5, defaultValue: 7.5, unit: '×' },
      { key: 'toneHz', label: 'Filtro Tono', min: 900, max: 7500, step: 100, defaultValue: 3400, unit: 'Hz' },
      { key: 'outputDb', label: 'Nivel Salida', min: -18, max: 6, step: 0.5, defaultValue: -1.5, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  'vintage-fuzz': {
    type: 'vintage-fuzz',
    name: 'Fuzz Vintage (Legacy)',
    category: 'saturation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'fuzz', label: 'Fuzz', min: 1, max: 40, step: 0.5, defaultValue: 14, unit: '×' },
      { key: 'bias', label: 'Bias Transistor', min: -0.8, max: 0.8, step: 0.05, defaultValue: 0.25, unit: '' },
      { key: 'toneHz', label: 'Tono LP', min: 800, max: 6500, step: 100, defaultValue: 2600, unit: 'Hz' },
      { key: 'outputDb', label: 'Nivel Salida', min: -18, max: 6, step: 0.5, defaultValue: -2, unit: 'dB' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  'mono-chorus': {
    type: 'mono-chorus',
    name: 'Chorus Analógico (Legacy Mono)',
    category: 'modulation',
    description: 'Compatibilidad heredada.',
    stereoCapable: false,
    channelCompatibility: 'mono-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Velocidad', min: 0.15, max: 4.5, step: 0.05, defaultValue: 0.85, unit: 'Hz' },
      { key: 'depthMs', label: 'Profundidad', min: 0.5, max: 7.0, step: 0.2, defaultValue: 2.8, unit: 'ms' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  'stereo-chorus': {
    type: 'stereo-chorus',
    name: 'Chorus Estéreo (Legacy)',
    category: 'modulation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Velocidad', min: 0.15, max: 4.5, step: 0.05, defaultValue: 0.85, unit: 'Hz' },
      { key: 'depthMs', label: 'Profundidad', min: 0.5, max: 7.0, step: 0.2, defaultValue: 2.8, unit: 'ms' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  'analog-flanger': {
    type: 'analog-flanger',
    name: 'Flanger Analógico (Legacy)',
    category: 'modulation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Velocidad', min: 0.05, max: 3.0, step: 0.05, defaultValue: 0.35, unit: 'Hz' },
      { key: 'depthMs', label: 'Profundidad', min: 0.3, max: 4.5, step: 0.1, defaultValue: 2.1, unit: 'ms' },
      { key: 'manualMs', label: 'Manual', min: 0.5, max: 5.0, step: 0.1, defaultValue: 1.4, unit: 'ms' },
      { key: 'feedback', label: 'Resonancia FB', min: -0.85, max: 0.85, step: 0.05, defaultValue: 0.55, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.6, unit: '%' },
    ],
  },
  'optical-phaser': {
    type: 'optical-phaser',
    name: 'Phaser Óptico (Legacy)',
    category: 'modulation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Velocidad', min: 0.08, max: 5.0, step: 0.05, defaultValue: 0.45, unit: 'Hz' },
      { key: 'depth', label: 'Profundidad', min: 0.1, max: 1.0, step: 0.02, defaultValue: 0.75, unit: '%' },
      { key: 'centerHz', label: 'Centro Freq', min: 220, max: 2400, step: 20, defaultValue: 780, unit: 'Hz' },
      { key: 'feedback', label: 'Feedback', min: -0.75, max: 0.75, step: 0.05, defaultValue: 0.45, unit: '' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
    ],
  },
  'mono-tremolo': {
    type: 'mono-tremolo',
    name: 'Tremolo & Vibrato (Legacy Mono)',
    category: 'modulation',
    description: 'Compatibilidad heredada.',
    stereoCapable: false,
    channelCompatibility: 'mono-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Velocidad', min: 0.5, max: 12, step: 0.1, defaultValue: 4.2, unit: 'Hz' },
      { key: 'tremDepth', label: 'Tremolo', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'vibDepthMs', label: 'Vibrato', min: 0, max: 3.5, step: 0.1, defaultValue: 0.4, unit: 'ms' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  'tremolo-vibrato': {
    type: 'tremolo-vibrato',
    name: 'Tremolo & Vibrato (Legacy Estéreo)',
    category: 'modulation',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'rateHz', label: 'Velocidad', min: 0.5, max: 12, step: 0.1, defaultValue: 4.2, unit: 'Hz' },
      { key: 'tremDepth', label: 'Tremolo', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
      { key: 'vibDepthMs', label: 'Vibrato', min: 0, max: 3.5, step: 0.1, defaultValue: 0.4, unit: 'ms' },
      { key: 'stereoPhase', label: 'Fase L/R', min: 0, max: 180, step: 15, defaultValue: 90, unit: '°' },
      { key: 'mix', label: 'Mezcla', min: 0, max: 1, step: 0.02, defaultValue: 1, unit: '%' },
    ],
  },
  'bbd-delay': {
    type: 'bbd-delay',
    name: 'Delay BBD (Legacy)',
    category: 'time',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'timeMs', label: 'Tiempo', min: 20, max: 750, step: 5, defaultValue: 240, unit: 'ms' },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.85, step: 0.02, defaultValue: 0.42, unit: '%' },
      { key: 'toneHz', label: 'Tono LP', min: 600, max: 8000, step: 100, defaultValue: 2800, unit: 'Hz' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
    ],
  },
  'digital-pingpong-delay': {
    type: 'digital-pingpong-delay',
    name: 'Delay Ping-Pong Estéreo (Legacy)',
    category: 'time',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'timeMs', label: 'Tiempo', min: 30, max: 900, step: 5, defaultValue: 320, unit: 'ms' },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.88, step: 0.02, defaultValue: 0.48, unit: '%' },
      { key: 'toneHz', label: 'Tono LP', min: 800, max: 10000, step: 100, defaultValue: 4800, unit: 'Hz' },
      { key: 'spread', label: 'Apertura', min: 0, max: 1, step: 0.05, defaultValue: 0.85, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.45, unit: '%' },
    ],
  },
  'reverse-delay': {
    type: 'reverse-delay',
    name: 'Reverse Delay (Legacy)',
    category: 'time',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 0,
    params: [
      { key: 'windowMs', label: 'Ventana', min: 80, max: 850, step: 10, defaultValue: 360, unit: 'ms' },
      { key: 'feedback', label: 'Feedback', min: 0, max: 0.82, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'toneHz', label: 'Tono LP', min: 900, max: 9000, step: 100, defaultValue: 4200, unit: 'Hz' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
  'spring-reverb': {
    type: 'spring-reverb',
    name: 'Reverb de Muelles (Legacy)',
    category: 'time',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'decay', label: 'Cola', min: 0.15, max: 0.92, step: 0.02, defaultValue: 0.62, unit: '%' },
      { key: 'damping', label: 'Amortiguación', min: 0.1, max: 0.9, step: 0.02, defaultValue: 0.45, unit: '%' },
      { key: 'width', label: 'Amplitud Estéreo', min: 0, max: 1, step: 0.05, defaultValue: 0.85, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.65, unit: '%' },
    ],
  },
  'studio-plate-reverb': {
    type: 'studio-plate-reverb',
    name: 'Reverb de Placa (Legacy)',
    category: 'time',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'decay', label: 'Cola', min: 0.2, max: 0.95, step: 0.02, defaultValue: 0.72, unit: '%' },
      { key: 'predelayMs', label: 'Pre-Delay', min: 0, max: 90, step: 2, defaultValue: 18, unit: 'ms' },
      { key: 'damping', label: 'Amortiguación', min: 0.1, max: 0.9, step: 0.02, defaultValue: 0.35, unit: '%' },
      { key: 'width', label: 'Amplitud Estéreo', min: 0, max: 1, step: 0.05, defaultValue: 0.9, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.5, unit: '%' },
    ],
  },
  'reverse-reverb': {
    type: 'reverse-reverb',
    name: 'Reverse Reverb (Legacy)',
    category: 'time',
    description: 'Compatibilidad heredada.',
    stereoCapable: true,
    channelCompatibility: 'stereo-only',
    defaultLatencySamples: 0,
    params: [
      { key: 'sizeMs', label: 'Duración', min: 120, max: 850, step: 10, defaultValue: 420, unit: 'ms' },
      { key: 'damping', label: 'Amortiguación', min: 0.1, max: 0.85, step: 0.02, defaultValue: 0.32, unit: '%' },
      { key: 'diffusion', label: 'Difusión', min: 0.2, max: 0.9, step: 0.05, defaultValue: 0.7, unit: '%' },
      { key: 'width', label: 'Amplitud Estéreo', min: 0, max: 1, step: 0.05, defaultValue: 0.9, unit: '%' },
      { key: 'mix', label: 'Mezcla (Wet)', min: 0, max: 1, step: 0.02, defaultValue: 0.55, unit: '%' },
    ],
  },
};

export function getRegisteredUniversalCatalog(): readonly UniversalProcessorDescriptor[] {
  return universalProcessorRegistry.listDescriptors();
}

export function getProcessorDescriptor(
  type: UniversalProcessorType
): UniversalProcessorDescriptor {
  if (universalProcessorRegistry.has(type)) {
    return universalProcessorRegistry.getDescriptor(type);
  }
  return (
    UNIVERSAL_PROCESSOR_CATALOG.find((p) => p.type === type) ??
    LEGACY_HIDDEN_DESCRIPTORS[type] ??
    UNIVERSAL_PROCESSOR_CATALOG[0]
  );
}

export function isProcessorCompatibleWithFormat(
  typeOrDescriptor: UniversalProcessorType | UniversalProcessorDescriptor,
  format: 'mono' | 'stereo'
): boolean {
  const desc =
    typeof typeOrDescriptor === 'string'
      ? getProcessorDescriptor(typeOrDescriptor)
      : typeOrDescriptor;
  const compat =
    desc.channelCompatibility ?? (desc.stereoCapable ? 'mono-and-stereo' : 'mono-only');
  if (format === 'mono') {
    return compat === 'mono-and-stereo' || compat === 'mono-only';
  }
  return compat === 'mono-and-stereo' || compat === 'stereo-only';
}

export function getCompatibleCatalogForFormat(
  format: 'mono' | 'stereo'
): UniversalProcessorDescriptor[] {
  return getRegisteredUniversalCatalog().filter((desc) =>
    isProcessorCompatibleWithFormat(desc, format)
  );
}

export function getMonoInsertCatalog(): UniversalProcessorDescriptor[] {
  return getCompatibleCatalogForFormat('mono');
}

export function getStereoMasterCatalog(): UniversalProcessorDescriptor[] {
  return getCompatibleCatalogForFormat('stereo');
}

export function getDefaultParamsForProcessor(
  type: UniversalProcessorType
): Record<string, number> {
  if (universalProcessorRegistry.has(type)) {
    return universalProcessorRegistry.getDefaultParams(type);
  }
  const desc = getProcessorDescriptor(type);
  const out: Record<string, number> = {};
  for (let i = 0; i < desc.params.length; i++) {
    out[desc.params[i].key] = desc.params[i].defaultValue;
  }
  return out;
}

export function getDefaultParamsForRoute(
  type: UniversalProcessorType,
  routeKind: 'insert' | 'parallel-fx'
): Record<string, number> {
  const params = getDefaultParamsForProcessor(type);
  if (routeKind === 'parallel-fx' && 'mix' in params) {
    params.mix = 1.0;
  }
  return params;
}
