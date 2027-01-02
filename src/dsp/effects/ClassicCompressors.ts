import { BiquadFilter } from '../filters/BiquadFilter';
import { NOMINAL_0VU_INTERNAL } from '../preamps/ChannelPreamp';
import type { StereoSamplePair } from './ProcessorRegistry';

/**
 * Compresores con base en equipos reales. En los tres, 0 dB = 0 VU (seno de pico 0,1) y el
 * detector es uno solo para L y R (enlace estéreo); en un canal mono L y R son la misma señal.
 */

const dbToLin = (db: number) => Math.pow(10, db / 20);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const peakDb = (amp: number) => 20 * Math.log10(Math.max(amp, 1e-8) / NOMINAL_0VU_INTERNAL);
const coeff = (seconds: number, sampleRate: number) => 1 - Math.exp(-1 / (seconds * sampleRate));

export interface Dbx160Params {
  thresholdDb: number;
  /** 1..40; 40 equivale a infinito. */
  ratio: number;
  outputDb: number;
}

/**
 * dbx 160 (1976): VCA, detección RMS real, feed-forward y codo duro. El equipo no tiene controles
 * de ataque ni de release: salen del integrador RMS. Con una constante de 36 ms sobre la potencia,
 * la caída es de 120 dB/s, como en la especificación, y el ataque se acorta cuanto más fuerte es el golpe.
 */
export class Dbx160Dsp {
  private meanSquare = 0;
  private readonly k: number;

  constructor(sampleRate: number) {
    this.k = coeff(0.036, sampleRate);
  }

  public reset(): void {
    this.meanSquare = 0;
  }

  public process(inL: number, inR: number, p: Dbx160Params, out: StereoSamplePair): void {
    this.meanSquare += ((inL * inL + inR * inR) * 0.5 - this.meanSquare) * this.k;
    // Potencia respecto de la de un seno de 0 VU.
    const ref = (NOMINAL_0VU_INTERNAL * NOMINAL_0VU_INTERNAL) / 2;
    const levelDb = 10 * Math.log10(Math.max(this.meanSquare, 1e-16) / ref);
    const slope = p.ratio >= 40 ? 1 : 1 - 1 / Math.max(1, p.ratio);
    const reduction = Math.max(0, levelDb - p.thresholdDb) * slope;
    const gain = dbToLin(p.outputDb - reduction);
    out.left = inL * gain;
    out.right = inR * gain;
  }
}

export interface LevelLocParams {
  inputDb: number;
  /** 0 = 6", 1 = 12", 2 = 18": cada paso baja el umbral 6 dB. */
  distance: number;
  outputDb: number;
  /** 0 = Fábrica (respuesta de la hoja de Shure), 1 = Vintage. */
  voicing: number;
}

/**
 * Shure Level-Loc, modelo basado en el circuito del M62V, con el margen de entrada de la versión
 * de Black Lion (la mezcla en paralelo la aplica el efecto).
 *  - Control por realimentación: el rectificador mira la señal ya atenuada y carga un capacitor.
 *  - Atenuador a FET: agrega segundo armónico, más cuanto más está atenuando.
 *  - Etapas a transistor: recorte suave y asimétrico.
 *  - Transformadores de entrada y salida: saturan primero los graves (el de entrada va antes del
 *    control de nivel) y, junto con los acoples, recortan los subgraves.
 * De la hoja de Shure: salida casi constante hasta 40 dB, ataque de 500 µs y recuperación de
 * 700 ms (hasta 2 dB del valor final, para 20 dB), tres distancias a 6 dB y hasta 3 % de distorsión.
 * El umbral absoluto y la forma de la distorsión son aproximaciones: no se midió contra un equipo.
 * "Vintage" es una ecualización elegida por sonido (realce en 100 Hz y agudos más suaves),
 * que se aparta de la hoja y tampoco sale de una medición.
 */
