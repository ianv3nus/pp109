import { afterEach, describe, expect, it } from 'vitest';
import { EJEMPLO_PACK } from '../../cartridges/effects/ejemplo';
import { installEffectPack, uninstallEffectPack } from '../../cartridges/effects/packRegistry';
import { TEAC_144_CARTRIDGE } from '../../cartridges/models/teac144';
import { listModelCartridges } from '../../cartridges/models/ModelCartridge';
import { isEffectOfferedInSlot, slotMenuItems, CHANNEL_SLOT_EFFECTS } from '../../dsp/effects/teac144SlotMenu';
import '../../dsp/effects/UniversalProcessorCatalog';
import { universalProcessorRegistry } from '../../dsp/effects/ProcessorRegistry';

describe('paquetes de efectos', () => {
  afterEach(() => uninstallEffectPack('ejemplo'));

  it('sin paquetes instalados los menús quedan como estaban', () => {
    expect(slotMenuItems(CHANNEL_SLOT_EFFECTS, 'channel')).toHaveLength(CHANNEL_SLOT_EFFECTS.length);
  });

  it('un paquete instalado entra en los menús y procesa audio', () => {
    installEffectPack(EJEMPLO_PACK);
    expect(slotMenuItems(CHANNEL_SLOT_EFFECTS, 'channel').map((i) => i.type)).toContain('ejemplo:volumen');
    expect(isEffectOfferedInSlot('slot-ch2-access', 'ejemplo:volumen')).toBe(true);
    expect(isEffectOfferedInSlot('slot-fx1-reverb', 'ejemplo:volumen')).toBe(true);
    expect(isEffectOfferedInSlot('slot-master-1', 'ejemplo:volumen')).toBe(true);
    const fx = universalProcessorRegistry.create('ejemplo:volumen', 48000, { gain: 9 });
    expect(fx.processMono!(0.25)).toBeCloseTo(0.5); // ganancia acotada a 2
    fx.configure('ejemplo:volumen', { gain: 0.5 }, true);
    expect(fx.processMono!(0.25)).toBe(0.25);
  });

  it('rechaza un paquete que pise identificadores', () => {
    installEffectPack(EJEMPLO_PACK);
    expect(() => installEffectPack(EJEMPLO_PACK)).toThrow(/ya está instalado/);
  });

  it('el TEAC 144 figura como cartucho de modelo', () => {
    expect(listModelCartridges()).toContain(TEAC_144_CARTRIDGE);
  });
});
