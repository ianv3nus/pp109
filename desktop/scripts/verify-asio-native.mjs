import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const addonPath = path.resolve(process.argv[2] || path.join(rootDir, 'resources', 'asio', 'teac144_asio.node'));
assert.ok(fs.existsSync(addonPath), `ASIO native addon missing: ${addonPath}`);
assert.ok(fs.statSync(addonPath).size > 0, 'ASIO native addon is empty');

const require = createRequire(import.meta.url);
const addon = require(addonPath);
for (const name of [
  'getHostInfo',
  'enumerateDrivers',
  'attachSharedBuffers',
  'start',
  'stop',
  'recover',
  'waitForCaptureBlock',
  'dispose',
]) {
  assert.equal(typeof addon[name], 'function', `ASIO addon missing export: ${name}`);
}

const host = addon.getHostInfo();
assert.equal(host.platform, 'windows', 'ASIO addon must report Windows');
assert.equal(host.arch, 'x64', 'ASIO addon must be x64');
assert.equal(host.buildPlatformSupported, true, 'ASIO host must support this platform');
assert.equal(host.asioSdkCompiled, true, 'Native ASIO backend was not compiled');

const drivers = addon.enumerateDrivers();
assert.ok(Array.isArray(drivers), 'ASIO driver enumeration must return an array');
assert.ok(
  drivers.every((driver) =>
    driver &&
    typeof driver.id === 'string' &&
    typeof driver.name === 'string' &&
    typeof driver.available === 'boolean'
  ),
  'ASIO driver enumeration returned malformed descriptors'
);

try {
  addon.dispose();
} catch {
  // A smoke-test process must still exit if the idle addon has nothing to dispose.
}

console.log('[verify-asio-native] OK', JSON.stringify({
  addonPath,
  bytes: fs.statSync(addonPath).size,
  platform: host.platform,
  arch: host.arch,
  asioSdkCompiled: host.asioSdkCompiled,
  enumeratedDrivers: drivers.length,
  driverNames: drivers.map((driver) => driver.name),
}));
