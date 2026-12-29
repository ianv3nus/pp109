import type { ProcessorParamSpec, StereoSamplePair } from '../../dsp/effects/ProcessorRegistry';

/** Versión del formato. Se sube solo si un cambio rompe paquetes existentes. */
export const EFFECT_PACK_API_VERSION = 1;

/** Dónde puede elegirse un efecto: slot mono de canal, envíos FX 1/2 o inserts estéreo del master. */
export type EffectPackSlot = 'channel' | 'send' | 'master-insert';

/** El DSP de un efecto extra. Corre en el hilo de audio: sin reservar memoria dentro de process. */
export interface PackEffectDsp {
  /** Recibe siempre todos los parámetros, ya acotados a su rango. */
  setParams(params: Readonly<Record<string, number>>): void;
  /** En un canal (mono) llega la misma muestra en inL e inR y se usa la salida izquierda. */
  process(inL: number, inR: number, out: StereoSamplePair): void;
  /** Vacía colas y filtros. */
  reset(): void;
  /** En un envío FX la salida tiene que ser solo la señal procesada. */
  setWetOnly?(wetOnly: boolean): void;
}

export interface PackEffect {
  /** Identificador estable `paquete:efecto`; queda guardado en las sesiones. */
  readonly type: string;
  readonly name: string;
  /** Nombre corto para el menú del mezclador. */
  readonly shortName: string;
  readonly category: 'eq' | 'filter' | 'dynamics' | 'tape-saturation-color' | 'amps-speakers-sim' | 'saturation' | 'time' | 'modulation' | 'pitch' | 'spatial' | 'utility';
  readonly description: string;
  readonly slots: readonly EffectPackSlot[];
  readonly params: readonly ProcessorParamSpec[];
  /** Retardo propio, en muestras, para compensarlo. */
  readonly latencySamples?: number;
  create(sampleRate: number): PackEffectDsp;
}

export interface EffectPack {
  /** Letras minúsculas, números y guiones. */
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: typeof EFFECT_PACK_API_VERSION;
  readonly effects: readonly PackEffect[];
}