export class LevelLocDsp {
  private reduction = 0;
  private hpInL = 0;
  private hpOutL = 0;
  private hpInR = 0;
  private hpOutR = 0;
  private readonly inputIron: Transformer[];
  private readonly outputIron: Transformer[];
  private readonly bass: BiquadFilter[];
  private readonly treble: BiquadFilter[];
  private readonly attack: number;
  private readonly release: number;
  private readonly highPass: number;

  constructor(sampleRate: number) {
    const settle = Math.log(20 / 2);
    // El rectificador solo carga cerca de los picos: con un tono, la constante tiene que ser
    // la mitad para cumplir los 500 µs.
    this.attack = coeff(0.00025 / settle, sampleRate);
    this.release = coeff(0.7 / settle, sampleRate);
    this.highPass = Math.exp((-2 * Math.PI * 30) / sampleRate);
    const iron = 1 - Math.exp((-2 * Math.PI * 120) / sampleRate);
    this.inputIron = [new Transformer(4, iron), new Transformer(4, iron)];
    this.outputIron = [new Transformer(3.5, iron), new Transformer(3.5, iron)];
    this.bass = [new BiquadFilter(sampleRate), new BiquadFilter(sampleRate)];
    this.treble = [new BiquadFilter(sampleRate), new BiquadFilter(sampleRate)];
    for (const f of this.bass) f.setParameters('peaking', 100, 0.9, 1.5, true);
    // Una repisa de -4 dB centrada en 10 kHz deja -2 dB ahí.
    for (const f of this.treble) f.setParameters('highshelf', 10000, 0.707, -4, true);
  }

  public reset(): void {
    this.reduction = 0;
    this.hpInL = 0;
    this.hpOutL = 0;
    this.hpInR = 0;
    this.hpOutR = 0;
    for (const iron of [...this.inputIron, ...this.outputIron]) iron.reset();
    for (const f of [...this.bass, ...this.treble]) f.resetState();
  }

  public process(inL: number, inR: number, p: LevelLocParams, out: StereoSamplePair): void {
    const drive = dbToLin(p.inputDb);
    const attenuation = dbToLin(-this.reduction);
    // Señal después del FET, que es la que miran el rectificador y las etapas siguientes.
    const l = this.inputIron[0].process(inL) * drive * attenuation;
    const r = this.inputIron[1].process(inR) * drive * attenuation;

    const threshold = -12 - 6 * Math.round(clamp(p.distance, 0, 2));
    const excess = peakDb(Math.max(Math.abs(l), Math.abs(r))) - threshold;
    if (excess > 0) this.reduction = Math.min(40, this.reduction + excess * this.attack);
    this.reduction -= this.reduction * this.release;

    const bend = (0.04 * (this.reduction / 40)) / NOMINAL_0VU_INTERNAL;
    const gain = dbToLin(12);
    const yl = transistorStage((l + bend * l * l) * gain);
    const yr = transistorStage((r + bend * r * r) * gain);
    // El pasa-altos además quita la continua que deja la asimetría.
    this.hpOutL = this.highPass * (this.hpOutL + yl - this.hpInL);
    this.hpOutR = this.highPass * (this.hpOutR + yr - this.hpInR);
    this.hpInL = yl;
    this.hpInR = yr;

    const trim = dbToLin(p.outputDb);
    let outL = this.outputIron[0].process(this.hpOutL);
    let outR = this.outputIron[1].process(this.hpOutR);
    // Los filtros corren siempre para que cambiar de opción no haga clic.
    const vintageL = this.treble[0].processSample(this.bass[0].processSample(outL));
    const vintageR = this.treble[1].processSample(this.bass[1].processSample(outR));
    if (Math.round(p.voicing) === 1) {
      outL = vintageL;
      outR = vintageR;
    }
    out.left = outL * trim;
    out.right = outR * trim;
  }
}

