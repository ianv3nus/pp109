import fs from 'node:fs';
import path from 'node:path';

export interface RescueMeta {
  id: string;
  trackIndex: number;
  startSample: number;
  sampleRate: number;
  projectName: string;
  savedAtIso: string;
}

const safeId = (id: unknown): string | null =>
  typeof id === 'string' && /^[a-z0-9-]{1,60}$/i.test(id) ? id : null;

/** "Caja negra" de las tomas: audio crudo en disco hasta que el proyecto se guarda. */
export function createTakeRescue(userDataDir: string) {
  const dir = path.join(userDataDir, 'rescate');
  const audioPath = (id: string) => path.join(dir, `${id}.f32`);
  const metaPath = (id: string) => path.join(dir, `${id}.json`);

  return {
    async write(meta: RescueMeta, offsetSamples: number, data: Float32Array): Promise<void> {
      const id = safeId(meta?.id);
      if (!id || !(data instanceof Float32Array) || !(offsetSamples >= 0)) return;
      await fs.promises.mkdir(dir, { recursive: true });
      const file = await fs.promises.open(audioPath(id), fs.existsSync(audioPath(id)) ? 'r+' : 'w');
      try {
        await file.write(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), 0, data.byteLength, offsetSamples * 4);
      } finally {
        await file.close();
      }
      await fs.promises.writeFile(metaPath(id), JSON.stringify(meta));
    },
    async list(): Promise<Array<RescueMeta & { samples: number }>> {
      const names = await fs.promises.readdir(dir).catch(() => [] as string[]);
      const out: Array<RescueMeta & { samples: number }> = [];
      for (const name of names) {
        if (!name.endsWith('.json')) continue;
        try {
          const meta = JSON.parse(await fs.promises.readFile(path.join(dir, name), 'utf8')) as RescueMeta;
          const id = safeId(meta.id);
          if (id) out.push({ ...meta, samples: (await fs.promises.stat(audioPath(id))).size >> 2 });
        } catch {
          // Archivo incompleto: se ignora.
        }
      }
      return out.sort((a, b) => a.savedAtIso.localeCompare(b.savedAtIso));
    },
    async read(rawId: string): Promise<Float32Array | null> {
      const id = safeId(rawId);
      if (!id) return null;
      const bytes = await fs.promises.readFile(audioPath(id)).catch(() => null);
      if (!bytes) return null;
      const copy = new Uint8Array(bytes.length - (bytes.length % 4));
      copy.set(bytes.subarray(0, copy.length));
      return new Float32Array(copy.buffer);
    },
    async remove(ids: string[]): Promise<void> {
      for (const raw of ids ?? []) {
        const id = safeId(raw);
        if (!id) continue;
        await fs.promises.rm(metaPath(id), { force: true });
        await fs.promises.rm(audioPath(id), { force: true });
      }
    },
  };
}
