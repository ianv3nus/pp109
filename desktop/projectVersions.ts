import fs from 'node:fs';
import path from 'node:path';

const FOLDER = 'Versiones anteriores';
const KEEP = 12;
/** La primera copia de cada archivo en esta ejecución no se descarta nunca. */
const firstOfRun = new Set<string>();

const protectedFile = (root: string, target: string): boolean => {
  const relative = path.relative(root, target).replace(/\\/g, '/');
  return /^Audio\/[^/]+\.wav$/i.test(relative) || /^Session\/[^/]+\.case$/i.test(relative);
};

const stamp = (date: Date): string => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}.${String(date.getMilliseconds()).padStart(3, '0')}`;
};

/**
 * Guarda una copia del audio o de la sesión antes de reemplazarlos o borrarlos.
 * Devuelve false si el contenido nuevo es idéntico y no hace falta escribir.
 */
export async function keepPreviousVersion(root: string, target: string, next: Buffer | null): Promise<boolean> {
  if (!protectedFile(root, target)) return true;
  const current = await fs.promises.readFile(target).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return null;
    throw err;
  });
  if (!current) return true;
  if (next && current.equals(next)) return false;

  const dir = path.join(root, FOLDER);
  const ext = path.extname(target);
  const base = path.basename(target, ext);
  await fs.promises.mkdir(dir, { recursive: true });
  // Si la copia falla, se interrumpe el guardado: nunca se pisa sin respaldo.
  const copy = path.join(dir, `${base} ${stamp(new Date())}${ext}`);
  await fs.promises.writeFile(copy, current);
  if (!firstOfRun.has(target)) {
    firstOfRun.add(target);
    firstOfRun.add(copy);
  }

  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped} \\d{4}-\\d\\d-\\d\\d \\d\\d-\\d\\d-\\d\\d\\.\\d{3}${ext.replace('.', '\\.')}$`);
  const versions = (await fs.promises.readdir(dir)).filter((name) => pattern.test(name)).sort();
  const removable = versions.map((name) => path.join(dir, name)).filter((file) => !firstOfRun.has(file));
  for (const file of removable.slice(0, Math.max(0, removable.length - KEEP))) {
    await fs.promises.rm(file, { force: true });
  }
  return true;
}