/**
 * El núcleo se satura según el flujo, que crece cuando baja la frecuencia: solo se satura la
 * parte grave (bajo 120 Hz) y el resto pasa limpio. No hay datos del transformador original.
 */
class Transformer {
  private low = 0;
  private readonly ceiling: number;

  constructor(
    ceiling: number,
    private readonly k: number
  ) {
    this.ceiling = NOMINAL_0VU_INTERNAL * ceiling;
  }

  public reset(): void {
    this.low = 0;
  }

  public process(x: number): number {
    this.low += (x - this.low) * this.k;
    return x - this.low + this.ceiling * Math.tanh(this.low / this.ceiling);
  }
}

/** Recorte suave con un techo distinto para cada semiciclo. */
function transistorStage(x: number): number {
  const ceiling = NOMINAL_0VU_INTERNAL * (x >= 0 ? 3.2 : 2.6);
  return ceiling * Math.tanh(x / ceiling);
}

export interface DynaMiteParams {
  /** 0 = Limit, 1 = Expand. */
  mode: number;
  /** 0 = Average, 1 = Peak, 2 = Gate. */
  detector: number;
  /** 0 = interno, 1 = de-ess / FM (agudos realzados en el detector). */
  source: number;
  thresholdDb: number;
  /** Segundos que tarda en recuperar 20 dB. */
  releaseSec: number;
  rangeDb: number;
  outputDb: number;
}

/**
 * Valley People Dyna-mite (modelo 430, hacia 1981). Modos, detectores, relaciones y rangos según el
 * manual: Limit ∞:1 (en Gate, limitación negativa 1:-20), Expand 1:2 (en Gate, 1:20), ataque de
 * unos 50 µs en Peak y Gate y más lento en Average. La curva de de-ess es una aproximación y no
 * se ofrece la entrada externa, que acá no existe.
 */
export class DynaMiteDsp {
  private average = 0;
  private reduction = 0;
  private lowL = 0;
  private lowR = 0;
  private readonly fast: number;
  private readonly slow: number;
  private readonly low: number;

  constructor(private readonly sampleRate: number) {
    this.fast = coeff(0.00005, sampleRate);
    this.slow = coeff(0.008, sampleRate);
    this.low = 1 - Math.exp((-2 * Math.PI * 5000) / sampleRate);
  }

  public reset(): void {
    this.average = 0;
    this.reduction = 0;
    this.lowL = 0;
    this.lowR = 0;
  }

  public process(inL: number, inR: number, p: DynaMiteParams, out: StereoSamplePair): void {
    let l = inL;
    let r = inR;
    if (Math.round(p.source) === 1) {
      this.lowL += (inL - this.lowL) * this.low;
      this.lowR += (inR - this.lowR) * this.low;
      l = inL + 3 * (inL - this.lowL);
      r = inR + 3 * (inR - this.lowR);
    }
    const detector = Math.round(p.detector);
    const expand = Math.round(p.mode) === 1;
    let level = Math.max(Math.abs(l), Math.abs(r));
    if (detector === 0) {
      this.average += (level - this.average) * this.slow;
      // Un seno promedia 2/π de su pico.
      level = this.average * (Math.PI / 2);
    }
    const levelDb = peakDb(level);
    const over = levelDb - p.thresholdDb;
    let target = expand
      ? Math.max(0, -over) * (detector === 2 ? 19 : 1)
      : Math.max(0, over) * (detector === 2 ? 21 : 1);
    target = Math.min(target, p.rangeDb);

    const step = 20 / (Math.max(0.05, p.releaseSec) * this.sampleRate);
    const attack = detector === 0 ? this.slow : this.fast;
    // En Limit ataca al aumentar la reducción; en Expand, al abrirse.
    const attacking = expand ? target < this.reduction : target > this.reduction;
    if (attacking) this.reduction += (target - this.reduction) * attack;
    else if (expand) this.reduction = Math.min(target, this.reduction + step);
    else this.reduction = Math.max(target, this.reduction - step);

    // En Limit la ganancia de compensación sigue al umbral, como en el equipo.
    const makeup = expand ? 0 : clamp(-p.thresholdDb, -12, 30);
    const gain = dbToLin(makeup + p.outputDb - this.reduction);
    out.left = inL * gain;
    out.right = inR * gain;
  }
}

