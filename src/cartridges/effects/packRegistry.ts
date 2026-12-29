import {
  universalProcessorRegistry,
  type DspProcessorInstance,
  type StereoSamplePair,
} from '../../dsp/effects/ProcessorRegistry';
import { EFFECT_PACK_API_VERSION, type EffectPack, type EffectPackSlot, type PackEffect } from './EffectPack';
import { INSTALLED_EFFECT_PACKS } from './installed';

/** Adapta un efecto de paquete al contrato interno del motor: rangos, bypass y protección. */
class PackEffectInstance implements DspProcessorInstance {
  private readonly dsp;
  private readonly params: Record<string, number> = {};
  private readonly scratch: StereoSamplePair = { left: 0, right: 0 };
  private bypassed = false;

  constructor(private readonly effect: PackEffect, readonly sampleRate: number, params?: Record<string, number>) {
    this.dsp = effect.create(sampleRate);
    for (const spec of effect.params) this.params[spec.key] = spec.defaultValue;
    this.apply(params);
  }

  private apply(params?: Record<string, number>): void {
    for (const spec of this.effect.params) {
      const v = params?.[spec.key];
      if (typeof v === 'number' && Number.isFinite(v)) this.params[spec.key] = Math.max(spec.min, Math.min(spec.max, v));
    }
    this.dsp.setParams(this.params);
  }

  getType(): string {
    return this.effect.type;
  }

  getLatencySamples(): number {
    return this.bypassed ? 0 : this.effect.latencySamples ?? 0;
  }

  configure(_type: string, params?: Record<string, number>, bypassed = false): void {
    this.bypassed = bypassed;
    this.apply(params);
  }

  applyAutomatedParam(paramKey: string, value: number): void {
    this.apply({ [paramKey]: value });
  }

  setBypassed(bypassed: boolean): void {
    this.bypassed = bypassed;
  }

  setParallelWetOnly(enabled: boolean): void {
    this.dsp.setWetOnly?.(enabled);
  }

  reset(): void {
    this.dsp.reset();
  }

  processStereo(inL: number, inR: number, out: StereoSamplePair): void {
    if (this.bypassed) {
      out.left = inL;
      out.right = inR;
      return;
    }
    this.dsp.process(inL, inR, out);
    // Un paquete defectuoso no puede meter NaN en la mezcla.
    if (!Number.isFinite(out.left)) out.left = 0;
    if (!Number.isFinite(out.right)) out.right = 0;
  }

  processMono(sample: number): number {
    this.processStereo(sample, sample, this.scratch);
    return this.scratch.left;
  }
}

const installed = new Map<string, EffectPack>();

/** Registra un paquete. Lanza un error claro si no cumple el formato o pisa un efecto existente. */
export function installEffectPack(pack: EffectPack): void {
  if (pack.apiVersion !== EFFECT_PACK_API_VERSION) throw new Error(`Paquete "${pack.id}": versión de formato no compatible.`);
  if (!/^[a-z0-9-]+$/.test(pack.id)) throw new Error(`Paquete "${pack.id}": identificador no válido.`);
  if (installed.has(pack.id)) throw new Error(`Paquete "${pack.id}": ya está instalado.`);
  const types = new Set<string>();
  for (const effect of pack.effects) {
    if (!effect.type.startsWith(`${pack.id}:`)) throw new Error(`Efecto "${effect.type}": tiene que empezar con "${pack.id}:".`);
    if (types.has(effect.type) || universalProcessorRegistry.has(effect.type)) throw new Error(`Efecto "${effect.type}": repetido.`);
    types.add(effect.type);
  }
  for (const effect of pack.effects) {
    universalProcessorRegistry.register({
      descriptor: {
        type: effect.type,
        name: effect.name,
        category: effect.category,
        description: effect.description,
        stereoCapable: true,
        channelCompatibility: 'mono-and-stereo',
        defaultLatencySamples: effect.latencySamples ?? 0,
        commercialDistribution: 'installable-addon',
        productFamily: pack.id,
        params: effect.params,
      },
      createInstance: (sampleRate, params) => new PackEffectInstance(effect, sampleRate, params),
    });
  }
  installed.set(pack.id, pack);
}

export function uninstallEffectPack(packId: string): void {
  for (const effect of installed.get(packId)?.effects ?? []) universalProcessorRegistry.unregister(effect.type);
  installed.delete(packId);
}

export const listPackEffects = (slot: EffectPackSlot): PackEffect[] =>
  [...installed.values()].flatMap((pack) => pack.effects.filter((e) => e.slots.includes(slot)));

for (const pack of INSTALLED_EFFECT_PACKS) installEffectPack(pack);
