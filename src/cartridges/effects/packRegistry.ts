import {
  universalProcessorRegistry,
  type DspProcessorInstance,
  type StereoSamplePair,
} from '../../dsp/effects/ProcessorRegistry';
import { EFFECT_PACK_API_VERSION, type EffectPack, type EffectPackSlot, type PackEffect, type PackEffectDsp } from './EffectPack';
import { INSTALLED_EFFECT_PACKS } from './installed';

/** Adapta un efecto de paquete al contrato interno del motor: rangos, bypass y protección. */
class PackEffectInstance implements DspProcessorInstance {
  private readonly dsp: PackEffectDsp | undefined;
  private readonly params: Record<string, number> = {};
  private readonly scratch: StereoSamplePair = { left: 0, right: 0 };
  private bypassed = false;

  private failed = false;

  constructor(private readonly effect: PackEffect, readonly sampleRate: number, params?: Record<string, number>) {
    try {
      this.dsp = effect.create(sampleRate);
    } catch {
      this.failed = true;
    }
    for (const spec of effect.params) this.params[spec.key] = spec.defaultValue;
    this.apply(params);
  }

  private apply(params?: Record<string, number>): void {
    for (const spec of this.effect.params) {
      const v = params?.[spec.key];
      if (typeof v === 'number' && Number.isFinite(v)) this.params[spec.key] = Math.max(spec.min, Math.min(spec.max, v));
    }
    this.guard(() => this.dsp!.setParams(this.params));
  }

  /** Un paquete que falla queda en paso directo en lugar de cortar el audio. */
  private guard(run: () => void): void {
    if (this.failed) return;
    try {
      run();
    } catch {
      this.failed = true;
    }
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
    this.guard(() => this.dsp!.setWetOnly?.(enabled));
  }

  reset(): void {
    this.guard(() => this.dsp!.reset());
  }

  processStereo(inL: number, inR: number, out: StereoSamplePair): void {
    if (!this.bypassed && !this.failed) {
      try {
        this.dsp!.process(inL, inR, out);
      } catch {
        this.failed = true;
      }
    }
    if (this.bypassed || this.failed) {
      out.left = inL;
      out.right = inR;
      return;
    }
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

export interface PackFileReport {
  readonly file: string;
  readonly name: string;
  readonly effects: readonly string[];
  readonly error?: string;
}

const fileReports: PackFileReport[] = [];

/** Resultado de cada archivo de la carpeta, para mostrarlo en la interfaz. */
export const listPackFileReports = (): readonly PackFileReport[] => fileReports;

function assertPackShape(pack: EffectPack): void {
  const bad = (what: string): never => {
    throw new Error(`Formato de paquete no válido: ${what}.`);
  };
  if (!pack || typeof pack.id !== 'string' || typeof pack.name !== 'string') bad('faltan id o name');
  if (!Array.isArray(pack.effects) || pack.effects.length === 0) bad('no trae efectos');
  for (const e of pack.effects) {
    if (typeof e?.type !== 'string' || typeof e.shortName !== 'string' || typeof e.name !== 'string') bad('a un efecto le falta type, name o shortName');
    if (typeof e.create !== 'function') bad(`${e.type}: falta create`);
    if (!Array.isArray(e.slots) || !Array.isArray(e.params)) bad(`${e.type}: faltan slots o params`);
    for (const p of e.params) {
      if (typeof p?.key !== 'string' || ![p.min, p.max, p.defaultValue, p.step].every(Number.isFinite)) bad(`${e.type}: parámetro incompleto`);
    }
  }
}

/** Evalúa e instala los archivos de la carpeta. Un archivo con errores no afecta a los demás. */
export function loadExternalPacks(sources: ReadonlyArray<{ file: string; source: string }>): void {
  for (const { file, source } of sources) {
    try {
      const module: { exports: unknown } = { exports: {} };
      new Function('module', 'exports', source)(module, module.exports);
      const pack = module.exports as EffectPack;
      assertPackShape(pack);
      installEffectPack(pack);
      fileReports.push({ file, name: pack.name, effects: pack.effects.map((e) => e.name) });
    } catch (err) {
      fileReports.push({ file, name: file, effects: [], error: err instanceof Error ? err.message : String(err) });
    }
  }
}

for (const pack of INSTALLED_EFFECT_PACKS) installEffectPack(pack);

// En la interfaz los archivos llegan por el puente de escritorio; el hilo de audio los recibe al arrancar.
const desktop = (globalThis as { teac144Desktop?: { effectPacks?: { sources?: ReadonlyArray<{ file: string; source: string }> } } }).teac144Desktop;
loadExternalPacks(desktop?.effectPacks?.sources ?? []);