export interface Dbx166Params {
  thresholdDb: number;
  /** 1..40; 40 equivale a infinito. */
  ratio: number;
  outputDb: number;
  /** 0 = codo duro, 1 = OverEasy. */
  overEasy: number;
  /** En el mínimo (-60) la compuerta queda apagada. */
  gateDb: number;
  /** 0 = rápida, 1 = lenta. */
  gateRate: number;
  peakStopDb: number;
}

/**
 * dbx 166: compresor/limitador con compuerta, estéreo enlazado con detección RMS. Mismos tiempos
 * de integrador que el 160, OverEasy, compuerta fija de 40 dB y PeakStop como última etapa.
 * El ancho del codo OverEasy y los tiempos de la compuerta al cerrar son aproximaciones.
 */
export class Dbx166Dsp {
  private meanSquare = 0;
  private gate = 0;
  private readonly k: number;
  private readonly gateOpen: number;

  constructor(private readonly sampleRate: number) {
    this.k = coeff(0.036, sampleRate);
    this.gateOpen = coeff(0.0015, sampleRate);
  }

  public reset(): void {
    this.meanSquare = 0;
    this.gate = 0;
  }

  public process(inL: number, inR: number, p: Dbx166Params, out: StereoSamplePair): void {
    this.meanSquare += ((inL * inL + inR * inR) * 0.5 - this.meanSquare) * this.k;
    const ref = (NOMINAL_0VU_INTERNAL * NOMINAL_0VU_INTERNAL) / 2;
    const levelDb = 10 * Math.log10(Math.max(this.meanSquare, 1e-16) / ref);
    const slope = p.ratio >= 40 ? 1 : 1 - 1 / Math.max(1, p.ratio);
    const over = levelDb - p.thresholdDb;
    const knee = Math.round(p.overEasy) === 1 ? 10 : 0;
    const reduction =
      knee > 0 && Math.abs(over) < knee / 2
        ? (slope * (over + knee / 2) ** 2) / (2 * knee)
        : Math.max(0, over) * slope;

    const closed = p.gateDb > -60 && levelDb < p.gateDb ? 40 : 0;
    const close = (40 / (Math.round(p.gateRate) === 1 ? 2 : 0.25)) / this.sampleRate;
    if (closed < this.gate) this.gate += (closed - this.gate) * this.gateOpen;
    else this.gate = Math.min(closed, this.gate + close);

    const gain = dbToLin(p.outputDb - reduction - this.gate);
    const ceiling = NOMINAL_0VU_INTERNAL * dbToLin(p.peakStopDb);
    out.left = peakStop(inL * gain, ceiling);
    out.right = peakStop(inR * gain, ceiling);
  }
}

/** Transparente hasta 2 dB antes del techo; desde ahí redondea el pico. */
function peakStop(x: number, ceiling: number): number {
  const knee = ceiling * 0.8;
  const mag = Math.abs(x);
  if (mag <= knee) return x;
  return Math.sign(x) * (knee + (ceiling - knee) * Math.tanh((mag - knee) / (ceiling - knee)));
}

export interface MxrDualLimiterParams {
  inputDb: number;
  outputDb: number;
  attackMs: number;
  releaseMs: number;
  /** 0 = 4:1, 1 = infinito:1. */
  ratio: number;
  /** 0 = estéreo enlazado, 1 = dual mono. */
  link: number;
}

/**
 * MXR Dual Limiter 136: Input, Output, Attack y Release por canal, botón 4:1 / ∞:1 y enlace
 * estéreo o dual mono. Reduce por PWM, sin color propio. Los rangos de ataque y release y el
 * umbral fijo en 0 VU son aproximaciones.
 */
