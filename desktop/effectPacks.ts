import fs from 'node:fs';
import path from 'node:path';

export interface EffectPackSource {
  readonly file: string;
  readonly source: string;
}

const MAX_PACK_BYTES = 2 * 1024 * 1024;
let cached: EffectPackSource[] = [];

const README = `EFECTOS EXTRA - TEAC 144

Cada archivo .js de esta carpeta es un paquete, con uno o varios efectos.
Copiá el archivo acá y volvé a abrir el programa.

Un paquete es código que se ejecuta en tu PC: poné solo archivos propios o de confianza.

Para probar: a "ejemplo-volumen.js.ejemplo" sacale el final ".ejemplo".
`;

const EXAMPLE = `// Plantilla de paquete. "effects" puede tener uno o varios efectos.
module.exports = {
  id: 'ejemplo',
  name: 'Paquete de ejemplo',
  version: '1.0.0',
  apiVersion: 1,
  effects: [
    {
      type: 'ejemplo:volumen',            // siempre empieza con el id del paquete
      name: 'Volumen de ejemplo',
      shortName: 'Ejemplo Vol',
      category: 'utility',
      description: 'Sube o baja el nivel.',
      slots: ['channel', 'send', 'master-insert'],
      params: [{ key: 'gain', label: 'Ganancia', min: 0, max: 2, step: 0.05, defaultValue: 0.5, unit: 'x' }],
      create: function (sampleRate) {
        var gain = 0.5;
        return {
          setParams: function (p) { gain = p.gain; },
          process: function (inL, inR, out) { out.left = inL * gain; out.right = inR * gain; },
          reset: function () {},
        };
      },
    },
  ],
};
`;

export const EFFECT_PACK_FOLDER_NAME = 'TEAC 144 Efectos';
const SETTINGS_FILE = 'effect-packs.json';

/** Carpeta que eligió el usuario; null si todavía no eligió ninguna. */
export function readChosenPackFolder(userDataDir: string): string | null {
  try {
    const { dir } = JSON.parse(fs.readFileSync(path.join(userDataDir, SETTINGS_FILE), 'utf8')) as { dir?: unknown };
    return typeof dir === 'string' && path.isAbsolute(dir) ? dir : null;
  } catch {
    return null;
  }
}

/** Crea la carpeta de efectos dentro de la ubicación elegida y la recuerda. */
export function createPackFolder(userDataDir: string, location: string): string {
  const dir = path.basename(location) === EFFECT_PACK_FOLDER_NAME ? location : path.join(location, EFFECT_PACK_FOLDER_NAME);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, content] of [['LEEME.txt', README], ['ejemplo-volumen.js.ejemplo', EXAMPLE]]) {
    const target = path.join(dir, name);
    if (!fs.existsSync(target)) fs.writeFileSync(target, content, 'utf8');
  }
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(path.join(userDataDir, SETTINGS_FILE), JSON.stringify({ dir }), 'utf8');
  return dir;
}

/** Lee una sola vez los paquetes, para que la interfaz y el hilo de audio usen los mismos. */
export function loadEffectPackFolder(dir: string | null): EffectPackSource[] {
  cached = [];
  if (!dir || !fs.existsSync(dir)) return cached;
  try {
    for (const file of fs.readdirSync(dir).sort()) {
      if (!file.toLowerCase().endsWith('.js')) continue;
      const full = path.join(dir, file);
      const stat = fs.statSync(full);
      if (!stat.isFile() || stat.size > MAX_PACK_BYTES) continue;
      cached.push({ file, source: fs.readFileSync(full, 'utf8') });
    }
  } catch (err) {
    console.error('No se pudo leer la carpeta de efectos:', err);
  }
  return cached;
}

export const getEffectPackSources = (): EffectPackSource[] => cached;
