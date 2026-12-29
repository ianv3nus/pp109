import type { MachineId } from '../../machines/Machine';
import type { PortastudioHardwareConfig } from '../../machines/MachineHardwareConfig';
import { defaultMachineRegistry } from '../../machines/MachineRegistry';

export const MODEL_CARTRIDGE_API_VERSION = 1;

/** Ficha de un portaestudio como cartucho: lo que la aplicación madre necesita saber de él. */
export interface ModelCartridge {
  readonly id: MachineId;
  readonly name: string;
  readonly version: string;
  readonly apiVersion: typeof MODEL_CARTRIDGE_API_VERSION;
  /** Previo, EQ, cinta, cabezal, transporte y controles del equipo. */
  readonly hardwareConfig: PortastudioHardwareConfig;
  /** Qué puede usarse en otro modelo. La cinta y el cabezal son siempre propios. */
  readonly exchangeable: { readonly preamp: boolean; readonly eq: boolean };
}

const cartridges = new Map<MachineId, ModelCartridge>();

export function installModelCartridge(cartridge: ModelCartridge): void {
  if (cartridge.apiVersion !== MODEL_CARTRIDGE_API_VERSION) {
    throw new Error(`Cartucho "${cartridge.id}": versión de formato no compatible.`);
  }
  if (cartridge.hardwareConfig.identity.machineId !== cartridge.id) {
    throw new Error(`Cartucho "${cartridge.id}": la configuración pertenece a otro modelo.`);
  }
  if (!defaultMachineRegistry.getEntry(cartridge.id)) defaultMachineRegistry.register(cartridge.hardwareConfig);
  cartridges.set(cartridge.id, cartridge);
}

export const listModelCartridges = (): ModelCartridge[] => [...cartridges.values()];
