import { TEAC_144_HARDWARE_CONFIG } from '../../machines/teac144/Teac144Config';
import { MODEL_CARTRIDGE_API_VERSION, installModelCartridge, type ModelCartridge } from './ModelCartridge';

export const TEAC_144_CARTRIDGE: ModelCartridge = {
  id: 'teac-144',
  name: TEAC_144_HARDWARE_CONFIG.identity.displayName,
  version: '1.0.0',
  apiVersion: MODEL_CARTRIDGE_API_VERSION,
  hardwareConfig: TEAC_144_HARDWARE_CONFIG,
  exchangeable: { preamp: true, eq: true },
};

installModelCartridge(TEAC_144_CARTRIDGE);
