import { EFFECT_PACK_API_VERSION, type EffectPack } from './EffectPack';

/** Plantilla mínima de paquete. No está instalada: sirve para copiarla. */
export const EJEMPLO_PACK: EffectPack = {
  id: 'ejemplo',
  name: 'Paquete de ejemplo',
  version: '1.0.0',
  apiVersion: EFFECT_PACK_API_VERSION,
  effects: [
    {
      type: 'ejemplo:volumen',
      name: 'Volumen de ejemplo',
      shortName: 'Ejemplo Vol',
      category: 'utility',
      description: 'Sube o baja el nivel.',
      slots: ['channel', 'send', 'master-insert'],
      params: [{ key: 'gain', label: 'Ganancia', min: 0, max: 2, step: 0.05, defaultValue: 0.5, unit: 'x' }],
      create: () => {
        let gain = 0.5;
        return {
          setParams: (p) => {
            gain = p.gain;
          },
          process: (inL, inR, out) => {
            out.left = inL * gain;
            out.right = inR * gain;
          },
          reset: () => {},
        };
      },
    },
  ],
};
