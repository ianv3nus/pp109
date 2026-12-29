import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { keepPreviousVersion } from '../../../desktop/projectVersions';

describe('copias antes de pisar el proyecto', () => {
  it('guarda lo anterior al reemplazar o borrar y no repite lo idéntico', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ver-'));
    const target = path.join(root, 'Audio', 'Track_01.wav');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, 'toma original');
    expect(await keepPreviousVersion(root, target, Buffer.from('toma original'))).toBe(false);
    for (let i = 0; i < 20; i++) {
      expect(await keepPreviousVersion(root, target, Buffer.from(`cambio ${i}`))).toBe(true);
      fs.writeFileSync(target, `cambio ${i}`);
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await keepPreviousVersion(root, target, null);
    const dir = path.join(root, 'Versiones anteriores');
    const contents = fs.readdirSync(dir).map((name) => fs.readFileSync(path.join(dir, name), 'utf8'));
    expect(contents).toContain('toma original');
    expect(contents).toContain('cambio 19');
    expect(contents.length).toBeLessThanOrEqual(13);
  });
});
