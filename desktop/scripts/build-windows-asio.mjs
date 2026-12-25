import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '..', '..');

if (process.platform !== 'win32') {
  throw new Error('[build-windows-asio] Este paso requiere Windows x64 y las herramientas de Visual Studio.');
}

const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const env = { ...process.env, ASIO_BACKEND: 'cwasio', ASIO_TARGET_ELECTRON: '1' };
delete env.ASIO_REQUIRE_SDK;

execFileSync(npmCommand, ['run', 'build:asio'], {
  cwd: repoRoot,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const addonSource = path.join(repoRoot, 'native', 'asio', 'build', 'Release', 'teac144_asio.node');
const addonDirectory = path.join(repoRoot, 'resources', 'asio');
const addonDestination = path.join(addonDirectory, 'teac144_asio.node');

if (!fs.existsSync(addonSource) || fs.statSync(addonSource).size <= 0) {
  throw new Error(`[build-windows-asio] El addon nativo no existe o está vacío: ${addonSource}`);
}

fs.mkdirSync(addonDirectory, { recursive: true });
fs.copyFileSync(addonSource, addonDestination);

const size = fs.statSync(addonDestination).size;
if (size <= 0) {
  throw new Error('[build-windows-asio] El addon copiado está vacío.');
}

console.log(`[build-windows-asio] OK: ${addonDestination} (${size} bytes)`);