export class MxrDualLimiterDsp {
  private reductionL = 0;
  private reductionR = 0;

  constructor(private readonly sampleRate: number) {}

  public reset(): void {
    this.reductionL = 0;
    this.reductionR = 0;
  }

  public process(inL: number, inR: number, p: MxrDualLimiterParams, out: StereoSamplePair): void {
    const drive = dbToLin(p.inputDb);
    const l = inL * drive;
    const r = inR * drive;
    const slope = Math.round(p.ratio) === 1 ? 1 : 0.75;
    const linked = Math.round(p.link) === 0;
    const both = Math.max(Math.abs(l), Math.abs(r));
    const targetL = Math.max(0, peakDb(linked ? both : Math.abs(l))) * slope;
    const targetR = Math.max(0, peakDb(linked ? both : Math.abs(r))) * slope;
    const attack = coeff(p.attackMs / 1000, this.sampleRate);
    const release = coeff(p.releaseMs / 1000, this.sampleRate);
    this.reductionL += (targetL - this.reductionL) * (targetL > this.reductionL ? attack : release);
    this.reductionR += (targetR - this.reductionR) * (targetR > this.reductionR ? attack : release);
    out.left = l * dbToLin(p.outputDb - this.reductionL);
    out.right = r * dbToLin(p.outputDb - this.reductionR);
  }
}

export interface Cle500Params {
  inputDb: number;
  /** 0 = promedio (suelto), 1 = picos (apretado). */
  tightness: number;
  outputDb: number;
}

/**
 * Broadcast Electronics Spotmaster CLE-500 "Sound Britener". Del catálogo de 1974: tres controles
 * (entrada, salida y promedio/picos), hasta 15 dB de compresión y 20 dB de expansión. Umbrales,
 * relaciones y tiempos no figuran ahí y son aproximaciones.
 */
export class Cle500Dsp {
  private average = 0;
  private reduction = 0;
  private expansion = 0;
  private readonly averaging: number;
  private readonly peakAttack: number;
  private readonly averageAttack: number;
  private readonly release: number;
  private readonly expandRelease: number;

  constructor(sampleRate: number) {
    this.averaging = coeff(0.02, sampleRate);
    this.peakAttack = coeff(0.001, sampleRate);
    this.averageAttack = coeff(0.02, sampleRate);
    this.release = coeff(0.5, sampleRate);
    this.expandRelease = coeff(0.3, sampleRate);
  }

  public reset(): void {
    this.average = 0;
    this.reduction = 0;
    this.expansion = 0;
  }

  public process(inL: number, inR: number, p: Cle500Params, out: StereoSamplePair): void {
    const drive = dbToLin(p.inputDb);
    const l = inL * drive;
    const r = inR * drive;
    const peak = Math.max(Math.abs(l), Math.abs(r));
    this.average += (peak - this.average) * this.averaging;
    const tight = clamp(p.tightness, 0, 1);
    const level = peak * tight + this.average * (Math.PI / 2) * (1 - tight);
    const levelDb = peakDb(level);

    const target = clamp((levelDb + 10) * 0.9, 0, 15);
    const attack = this.averageAttack + (this.peakAttack - this.averageAttack) * tight;
    this.reduction += (target - this.reduction) * (target > this.reduction ? attack : this.release);

    // La expansión mira el promedio, para no abrir y cerrar dentro de cada ciclo.
    const below = clamp(-35 - peakDb(this.average * (Math.PI / 2)), 0, 20);
    this.expansion += (below - this.expansion) * (below < this.expansion ? attack : this.expandRelease);

    const gain = dbToLin(6 + p.outputDb - this.reduction - this.expansion);
    const ceiling = NOMINAL_0VU_INTERNAL * 4;
    out.left = peakStop(l * gain, ceiling);
    out.right = peakStop(r * gain, ceiling);
  }
}
