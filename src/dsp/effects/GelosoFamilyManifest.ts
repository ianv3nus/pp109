import type { MachineRomDefinition } from '../../machines/rom/RomTypes';
import type { Tascam244Session } from '../../session/Session';
import {
  defaultInstallableEffectRegistry,
  type InstallableEffectRegistry,
  type SessionEffectResolutionReport,
} from './EffectArchitecture';
import {
  type DspProcessorRegistry,
  type EffectCommercialDistribution,
  universalProcessorRegistry,
} from './ProcessorRegistry';

/**
 * ETAPA 7 — FAMILIA GELOSO (Segmentación arquitectónica y pertenencia comercial)
 * ==============================================================================
 *
 * Delimita exclusivamente los DOS efectos Geloso ya existentes en C.A.S.E.,
 * conservando sus nombres oficiales definitivos, su implementación DSP actual,
 * sus controles y su total independencia entre sí:
 *
 *   1. GELOSO G-257 TUBE AMP MOD (`geloso-g257-tube-amp`)
 *   2. GELOSO G-257 TAPE (1962-1964) (`geloso-g257-tape`)
 *
 * Principios obligatorios:
 * - Pertenencia comercial (`commercialDistribution: 'case-full'`): ambos
 *   efectos pertenecen a C.A.S.E. completo y NO forman parte de los paquetes
 *   individuales de las ocho ROMs ni dependen de cuál ROM esté seleccionada.
 * - Separación conceptual: la pertenencia comercial es ortogonal al nivel
 *   técnico de ejecución DSP. No se convierten en módulos instalables
 *   opcionales de Nivel 3 ni en componentes PRE/EQ (Etapa 5) ni en módulos
 *   universales (Etapa 6).
 * - Carga bajo demanda y liberación determinista: su disponibilidad comercial
 *   no implica cargar ni ejecutar permanentemente sus motores DSP.
 * - Preparación futura (NO implementada en esta etapa): una futura línea
 *   independiente de productos (TAPE / WIRES / AMP) podrá asignarse a
 *   `'case-full'`, `'rom-bundle'` o `'installable-addon'` según se defina
 *   posteriormente, sin rediseñar el núcleo compartido.
 */

export const GELOSO_G257_TUBE_AMP_MOD_TYPE = 'geloso-g257-tube-amp' as const;
export const GELOSO_G257_TUBE_AMP_MOD_NAME = 'GELOSO G-257 TUBE AMP MOD' as const;

export const GELOSO_G257_TAPE_TYPE = 'geloso-g257-tape' as const;
export const GELOSO_G257_TAPE_NAME = 'GELOSO G-257 TAPE (1962-1964)' as const;

export const GELOSO_FAMILY_EFFECT_TYPES = Object.freeze([
  GELOSO_G257_TUBE_AMP_MOD_TYPE,
  GELOSO_G257_TAPE_TYPE,
] as const);

export type GelosoFamilyEffectType = (typeof GELOSO_FAMILY_EFFECT_TYPES)[number];

export interface GelosoEffectManifestEntry {
  readonly effectType: GelosoFamilyEffectType;
  readonly officialName:
    | typeof GELOSO_G257_TUBE_AMP_MOD_NAME
    | typeof GELOSO_G257_TAPE_NAME;
  readonly productFamily: 'geloso';
  readonly commercialDistribution: EffectCommercialDistribution;
  readonly includedInIndividualRoms: false;
  readonly dependsOnRomSelection: false;
  readonly requiresLevel3InstallablePackage: false;
  readonly isPreOrEqComponent: false;
  readonly isUniversalModuleStage6: false;
  readonly multiInstanceSupported: true;
  readonly independentFromPeerEffects: true;
  readonly executionPolicy: 'lazy-on-demand';
  readonly channelCompatibility: 'mono-and-stereo';
  readonly defaultLatencySamples: number;
  readonly preservedParamKeys: readonly string[];
  readonly summary: string;
}

