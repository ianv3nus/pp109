import { listPackEffects } from '../../cartridges/effects/packRegistry';
import type { EffectPackSlot } from '../../cartridges/effects/EffectPack';

/** Efectos que se ofrecen en la interfaz. El catálogo tiene más; aquí se elige cuáles se ven. */

/** Slot mono de cada canal: después del previo y antes del ecualizador. */
export const CHANNEL_SLOT_EFFECTS = [
  'geloso-g257-tube-amp',
  'studio-compressor',
  'dbx-160',
  'shure-level-loc',
  'valley-dynamite',
  'be-cle-500',
  'boss-dm2',
  'boss-sd1',
  'proco-rat',
  'zvex-woolly-mammoth',
  'mxr-micro-amp',
  'line-transformer',
] as const;

/** Envíos FX 1 y FX 2 del máster: solo efectos estéreo. */
export const MASTER_FX_EFFECTS = [
  'boss-rv3',
  'ehx-holy-grail',
  'yamaha-spx90',
  'alesis-midiverb2',
  'line6-dl4',
  'boss-ch1',
  'boss-pn2',
  'parametric-bus-eq',
  'stereo-imager',
  'haas-spatializer',
] as const;

/** Inserts estéreo del master (L/R): los mismos efectos estéreo más el limitador. */
export const MASTER_INSERT_EFFECTS = [
  ...MASTER_FX_EFFECTS,
  'line-transformer',
  'dbx-166',
  'mxr-dual-limiter',
  'shure-level-loc',
  'valley-dynamite',
  'brickwall-limiter',
] as const;

/** Nombres cortos para que entren en las columnas del mezclador. */
export const SLOT_EFFECT_NAMES: Record<string, string> = {
  'geloso-g257-tube-amp': 'Geloso Amp Mod',
  'studio-compressor': 'Compresor VCA',
  'dbx-160': 'dbx 160',
  'dbx-166': 'dbx 166',
  'mxr-dual-limiter': 'MXR Dual Limiter',
  'be-cle-500': 'BE CLE-500',
  'shure-level-loc': 'Shure Level-Loc',
  'valley-dynamite': 'Dyna-mite',
  'boss-dm2': 'BOSS DM-2 Delay',
  'boss-sd1': 'BOSS SD-1 Drive',
  'proco-rat': 'D.I.Y. PorCo Cat',
  'zvex-woolly-mammoth': 'Woolly Mammoth',
  'mxr-micro-amp': 'MXR Micro Amp',
  'line-transformer': 'True Iron',
  'boss-rv3': 'BOSS RV-3 Reverb',
  'ehx-holy-grail': 'Holy Grail Reverb',
  'yamaha-spx90': 'Yamaha SPX90',
  'alesis-midiverb2': 'Midiverb II',
  'line6-dl4': 'Line 6 DL4',
  'boss-ch1': 'BOSS CH-1 Chorus',
  'boss-pn2': 'BOSS PN-2 Tremolo',
  'parametric-bus-eq': 'EQ estéreo',
  'stereo-imager': 'Imagen M/S',
  'haas-spatializer': 'Espacial Haas',
  'brickwall-limiter': 'Limitador estéreo',
};

/** Efectos propios del menú seguidos de los que aporten los paquetes instalados. */
export const slotMenuItems = (types: readonly string[], packSlot: EffectPackSlot) => [
  ...types.map((type) => ({ type, name: SLOT_EFFECT_NAMES[type] ?? type })),
  ...listPackEffects(packSlot).map((e) => ({ type: e.type, name: e.shortName })),
];

/** ¿Ese efecto se puede elegir en ese slot? (canal: `slot-chN-access`; máster: FX 1 y FX 2). */
export function isEffectOfferedInSlot(slotId: string, type: string): boolean {
  const offeredByPack = (slot: EffectPackSlot) => listPackEffects(slot).some((e) => e.type === type);
  if (/^slot-ch\d+-access$/.test(slotId)) return (CHANNEL_SLOT_EFFECTS as readonly string[]).includes(type) || offeredByPack('channel');
  if (slotId === 'slot-fx1-reverb' || slotId === 'slot-fx2-delay') {
    return (MASTER_FX_EFFECTS as readonly string[]).includes(type) || offeredByPack('send');
  }
  if (/^slot-master-/.test(slotId)) return (MASTER_INSERT_EFFECTS as readonly string[]).includes(type) || offeredByPack('master-insert');
  return false;
}

export const NO_EFFECT_OPTION = [{ value: 'bypass', label: 'Sin efecto' }];
