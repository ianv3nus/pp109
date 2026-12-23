import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkgPath = path.join(rootDir, 'package.json');
const builderConfigPath = path.join(rootDir, 'electron-builder.yml');
const mainBundlePath = path.join(rootDir, 'desktop', 'dist', 'main.cjs');
const preloadBundlePath = path.join(rootDir, 'desktop', 'dist', 'preload.cjs');
const distDir = path.join(rootDir, 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const distAssetsDir = path.join(distDir, 'assets');

// 1. package.json checks
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
assert.equal(pkg.main, 'desktop/dist/main.cjs', 'package.json main must point to desktop/dist/main.cjs');
assert.ok(pkg.devDependencies?.electron, 'electron must be installed in devDependencies');
assert.ok(pkg.devDependencies?.['electron-builder'], 'electron-builder must be installed in devDependencies');

// 2. Desktop bundles exist and enforce security
assert.ok(fs.existsSync(mainBundlePath), 'Missing desktop/dist/main.cjs');
assert.ok(fs.existsSync(preloadBundlePath), 'Missing desktop/dist/preload.cjs');
assert.ok(fs.existsSync(path.join(rootDir, 'desktop', 'dist', 'asioDspWorker.cjs')), 'Missing desktop/dist/asioDspWorker.cjs');
const mainCode = fs.readFileSync(mainBundlePath, 'utf8');
const preloadCode = fs.readFileSync(preloadBundlePath, 'utf8');
const workerBundlePath = path.join(rootDir, 'desktop', 'dist', 'asioDspWorker.cjs');
const workerCode = fs.readFileSync(workerBundlePath, 'utf8');
const workerExecutableCode = workerCode.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
assert.ok(!/createRequire|process\.dlopen|teac144_asio\.node/.test(workerExecutableCode), 'DSP Worker executable code must never load the native ASIO addon');
assert.ok(/FALLBACK_POLL_INTERVAL_MS = 1/.test(workerCode), 'DSP Worker must use bounded 1 ms SAB polling without native addon loading');
const mainSource = fs.readFileSync(path.join(rootDir, 'desktop', 'main.ts'), 'utf8');
const audioEngineSource = fs.readFileSync(path.join(rootDir, 'src', 'engine', 'AudioEngine.ts'), 'utf8');
assert.ok(
  /private releaseWebAudioDspRuntimeForNative\(\)[\s\S]{0,1400}worklet\.port\.postMessage\(\{ type: 'dispose' \}\)/.test(audioEngineSource),
  'Native ASIO takeover must dispose the disconnected Web Audio DSP core'
);
assert.ok(
  /fallback\.onaudioprocess = null[\s\S]{0,700}this\.releaseLocalKernel\(\)/.test(audioEngineSource),
  'Native ASIO takeover must detach the ScriptProcessor callback and release its local DSP kernel'
);
assert.ok(
  /syncWorkletTapeToMain\(true, 1200\)[\s\S]{0,500}if \(this\.workletMayHavePendingTapeSync\)/.test(audioEngineSource),
  'Native ASIO takeover must not discard unconfirmed tape writes'
);
assert.ok(
  /if \(!this\.workletNode\)[\s\S]{0,160}await this\.attachAudioWorkletProcessor\(this\.ctx\)/.test(audioEngineSource),
  'Stopping native ASIO must recreate the released AudioWorklet DSP core'
);
assert.ok(
  /const processMemory = app\.getAppMetrics\(\)\.map/.test(mainSource) &&
    /electronProcesses: processMemory/.test(mainSource),
  'Forensic snapshot must expose per-process Electron memory metrics'
);
const asioManagerSource = fs.readFileSync(path.join(rootDir, 'desktop', 'asioManager.ts'), 'utf8');
assert.ok(
  /if \(!this\.workerReady\)[\s\S]{0,320}pendingWorkerCommands = this\.pendingWorkerCommands\.filter\(\(cmd\) => cmd\.type !== 'start'\)/.test(asioManagerSource),
  'Stopping ASIO during Worker startup must cancel a queued start command'
);
assert.ok(
  /operationBeforeStop = this\.activeControlOp;[\s\S]{0,600}while \(this\.activeControlOp !== null/.test(asioManagerSource),
  'ASIO stop must wait for an in-flight control operation instead of racing start/recover'
);
assert.ok(
  /if \(!this\.activeControlOp && !this\.recoveringFromReset && this\.addon\.consumeResetRequested\(\)\)/.test(asioManagerSource),
  'ASIO reset recovery must not consume the reset flag while another control operation is active'
);
assert.ok(
  /if \(!acknowledged && this\.worker === worker\)[\s\S]{0,500}await worker\.terminate\(\)/.test(asioManagerSource),
  'A Worker that misses stop acknowledgement must be terminated before ASIO shared rings are reset'
);
assert.ok(/contextIsolation:\s*true/.test(mainCode), 'main.cjs must set contextIsolation: true');
assert.ok(/nodeIntegration:\s*false/.test(mainCode), 'main.cjs must set nodeIntegration: false');
assert.ok(/sandbox:\s*true/.test(mainCode), 'main.cjs must set sandbox: true');
assert.ok(/webSecurity:\s*true/.test(mainCode), 'main.cjs must set webSecurity: true');
assert.ok(/registerSchemesAsPrivileged/.test(mainCode), 'main.cjs must register privileged app:// scheme');
assert.ok(/protocol\.handle\(/.test(mainCode), 'main.cjs must serve dist/ via protocol.handle');
assert.ok(/relative\(/.test(mainCode), 'main.cjs must guard against path traversal in protocol handler');
assert.ok(/index\.html/.test(mainCode), 'main.cjs must resolve dist/index.html');
assert.ok(/\.protocol\s*===/.test(mainCode) && /\.host\s*===/.test(mainCode), 'main.cjs must validate app:// origin using protocol and host (not Node URL.origin which returns "null")');
assert.ok(/speaker-selection/.test(mainCode), 'main.cjs must allow speaker-selection permission for output routing');
assert.ok(!/new URL\([^)]+\)\.origin/.test(mainCode), 'main.cjs must not use new URL(...).origin for custom app:// scheme');
assert.ok(!/\/app\/applet/.test(mainCode), 'main.cjs must not contain local dev path /app/applet');
assert.ok(!/\/app\/applet/.test(preloadCode), 'preload.cjs must not contain local dev path /app/applet');
assert.ok(/exposeInMainWorld\(["']teac144Desktop["']/.test(preloadCode), 'preload.cjs must expose teac144Desktop bridge');
assert.ok(/exposeInMainWorld\(["']__CASE_NATIVE_AUDIO_BRIDGE__["']/.test(preloadCode), 'preload.cjs must expose __CASE_NATIVE_AUDIO_BRIDGE__ bridge');
assert.ok(!/\b(fs|child_process|net|http|https)\b/.test(preloadCode), 'preload.cjs must not expose Node IO modules');

// 2b. Exercise the bundled DSP Worker lifecycle without a physical ASIO driver.
async function verifyAsioWorkerLifecycle() {
  const ctrlSab = new SharedArrayBuffer(32 * Int32Array.BYTES_PER_ELEMENT);
  const captureSab = new SharedArrayBuffer(6 * 4096 * Float32Array.BYTES_PER_ELEMENT);
  const renderSab = new SharedArrayBuffer(2 * 4096 * Float32Array.BYTES_PER_ELEMENT);
  const worker = new Worker(workerBundlePath, {
    workerData: {
      ctrlSab,
      captureSab,
      renderSab,
      inputChannels: 6,
      outputChannels: 2,
      capacityFrames: 4096,
      deviceSampleRate: 44100,
      projectSampleRate: 44100,
      blockFrames: 256,
    },
  });
  const waitForMessage = (type, timeoutMs) => new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      worker.off('message', onMessage);
      worker.off('error', onError);
    };
    const onMessage = (message) => {
      if (message?.type === 'error' || (message?.type === 'outbound' && message.message?.type === 'error')) {
        cleanup();
        reject(new Error(message.message?.message || message.message || 'DSP Worker reported an error'));
      } else if (message?.type === type) {
        cleanup();
        resolve(message);
      }
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`DSP Worker timed out waiting for "${type}" after ${timeoutMs} ms`));
    }, timeoutMs);
    worker.on('message', onMessage);
    worker.once('error', onError);
  });

  try {
    const ready = await waitForMessage('ready', 15000);
    assert.equal(ready.nativeWaitAvailable, false, 'DSP Worker must not load a native wait addon');
    assert.equal(ready.nativeWaitError, null, 'DSP Worker must initialize without native addon errors');
    // A single idle TEAC DSP core must stay bounded. Catch accidental duplicate cores
    // or runaway initialization allocations before packaging an installer.
    worker.postMessage({ type: 'getForensicSnapshot', requestId: 'startup-memory' });
    const memorySnapshot = await waitForMessage('forensicSnapshot', 5000);
    const workerHeapBytes = memorySnapshot.snapshot?.workerMemory?.heapUsedBytes;
    assert.ok(
      Number.isFinite(workerHeapBytes) && workerHeapBytes < 256 * 1024 * 1024,
      `Idle DSP Worker heap must stay below 256 MiB (got ${workerHeapBytes} bytes)`
    );
    const ctrlView = new Int32Array(ctrlSab);
    const captureView = new Float32Array(captureSab);
    const renderView = new Float32Array(renderSab);
    worker.postMessage({ type: 'start' });
    // Inject one synthetic 256-frame planar capture block into the same SAB ring
    // written by the native ASIO callback. The Worker must poll, consume and render it.
    for (let ch = 0; ch < 6; ch++) {
      captureView.fill(0.125, ch * 4096, ch * 4096 + 256);
    }
    Atomics.store(ctrlView, 8, 256);  // CAPTURE_WRITE_IDX
    Atomics.store(ctrlView, 12, 1);   // CAPTURE_WRITE_SEQ
    const blockDeadline = Date.now() + 3000;
    while ((Atomics.load(ctrlView, 9) >>> 0) < 256 || (Atomics.load(ctrlView, 10) >>> 0) < 256) {
      if (Date.now() >= blockDeadline) {
        throw new Error('DSP Worker did not consume and render the synthetic 256-frame SAB block');
      }
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    assert.equal(Atomics.load(ctrlView, 9) >>> 0, 256, 'DSP Worker must consume exactly one capture block');
    assert.equal(Atomics.load(ctrlView, 10) >>> 0, 256, 'DSP Worker must publish one render block');
    for (let i = 0; i < 256; i++) {
      assert.ok(Number.isFinite(renderView[i]), 'DSP Worker render output must contain finite samples');
      assert.ok(Number.isFinite(renderView[4096 + i]), 'DSP Worker stereo render output must contain finite samples');
    }
    worker.postMessage({ type: 'stop' });
    await waitForMessage('stopAck', 3000);
    console.log('[verify-desktop] OK: DSP Worker ready/start/1ms-poll/stop lifecycle (44.1 kHz / 256).');
  } finally {
    await worker.terminate();
  }
}
await verifyAsioWorkerLifecycle();

// 3. dist/index.html uses relative URLs only
assert.ok(fs.existsSync(distIndexPath), 'Missing dist/index.html (run build:web first)');
const html = fs.readFileSync(distIndexPath, 'utf8');
assert.ok(!/(src|href)=["']\/(assets|docs)\//.test(html), 'dist/index.html must not contain root-absolute /assets/ or /docs/ URLs');
assert.ok(/src=["']\.\/assets\/index-.*\.js["']/.test(html), 'dist/index.html must reference relative ./assets/index-*.js');

// 4. AudioWorklets exist, are self-contained, and use import.meta.url relative resolution
const assetFiles = fs.readdirSync(distAssetsDir);
const teacWorklet = assetFiles.find((f) => /^tascam244Worklet-.*\.js$/.test(f));
const loopbackWorklet = assetFiles.find((f) => /^loopbackProbeWorklet-.*\.js$/.test(f));
assert.ok(teacWorklet, 'Missing bundled tascam244Worklet-*.js in dist/assets/');
assert.ok(loopbackWorklet, 'Missing bundled loopbackProbeWorklet-*.js in dist/assets/');

for (const wf of [teacWorklet, loopbackWorklet]) {
  const wfCode = fs.readFileSync(path.join(distAssetsDir, wf), 'utf8');
  assert.ok(!/\b(import|export)\s*[^;]{0,80}\bfrom\s*["']/.test(wfCode), `${wf} must be self-contained without external imports`);
}

// 5. Required docs copied
assert.ok(fs.existsSync(path.join(distDir, 'docs', 'CASE_v1.0_DOCUMENTO_MAESTRO.pdf')), 'Missing dist/docs/CASE_v1.0_DOCUMENTO_MAESTRO.pdf');
assert.ok(fs.existsSync(path.join(distDir, 'docs', 'CASE_v1.0_DOCUMENTO_MAESTRO.txt')), 'Missing dist/docs/CASE_v1.0_DOCUMENTO_MAESTRO.txt');

// 6. Zero local dev paths or localhost refs in dist/
function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (/\.(html|js|css|json)$/i.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      assert.ok(!text.includes('/app/applet'), `Found /app/applet in ${path.relative(rootDir, full)}`);
      assert.ok(!/localhost:3000|127\.0\.0\.1:3000/.test(text), `Found localhost dev URL in ${path.relative(rootDir, full)}`);
    }
  }
}
scanDir(distDir);

// 7. electron-builder.yml defines shared NSIS + Portable x64 targets
assert.ok(fs.existsSync(builderConfigPath), 'Missing electron-builder.yml');
const builderCfg = fs.readFileSync(builderConfigPath, 'utf8');
assert.ok(/appId:\s*com\.teac144\.autonomo/.test(builderCfg), 'electron-builder.yml missing appId');
assert.ok(/productName:\s*TEAC 144 Autónomo/.test(builderCfg), 'electron-builder.yml missing productName');
assert.ok(/target:\s*nsis/.test(builderCfg), 'electron-builder.yml missing nsis target');
assert.ok(/target:\s*portable/.test(builderCfg), 'electron-builder.yml missing portable target');
assert.ok(/artifactName:\s*TEAC144_SETUP\.exe/.test(builderCfg), 'electron-builder.yml missing TEAC144_SETUP.exe');
assert.ok(/artifactName:\s*TEAC144_PORTABLE\.exe/.test(builderCfg), 'electron-builder.yml missing TEAC144_PORTABLE.exe');
assert.ok(/- dist\/\*\*\/\*/.test(builderCfg), 'electron-builder.yml must include dist/**/*');
assert.ok(/- desktop\/dist\/\*\*\/\*/.test(builderCfg), 'electron-builder.yml must include desktop/dist/**/*');
assert.ok(/asarUnpack:[\s\S]*desktop\/dist\/asioDspWorker\.cjs/.test(builderCfg), 'electron-builder.yml must unpack desktop/dist/asioDspWorker.cjs');
const x64Matches = builderCfg.match(/- x64/g) || [];
assert.ok(x64Matches.length >= 2, 'Both nsis and portable targets must explicitly specify x64');

console.log('[verify-desktop] OK:', JSON.stringify({
  version: pkg.version,
  main: pkg.main,
  teacWorklet,
  loopbackWorklet,
  targets: ['nsis:x64 (TEAC144_SETUP.exe)', 'portable:x64 (TEAC144_PORTABLE.exe)'],
  security: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  devPathsInDist: 0,
}));