export const GELOSO_FAMILY_MANIFEST: readonly GelosoEffectManifestEntry[] = Object.freeze([
  Object.freeze({
    effectType: GELOSO_G257_TUBE_AMP_MOD_TYPE,
    officialName: GELOSO_G257_TUBE_AMP_MOD_NAME,
    productFamily: 'geloso',
    commercialDistribution: 'case-full',
    includedInIndividualRoms: false,
    dependsOnRomSelection: false,
    requiresLevel3InstallablePackage: false,
    isPreOrEqComponent: false,
    isUniversalModuleStage6: false,
    multiInstanceSupported: true,
    independentFromPeerEffects: true,
    executionPolicy: 'lazy-on-demand',
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 33,
    preservedParamKeys: Object.freeze([
      'circuit',
      'gain',
      'tone',
      'master',
      'outputSystem',
      'outputLevelDb',
      'mix',
    ] as const),
    summary:
      'Conversión física del Geloso G-257 como amplificador valvular (G-257 Original / Champ Mod, EL95 + OT 257/2, 4 sistemas de parlante/gabinete y salida LINE).',
  }),
  Object.freeze({
    effectType: GELOSO_G257_TAPE_TYPE,
    officialName: GELOSO_G257_TAPE_NAME,
    productFamily: 'geloso',
    commercialDistribution: 'case-full',
    includedInIndividualRoms: false,
    dependsOnRomSelection: false,
    requiresLevel3InstallablePackage: false,
    isPreOrEqComponent: false,
    isUniversalModuleStage6: false,
    multiInstanceSupported: true,
    independentFromPeerEffects: true,
    executionPolicy: 'lazy-on-demand',
    channelCompatibility: 'mono-and-stereo',
    defaultLatencySamples: 177,
    preservedParamKeys: Object.freeze([
      'recordLevelDb',
      'playbackLevelDb',
      'noise',
      'wowFlutter',
      'mix',
    ] as const),
    summary:
      'Grabador de cinta abierta mono Geloso G-257 correspondiente al período 1962-1964 (4,75 cm/s, cinta 3", 12AX7 + EL95, bias 35 kHz/0,28 A).',
  }),
]);

const GELOSO_ENTRY_BY_TYPE = new Map<string, GelosoEffectManifestEntry>(
  GELOSO_FAMILY_MANIFEST.map((entry) => [entry.effectType, entry])
);

export function isGelosoFamilyEffectType(type: string): type is GelosoFamilyEffectType {
  return GELOSO_ENTRY_BY_TYPE.has(type);
}

export function getGelosoFamilyEntry(type: string): GelosoEffectManifestEntry | undefined {
  return GELOSO_ENTRY_BY_TYPE.get(type);
}

export function getGelosoEffectCommercialDistribution(
  type: string
): EffectCommercialDistribution | undefined {
  return GELOSO_ENTRY_BY_TYPE.get(type)?.commercialDistribution;
}

export interface GelosoRomSeparationViolation {
  readonly romId: string;
  readonly location: 'commonEffects.baselineEffectTypes' | 'preamp' | 'equalizer' | 'heads';
  readonly value: string;
  readonly reason: string;
}

export interface GelosoRomSeparationReport {
  readonly ok: boolean;
  readonly checkedRomCount: number;
  readonly violations: readonly GelosoRomSeparationViolation[];
}

/**
 * Audita (en modo solo lectura, sin mutar ROMs) que ninguna de las ocho ROMs
 * declare ninguno de los dos efectos Geloso como parte de su paquete individual,
 * ni como PRE, EQ o cabezal.
 */
export function verifyGelosoSeparationFromRoms(
  roms: readonly MachineRomDefinition[]
): GelosoRomSeparationReport {
  const violations: GelosoRomSeparationViolation[] = [];

  for (let i = 0; i < roms.length; i++) {
    const rom = roms[i];
    const baseline = rom.commonEffects.baselineEffectTypes;
    for (let j = 0; j < baseline.length; j++) {
      const effectType = baseline[j];
      if (isGelosoFamilyEffectType(effectType) || effectType.toLowerCase().includes('geloso')) {
        violations.push({
          romId: rom.romId,
          location: 'commonEffects.baselineEffectTypes',
          value: effectType,
          reason:
            'Los efectos Geloso pertenecen a C.A.S.E. completo y no deben figurar en el paquete individual de ninguna ROM.',
        });
      }
    }

    if (rom.preamp.componentId.toLowerCase().includes('geloso')) {
      violations.push({
        romId: rom.romId,
        location: 'preamp',
        value: rom.preamp.componentId,
        reason: 'Los efectos Geloso no son preamplificadores de ROM.',
      });
    }
    if (rom.equalizer.componentId.toLowerCase().includes('geloso')) {
      violations.push({
        romId: rom.romId,
        location: 'equalizer',
        value: rom.equalizer.componentId,
        reason: 'Los efectos Geloso no son ecualizadores de ROM.',
      });
    }
    if (rom.heads.componentId.toLowerCase().includes('geloso')) {
      violations.push({
        romId: rom.romId,
        location: 'heads',
        value: rom.heads.componentId,
        reason: 'Los efectos Geloso no son cabezales magnéticos de ROM.',
      });
    }
  }

  return {
    ok: violations.length === 0,
    checkedRomCount: roms.length,
    violations,
  };
}

