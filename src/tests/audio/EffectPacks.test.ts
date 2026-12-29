import { afterEach, describe, expect, it } from 'vitest';
import { EJEMPLO_PACK } from '../../cartridges/effects/ejemplo';
import { installEffectPack, listPackFileReports, loadExternalPacks, uninstallEffectPack } from '../../cartridges/effects/packRegistry';
import { createInitialSessionForMachine, normalizeLoadedSession } from '../../session/Session';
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

describe('paquetes desde la carpeta', () => {
  afterEach(() => uninstallEffectPack('suelto'));

  it('carga un archivo válido, informa el roto y conserva ajustes si el paquete falta', () => {
    const source = `module.exports = { id: 'suelto', name: 'Suelto', version: '1', apiVersion: 1, effects: [{ type: 'suelto:a', name: 'A', shortName: 'A', category: 'utility', description: '', slots: ['channel'], params: [], create: () => { throw new Error('x'); } }] };`;
    loadExternalPacks([{ file: 'roto.js', source: '{{{' }, { file: 'suelto.js', source }]);
    expect(listPackFileReports().map((r) => Boolean(r.error))).toEqual([true, false]);
    // Un efecto que falla al crearse deja pasar el audio.
    expect(universalProcessorRegistry.create('suelto:a', 48000).processMono!(0.3)).toBe(0.3);

    const session = createInitialSessionForMachine({ machineId: 'teac-144' } as never);
    const slot = session.universalRouting!.processorSlots.find((s) => s.id === 'slot-ch1-access')!;
    Object.assign(slot, { processorType: 'falta:efecto', params: { gain: 0.7 }, bypassed: false });
    const loaded = normalizeLoadedSession(session).universalRouting!.processorSlots.find((s) => s.id === 'slot-ch1-access')!;
    expect(loaded).toMatchObject({ processorType: 'falta:efecto', params: { gain: 0.7 }, bypassed: true });
  });
});