export interface GelosoLevel3AndStage6BoundaryReport {
  readonly ok: boolean;
  readonly registeredInLevel3: readonly string[];
  readonly registeredInStage6Modules: readonly string[];
}

/**
 * Confirma que los dos efectos Geloso no hayan sido convertidos en paquetes
 * instalables opcionales de Nivel 3 ni en módulos universales de Etapa 6.
 */
export function verifyGelosoIndependenceFromLevel3AndStage6(
  ecosystem: InstallableEffectRegistry = defaultInstallableEffectRegistry,
  stage6ModuleIds: readonly string[] = []
): GelosoLevel3AndStage6BoundaryReport {
  const registeredInLevel3: string[] = [];
  for (let i = 0; i < GELOSO_FAMILY_EFFECT_TYPES.length; i++) {
    const effectType = GELOSO_FAMILY_EFFECT_TYPES[i];
    if (ecosystem.isEffectTypeInstalled(effectType)) {
      registeredInLevel3.push(effectType);
    }
  }

  const registeredInStage6Modules: string[] = [];
  for (let i = 0; i < stage6ModuleIds.length; i++) {
    const id = stage6ModuleIds[i];
    if (id.toLowerCase().includes('geloso')) {
      registeredInStage6Modules.push(id);
    }
  }

  return {
    ok: registeredInLevel3.length === 0 && registeredInStage6Modules.length === 0,
    registeredInLevel3,
    registeredInStage6Modules,
  };
}

export interface GelosoSessionUsageSummary {
  readonly totalSlotCount: number;
  readonly tubeAmpSlotIds: readonly string[];
  readonly tapeSlotIds: readonly string[];
  readonly unresolvedGelosoSlots: readonly string[];
  readonly resolution: SessionEffectResolutionReport;
}

/**
 * Inspecciona el estado de persistencia y resolución de ranuras Geloso dentro
 * de una sesión SIN instanciar ningún procesador DSP.
 */
export function inspectGelosoSessionState(
  session: Pick<Tascam244Session, 'universalRouting'>,
  registry: DspProcessorRegistry = universalProcessorRegistry,
  ecosystem: InstallableEffectRegistry = defaultInstallableEffectRegistry
): GelosoSessionUsageSummary {
  const routing = session.universalRouting;
  if (!routing) {
    return {
      totalSlotCount: 0,
      tubeAmpSlotIds: [],
      tapeSlotIds: [],
      unresolvedGelosoSlots: [],
      resolution: {
        hasUnresolvedEffects: false,
        activeCount: 0,
        unresolvedCount: 0,
        entries: [],
        unresolvedSlots: [],
      },
    };
  }

  const resolution = ecosystem.resolveSessionEffectSlots(routing, registry);
  const tubeAmpSlotIds: string[] = [];
  const tapeSlotIds: string[] = [];
  const unresolvedGelosoSlots: string[] = [];

  for (let i = 0; i < resolution.entries.length; i++) {
    const entry = resolution.entries[i];
    if (entry.processorType === GELOSO_G257_TUBE_AMP_MOD_TYPE) {
      tubeAmpSlotIds.push(entry.slotId);
      if (entry.status === 'uninstalled-missing') {
        unresolvedGelosoSlots.push(entry.slotId);
      }
    } else if (entry.processorType === GELOSO_G257_TAPE_TYPE) {
      tapeSlotIds.push(entry.slotId);
      if (entry.status === 'uninstalled-missing') {
        unresolvedGelosoSlots.push(entry.slotId);
      }
    }
  }

  return {
    totalSlotCount: tubeAmpSlotIds.length + tapeSlotIds.length,
    tubeAmpSlotIds,
    tapeSlotIds,
    unresolvedGelosoSlots,
    resolution,
  };
}
