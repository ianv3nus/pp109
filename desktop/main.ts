import { app, BrowserWindow, dialog, ipcMain, protocol, session, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PerformanceObserver } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { DesktopAsioManager } from './asioManager';
import { AsioDiagnosticLogger } from './asioDiagnosticLogger';
import { createPackFolder, getEffectPackSources, loadEffectPackFolder, readChosenPackFolder } from './effectPacks';
import { keepPreviousVersion } from './projectVersions';
import { createTakeRescue, type RescueMeta } from './takeRescue';
import {
  createEmptyCommCounters,
  type ForensicProcessCpuSnapshot,
} from '../src/engine/ForensicInstrumentation';

declare const __TEAC144_APP_COMMIT__: string | undefined;

function getAppCommit(): string {
  try {
    return typeof __TEAC144_APP_COMMIT__ === 'string' && __TEAC144_APP_COMMIT__.length > 0
      ? __TEAC144_APP_COMMIT__
      : 'unknown';
  } catch {
    return 'unknown';
  }
}

const APP_ID = 'com.teac144.autonomo';
const APP_NAME = 'TEAC 144 Autónomo';
const APP_SCHEME = 'app';
const APP_HOST = 'teac144';
const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;
const APP_ENTRY_URL = `${APP_ORIGIN}/index.html`;

const ALLOWED_AUDIO_MIDI_PERMISSIONS = new Set<string>([
  'media',
  'audioCapture',
  'mediaKeySystem',
  'speaker-selection',
  'midi',
  'midiSysex',
]);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
};

// Debe ejecutarse antes de app.whenReady(): evita el bloqueo CORS de origin 'null'
// que Chromium aplica a ES modules, CSS y AudioWorklet sobre file://, sin usar servidores locales.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

app.setName(APP_NAME);
app.setAppUserModelId(APP_ID);

// Permite inicializar Web Audio y AudioWorklet sin bloqueos de política de autoplay en escritorio.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function getDevServerUrl(): string | null {
  if (app.isPackaged) {
    return null;
  }
  const raw = process.env.TEAC144_DEV_URL?.trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function resolveDistDir(): string {
  return path.join(app.getAppPath(), 'dist');
}

function resolveSafeDistFile(distDir: string, requestUrl: string): string | null {
  let pathname: string;
  try {
    const parsed = new URL(requestUrl);
    if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) {
      return null;
    }
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return null;
  }
  const relative = pathname.replace(/^\/+/, '') || 'index.html';
  const normalizedDist = path.resolve(distDir);
  const resolved = path.resolve(normalizedDist, relative);
  const relCheck = path.relative(normalizedDist, resolved);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    return null;
  }
  return resolved;
}

function registerDistProtocol(distDir: string): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const targetPath = resolveSafeDistFile(distDir, request.url);
    if (!targetPath) {
      return new Response('Forbidden', { status: 403 });
    }
    try {
      const data = await fs.promises.readFile(targetPath);
      const ext = path.extname(targetPath).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'no-cache',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

function isAllowedAppOrigin(requestingUrl: string, devServerUrl: string | null): boolean {
  if (!requestingUrl || requestingUrl === 'null') {
    return false;
  }
  try {
    // Node's WHATWG URL.origin returns "null" for non-special schemes like app://,
    // which previously caused every permission check/request for app://teac144 to be denied.
    const parsed = new URL(requestingUrl);
    if (parsed.protocol === `${APP_SCHEME}:` && parsed.host === APP_HOST) {
      return true;
    }
    if (devServerUrl) {
      const devParsed = new URL(devServerUrl);
      if (parsed.protocol === devParsed.protocol && parsed.host === devParsed.host) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function configurePermissions(devServerUrl: string | null): void {
  const defaultSession = session.defaultSession;

  defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    const candidateUrl =
      requestingOrigin && requestingOrigin !== 'null'
        ? requestingOrigin
        : details.securityOrigin && details.securityOrigin !== 'null'
          ? details.securityOrigin
          : details.requestingUrl || (details.isMainFrame ? (webContents?.getURL() ?? '') : '');
    if (!isAllowedAppOrigin(candidateUrl, devServerUrl)) {
      return false;
    }
    if (!ALLOWED_AUDIO_MIDI_PERMISSIONS.has(permission)) {
      return false;
    }
    if (permission === 'media' && details.mediaType === 'video') {
      return false;
    }
    return true;
  });

  defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const securityOrigin =
      'securityOrigin' in details && typeof details.securityOrigin === 'string'
        ? details.securityOrigin
        : '';
    const candidateUrl =
      details.requestingUrl && details.requestingUrl !== 'null'
        ? details.requestingUrl
        : securityOrigin && securityOrigin !== 'null'
          ? securityOrigin
          : details.isMainFrame
            ? webContents.getURL()
            : '';
    if (!isAllowedAppOrigin(candidateUrl, devServerUrl)) {
      callback(false);
      return;
    }
    if (!ALLOWED_AUDIO_MIDI_PERMISSIONS.has(permission)) {
      callback(false);
      return;
    }
    if (permission === 'media' && 'mediaTypes' in details && Array.isArray(details.mediaTypes)) {
      const onlyAudio =
        details.mediaTypes.length === 0 || details.mediaTypes.every((t) => t === 'audio');
      callback(onlyAudio);
      return;
    }
    callback(true);
  });

  defaultSession.setDevicePermissionHandler((details) => {
    if (!isAllowedAppOrigin(details.origin, devServerUrl)) {
      return false;
    }
    return details.deviceType !== 'hid' && details.deviceType !== 'usb';
  });
}

let asioManager: DesktopAsioManager | null = null;
let startupDiagLogger: AsioDiagnosticLogger | null = null;

function getStartupDiagLogger(): AsioDiagnosticLogger {
  if (!startupDiagLogger) {
    startupDiagLogger = new AsioDiagnosticLogger(app.getPath('userData'));
  }
  return startupDiagLogger;
}

function detectDesktopPlatform(): 'windows' | 'macos' | 'linux' | 'unknown' {
  switch (process.platform) {
    case 'win32':
      return 'windows';
    case 'darwin':
      return 'macos';
    case 'linux':
      return 'linux';
    default:
      return 'unknown';
  }
}

function buildIdleNativeStatus(reason: string | null = null): Record<string, unknown> {
  return {
    connected: false,
    hostProcessRunning: true,
    platform: detectDesktopPlatform(),
    buildPlatformSupported: process.platform === 'win32',
    asioSdkCompiled: false,
    state: 'uninitialized',
    selectionMode: 'native-asio-bridge',
    activeBackend: 'web-audioworklet',
    deviceId: null,
    deviceName: null,
    driverName: null,
    sampleRateHz: 48000,
    bufferFrames: 128,
    exclusiveMode: false,
    synchronizedAdcDacCallback: false,
    reportedInputLatencyMs: null,
    reportedOutputLatencyMs: null,
    callbackAvgUs: 0,
    callbackP95Us: 0,
    callbackP99Us: 0,
    callbackMaxUs: 0,
    callbackJitterUs: 0,
    cpuLoadPercent: 0,
    underruns: 0,
    overruns: 0,
    xrunRecoveryCount: 0,
    deviceDisconnectCount: 0,
    dspSynced: false,
    dspExecutionLocation: 'dedicated-dsp-worker-thread',
    zeroAllocRtVerified: true,
    lastError: reason,
    diagnosticLogPath: getStartupDiagLogger().getLogFilePath(),
  };
}

function buildIdleHostInfo() {
  return {
    platform: detectDesktopPlatform(),
    arch: process.arch,
    buildPlatformSupported: process.platform === 'win32',
    asioSdkCompiled: false,
    unavailableReason: 'Inicialización ASIO desactivada al arranque; se carga solo al solicitarlo.',
    candidateBufferSizes: [32, 64, 128, 256, 512, 1024],
  };
}

function ensureAsioManager(): DesktopAsioManager {
  if (!asioManager) {
    asioManager = new DesktopAsioManager(
      app.getAppPath(),
      process.resourcesPath,
      {
        onDspOutbound: (msg) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('teac144:asio:dsp-outbound', msg);
          }
        },
        onStatusChange: (status) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('teac144:asio:status', status);
          }
        },
      },
      app.getPath('userData')
    );
  }
  return asioManager;
}

const projectDirectoryTokens = new Map<string, string>();

const projectRoot = (token: string): string => path.resolve(projectDirectoryTokens.get(token) ?? '');

function resolveProjectDirectoryPath(token: string, relativePath: string): string {
  const root = projectDirectoryTokens.get(token);
  if (!root) throw new Error('La carpeta del proyecto ya no está vinculada. Volvé a seleccionarla.');
  const target = path.resolve(root, String(relativePath || '').replace(/[\\/]+/g, path.sep));
  const relative = path.relative(root, target);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('Ruta de archivo de proyecto no permitida.');
  }
  return target;
}

// Los diálogos de proyecto arrancan donde está la última carpeta de proyecto usada.
const lastProjectsDirFile = () => path.join(app.getPath('userData'), 'ultima-carpeta.json');

function lastProjectsDir(): string | undefined {
  try {
    const { dir } = JSON.parse(fs.readFileSync(lastProjectsDirFile(), 'utf8')) as { dir?: unknown };
    return typeof dir === 'string' && fs.statSync(dir).isDirectory() ? dir : undefined;
  } catch {
    return undefined;
  }
}

function rememberProjectFolder(rootPath: string): void {
  try {
    fs.writeFileSync(lastProjectsDirFile(), JSON.stringify({ dir: path.dirname(rootPath) }));
  } catch (err) {
    console.warn('No se pudo recordar la carpeta de proyectos:', err);
  }
}

function effectPacksDir(): string | null {
  return readChosenPackFolder(app.getPath('userData'));
}

function registerIpcHandlers(): void {
  loadEffectPackFolder(effectPacksDir());
  ipcMain.on('teac144:packs:sources', (event) => {
    event.returnValue = getEffectPackSources();
  });
  const rescue = createTakeRescue(app.getPath('userData'));
  ipcMain.handle('teac144:rescue:write', (_e, meta: RescueMeta, offset: number, data: Float32Array) =>
    rescue.write(meta, offset, data)
  );
  ipcMain.handle('teac144:rescue:list', () => rescue.list());
  ipcMain.handle('teac144:rescue:read', (_e, id: string) => rescue.read(id));
  ipcMain.handle('teac144:rescue:remove', (_e, ids: string[]) => rescue.remove(ids));
  ipcMain.on('teac144:recording-state', (event, recording: boolean) => {
    if (recording) recordingWindows.add(event.sender.id);
    else recordingWindows.delete(event.sender.id);
  });
  ipcMain.handle('teac144:packs:folder', () => effectPacksDir());
  ipcMain.handle('teac144:packs:open-folder', async () => {
    const dir = effectPacksDir();
    return dir ? shell.openPath(dir) : '';
  });
  ipcMain.handle('teac144:packs:choose-folder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: 'Elegí dónde crear la carpeta de efectos',
      defaultPath: effectPacksDir() ?? app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    };
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return res.canceled || !res.filePaths[0] ? null : createPackFolder(app.getPath('userData'), res.filePaths[0]);
  });
  ipcMain.removeHandler('teac144:get-runtime-info');
  ipcMain.removeHandler('teac144:project:choose-directory');
  ipcMain.removeHandler('teac144:project:create-project');
  ipcMain.removeHandler('teac144:project:choose-project-file');
  ipcMain.removeHandler('teac144:project:read-text');
  ipcMain.removeHandler('teac144:project:read-binary');
  ipcMain.removeHandler('teac144:project:write-text');
  ipcMain.removeHandler('teac144:project:write-binary');
  ipcMain.removeHandler('teac144:project:list-files');
  ipcMain.removeHandler('teac144:project:exists');
  ipcMain.removeHandler('teac144:project:delete-file');
  ipcMain.handle('teac144:get-runtime-info', () => ({
    appName: APP_NAME,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle('teac144:project:choose-directory', async () => {
    const options = {
      title: 'Elegir carpeta del proyecto TEAC 144',
      defaultPath: lastProjectsDir(),
      properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>,
    };
    const result =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return null;
    const rootPath = path.resolve(result.filePaths[0]);
    const token = randomUUID();
    projectDirectoryTokens.set(token, rootPath);
    rememberProjectFolder(rootPath);
    return { token, displayPath: rootPath };
  });
  ipcMain.handle('teac144:project:create-project', async () => {
    const options = {
      title: 'Guardar proyecto: escribí el nombre',
      buttonLabel: 'Guardar',
      defaultPath: lastProjectsDir(),
    };
    const result =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    // Lo escrito es el nombre del proyecto: se crea una carpeta y un archivo con ese nombre.
    const rootPath = path.resolve(result.filePath).replace(/\.case$/i, '');
    const existing = await fs.promises.stat(rootPath).catch(() => null);
    if (existing && !existing.isDirectory()) {
      throw new Error('Ya hay un archivo con ese nombre. Elegí otro nombre.');
    }
    const token = randomUUID();
    projectDirectoryTokens.set(token, rootPath);
    rememberProjectFolder(rootPath);
    return { token, displayPath: rootPath, sessionFileName: `${path.basename(rootPath)}.case` };
  });
  ipcMain.handle('teac144:project:choose-project-file', async () => {
    const options = {
      title: 'Abrir proyecto: elegí el archivo .case (está en la carpeta Session del proyecto)',
      properties: ['openFile'] as Array<'openFile'>,
      filters: [{ name: 'Proyecto TEAC 144', extensions: ['case', 'json'] }],
      defaultPath: lastProjectsDir(),
    };
    const result =
      mainWindow && !mainWindow.isDestroyed()
        ? await dialog.showOpenDialog(mainWindow, options)
        : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = path.resolve(result.filePaths[0]);
    const fileName = path.basename(filePath);
    if (/\.caseproj\.json$/i.test(fileName)) {
      return { portableName: fileName, portableText: await fs.promises.readFile(filePath, 'utf8') };
    }
    const sessionDir = path.dirname(filePath);
    if (!/\.case$/i.test(fileName) || path.basename(sessionDir).toLowerCase() !== 'session') {
      throw new Error('Elegí el archivo .case que está dentro de la carpeta Session del proyecto.');
    }
    const rootPath = path.dirname(sessionDir);
    const token = randomUUID();
    projectDirectoryTokens.set(token, rootPath);
    rememberProjectFolder(rootPath);
    return { token, displayPath: rootPath, sessionFileName: fileName };
  });
  ipcMain.handle('teac144:project:read-text', async (_event, args: { token: string; relativePath: string }) => {
    try { return await fs.promises.readFile(resolveProjectDirectoryPath(args.token, args.relativePath), 'utf8'); }
    catch (err) { if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null; throw err; }
  });
  ipcMain.handle('teac144:project:read-binary', async (_event, args: { token: string; relativePath: string }) => {
    try {
      const data = await fs.promises.readFile(resolveProjectDirectoryPath(args.token, args.relativePath));
      return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    } catch (err) { if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null; throw err; }
  });
  ipcMain.handle('teac144:project:write-text', async (_event, args: { token: string; relativePath: string; content: string }) => {
    const target = resolveProjectDirectoryPath(args.token, args.relativePath);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    const content = Buffer.from(String(args.content ?? ''), 'utf8');
    if (!(await keepPreviousVersion(projectRoot(args.token), target, content))) return;
    await fs.promises.writeFile(target, content);
  });
  ipcMain.handle('teac144:project:write-binary', async (_event, args: { token: string; relativePath: string; data: Uint8Array | ArrayBuffer }) => {
    const target = resolveProjectDirectoryPath(args.token, args.relativePath);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    const data = Buffer.from(args.data as Uint8Array);
    if (!(await keepPreviousVersion(projectRoot(args.token), target, data))) return;
    await fs.promises.writeFile(target, data);
  });
  ipcMain.handle('teac144:project:list-files', async (_event, args: { token: string; relativePath: string }) => {
    const target = resolveProjectDirectoryPath(args.token, args.relativePath);
    try {
      const entries = await fs.promises.readdir(target, { withFileTypes: true });
      return entries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort();
    } catch (err) { if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return []; throw err; }
  });
  ipcMain.handle('teac144:project:exists', async (_event, args: { token: string; relativePath: string }) => {
    try { await fs.promises.access(resolveProjectDirectoryPath(args.token, args.relativePath)); return true; }
    catch { return false; }
  });
  ipcMain.handle('teac144:project:delete-file', async (_event, args: { token: string; relativePath: string }) => {
    const target = resolveProjectDirectoryPath(args.token, args.relativePath);
    await keepPreviousVersion(projectRoot(args.token), target, null);
    await fs.promises.rm(target, { force: true });
  });

  const channels = [
    'teac144:asio:host-info',
    'teac144:asio:enumerate',
    'teac144:asio:capabilities',
    'teac144:asio:status',
    'teac144:asio:start',
    'teac144:asio:stop',
    'teac144:asio:recover',
    'teac144:asio:control-panel',
    'teac144:asio:loopback-probe',
    'teac144:asio:diag-info',
    'teac144:asio:open-log-folder',
    'teac144:asio:open-log-file',
    'teac144:forensic:set-enabled',
    'teac144:forensic:reset',
    'teac144:forensic:snapshot',
    'teac144:forensic:export',
  ];
  for (const ch of channels) {
    ipcMain.removeHandler(ch);
  }
  ipcMain.removeAllListeners('teac144:asio:dsp-inbound');

  // Read-only startup/polling handlers MUST stay lazy and never load the native ASIO addon.
  ipcMain.handle('teac144:asio:host-info', () =>
    asioManager ? asioManager.getHostInfo() : buildIdleHostInfo()
  );
  ipcMain.handle('teac144:asio:capabilities', () =>
    asioManager ? asioManager.getCapabilities() : null
  );
  ipcMain.handle('teac144:asio:status', () =>
    asioManager ? asioManager.getStatus() : buildIdleNativeStatus(null)
  );
  ipcMain.handle('teac144:asio:stop', () =>
    asioManager ? asioManager.stopStream() : buildIdleNativeStatus(null)
  );
  ipcMain.handle('teac144:asio:recover', () => {
    if (!asioManager) {
      const error = 'No hay ningún dispositivo ASIO inicializado en esta sesión.';
      return { ok: false, status: buildIdleNativeStatus(error), error };
    }
    try {
      return asioManager.recoverDevice();
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      getStartupDiagLogger().log('ERROR', 'ipc-recover', error);
      return { ok: false, status: buildIdleNativeStatus(error), error };
    }
  });

  // Explicit user-initiated ASIO operations load the native manager on demand and never throw to renderer.
  ipcMain.handle('teac144:asio:enumerate', async () => {
    try {
      return await ensureAsioManager().enumerateDevices();
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      getStartupDiagLogger().log('ERROR', 'ipc-enumerate', error);
      return [];
    }
  });
  ipcMain.handle(
    'teac144:asio:start',
    async (_event, config: { deviceId?: string; sampleRateHz: number; preferredBufferFrames: number; channelCount?: number }) => {
      try {
        return await ensureAsioManager().configureAndStart(config);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        getStartupDiagLogger().log('ERROR', 'ipc-start', error);
        return { ok: false, status: buildIdleNativeStatus(error), error };
      }
    }
  );
  ipcMain.handle('teac144:asio:control-panel', async () => {
    if (!asioManager) {
      return {
        ok: false,
        status: buildIdleNativeStatus(null),
        error: 'No hay ningún driver ASIO activo para abrir el panel de control.',
      };
    }
    try {
      return await asioManager.openControlPanel();
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      getStartupDiagLogger().log('ERROR', 'ipc-control-panel', error);
      return { ok: false, status: buildIdleNativeStatus(error), error };
    }
  });
  ipcMain.handle(
    'teac144:asio:loopback-probe',
    async (
      _event,
      req: {
        inputChannelIndex: number;
        outputChannelIndex: number;
        probeSignal: Float32Array;
        sampleRateHz: number;
        preSilenceSamples: number;
        totalCaptureSamples: number;
      }
    ) => {
      if (!asioManager) {
        return {
          ok: false,
          captured: new Float32Array(0),
          sampleRateHz: req.sampleRateHz,
          bufferFrames: 128,
          backend: 'native-asio-bridge',
          driverName: '',
          deviceName: '',
          emitStartSampleIndex: 0,
          underrunsDuringProbe: 0,
          overrunsDuringProbe: 0,
          error: 'El stream ASIO no está activo para ejecutar el loopback físico.',
        };
      }
      try {
        return await asioManager.runNativeLoopbackProbe(req);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        getStartupDiagLogger().log('ERROR', 'ipc-loopback-probe', error);
        return {
          ok: false,
          captured: new Float32Array(0),
          sampleRateHz: req.sampleRateHz,
          bufferFrames: 128,
          backend: 'native-asio-bridge',
          driverName: '',
          deviceName: '',
          emitStartSampleIndex: 0,
          underrunsDuringProbe: 0,
          overrunsDuringProbe: 0,
          error,
        };
      }
    }
  );
  ipcMain.handle('teac144:asio:diag-info', () => getStartupDiagLogger().getInfo(150));
  ipcMain.handle('teac144:asio:open-log-folder', async () => {
    const dir = getStartupDiagLogger().getLogsDir();
    try {
      fs.mkdirSync(dir, { recursive: true });
      const err = await shell.openPath(dir);
      return { ok: err === '', path: dir, error: err || null };
    } catch (e) {
      return { ok: false, path: dir, error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('teac144:asio:open-log-file', async () => {
    const file = getStartupDiagLogger().materializeLogFile();
    try {
      const err = await shell.openPath(file);
      return { ok: err === '', path: file, error: err || null };
    } catch (e) {
      return { ok: false, path: file, error: e instanceof Error ? e.message : String(e) };
    }
  });
  ipcMain.handle('teac144:forensic:set-enabled', (_event, enabled: boolean) => {
    const next = Boolean(enabled);
    setMainForensicEnabled(next);
    asioManager?.setForensicEnabled(next);
    return { ok: true, enabled: next };
  });
  ipcMain.handle('teac144:forensic:reset', () => {
    resetMainForensicCpuSamples();
    asioManager?.resetForensicStats();
    return { ok: true };
  });
  ipcMain.handle('teac144:forensic:snapshot', async () => {
    const worker = asioManager ? await asioManager.getForensicWorkerSnapshot(1500) : null;
    const asioNative = asioManager
      ? asioManager.getForensicAsioNativeSnapshot()
      : {
          available: false,
          deviceState: 'unavailable',
          deviceName: null,
          driverName: null,
          sampleRateHz: 48000,
          bufferFrames: 128,
          callbackAvgUs: 0,
          callbackP50Us: null,
          callbackP95Us: 0,
          callbackP99Us: 0,
          callbackMaxUs: 0,
          callbackJitterUs: 0,
          underruns: 0,
          overruns: 0,
          duplexBlocksProcessed: null,
          limitations: ['ASIO manager no inicializado en esta sesión.'],
        };
    const ipc = asioManager
      ? asioManager.getForensicIpcCounters()
      : {
          ipcWorkerToMainCount: 0,
          ipcWorkerToMainBytes: 0,
          ipcMainToRendererCount: 0,
          ipcMainToRendererBytes: 0,
          ipcRendererToMainCount: 0,
          ipcRendererToMainBytes: 0,
        };
    const comm = worker ? { ...worker.comm, ...ipc } : { ...createEmptyCommCounters(), ...ipc };
    const mem = process.memoryUsage();
    return {
      worker,
      asioNative,
      processCpu: buildMainProcessCpuSnapshot(),
      comm,
      windowMinimized: mainWindow && !mainWindow.isDestroyed() ? mainWindow.isMinimized() : null,
      metadata: {
        appCommit: getAppCommit(),
        electronVersion: process.versions.electron ?? null,
        nodeVersion: process.versions.node ?? null,
        osPlatform: os.platform(),
        osRelease: os.release(),
        arch: os.arch(),
        userAgent: null,
      },
      mainMemory: {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        externalBytes: mem.external,
        gcEvents: mainGcEvents,
        gcTotalMs: mainGcTotalMs,
      },
    };
  });
  ipcMain.handle(
    'teac144:forensic:export',
    (_event, payload: { report: unknown; csv: string; markdown: string; filePrefix?: string }) => {
      const dir = path.join(app.getPath('userData'), 'forensic-reports');
      const rawPrefix = String(payload?.filePrefix ?? 'teac144-forensic')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 64);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const base = path.join(dir, `${rawPrefix}-${stamp}`);
      try {
        fs.mkdirSync(dir, { recursive: true });
        const jsonPath = `${base}.json`;
        const csvPath = `${base}.csv`;
        const mdPath = `${base}.md`;
        fs.writeFileSync(jsonPath, JSON.stringify(payload.report, null, 2), 'utf8');
        fs.writeFileSync(csvPath, String(payload.csv ?? ''), 'utf8');
        fs.writeFileSync(mdPath, String(payload.markdown ?? ''), 'utf8');
        return { ok: true, dir, files: [jsonPath, csvPath, mdPath], error: null };
      } catch (e) {
        return {
          ok: false,
          dir,
          files: [],
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }
  );
  ipcMain.on('teac144:asio:dsp-inbound', (_event, msg: unknown) => {
    asioManager?.recordForensicInboundMessage(msg);
    asioManager?.sendDspMessage(msg);
  });
}

let mainForensicEnabled = false;
let mainForensicCpuTimer: NodeJS.Timeout | null = null;
let mainGcObserver: PerformanceObserver | null = null;
let mainGcEvents = 0;
let mainGcTotalMs = 0;
let cpuMainSum = 0;
let cpuRendererSum = 0;
let cpuGpuSum = 0;
let cpuWorkerSum = 0;
let cpuSampleCount = 0;

function resetMainForensicCpuSamples(): void {
  cpuMainSum = 0;
  cpuRendererSum = 0;
  cpuGpuSum = 0;
  cpuWorkerSum = 0;
  cpuSampleCount = 0;
  mainGcEvents = 0;
  mainGcTotalMs = 0;
}

function sampleMainProcessCpu(): void {
  try {
    const metrics = app.getAppMetrics();
    let main = 0;
    let renderer = 0;
    let gpu = 0;
    let worker = 0;
    for (let i = 0; i < metrics.length; i++) {
      const m = metrics[i];
      const pct = Number(m.cpu?.percentCPUUsage) || 0;
      if (m.type === 'Browser') {
        main += pct;
      } else if (m.type === 'Tab') {
        renderer += pct;
      } else if (m.type === 'GPU') {
        gpu += pct;
      } else if (m.type === 'Utility') {
        worker += pct;
      }
    }
    cpuMainSum += main;
    cpuRendererSum += renderer;
    cpuGpuSum += gpu;
    cpuWorkerSum += worker;
    cpuSampleCount += 1;
  } catch {
    // Ignore transient process metrics errors
  }
}

function setMainForensicEnabled(enabled: boolean): void {
  mainForensicEnabled = enabled;
  if (mainForensicCpuTimer) {
    clearInterval(mainForensicCpuTimer);
    mainForensicCpuTimer = null;
  }
  if (mainGcObserver) {
    try {
      mainGcObserver.disconnect();
    } catch {
      // ignore
    }
    mainGcObserver = null;
  }
  if (enabled) {
    resetMainForensicCpuSamples();
    sampleMainProcessCpu();
    mainForensicCpuTimer = setInterval(sampleMainProcessCpu, 1000);
    try {
      mainGcObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries();
        for (let i = 0; i < entries.length; i++) {
          mainGcEvents += 1;
          mainGcTotalMs += entries[i].duration;
        }
      });
      mainGcObserver.observe({ entryTypes: ['gc'] });
    } catch {
      mainGcObserver = null;
    }
  }
}

function buildMainProcessCpuSnapshot(): ForensicProcessCpuSnapshot {
  if (mainForensicEnabled && cpuSampleCount === 0) {
    sampleMainProcessCpu();
  }
  const limitations: string[] = [
    'app.getAppMetrics() agrupa worker_threads dentro del proceso Main (Browser) en Node/Electron; la CPU aislada del worker DSP solo está disponible por separado vía thread-timing o si corre en proceso Utility.',
  ];
  if (cpuSampleCount === 0) {
    return {
      mainPercent: null,
      rendererPercent: null,
      gpuPercent: null,
      workerPercent: null,
      totalPercent: null,
      sampleCount: 0,
      limitations,
    };
  }
  const mainPercent = cpuMainSum / cpuSampleCount;
  const rendererPercent = cpuRendererSum / cpuSampleCount;
  const gpuPercent = cpuGpuSum / cpuSampleCount;
  const workerPercent = cpuWorkerSum / cpuSampleCount;
  return {
    mainPercent,
    rendererPercent,
    gpuPercent,
    workerPercent: workerPercent > 0 ? workerPercent : null,
    totalPercent: mainPercent + rendererPercent + gpuPercent + workerPercent,
    sampleCount: cpuSampleCount,
    limitations,
  };
}

let mainWindow: BrowserWindow | null = null;

const recordingWindows = new Set<number>();

function createMainWindow(): BrowserWindow {
  const devServerUrl = getDevServerUrl();
  const preloadPath = path.join(__dirname, 'preload.cjs');

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: APP_NAME,
    backgroundColor: '#111215',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  let windowShown = false;
  const showWindowSafely = () => {
    if (windowShown || win.isDestroyed()) return;
    windowShown = true;
    win.show();
  };
  const showFallbackTimer = setTimeout(showWindowSafely, 3500);
  win.once('ready-to-show', () => {
    clearTimeout(showFallbackTimer);
    showWindowSafely();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppOrigin(targetUrl, devServerUrl)) {
      event.preventDefault();
    }
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    getStartupDiagLogger().log('ERROR', 'renderer', 'render-process-gone', {
      reason: details.reason,
      exitCode: details.exitCode,
    });
  });

  const contentsId = win.webContents.id;
  win.on('close', (event) => {
    if (!recordingWindows.has(contentsId)) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Seguir grabando', 'Cerrar igual'],
      defaultId: 0,
      cancelId: 0,
      message: 'Estás grabando.',
      detail: 'Si cerrás ahora, la toma en curso se pierde. Frená la grabación antes de cerrar.',
    });
    if (choice === 0) event.preventDefault();
    else recordingWindows.delete(contentsId);
  });

  win.on('unresponsive', () => {
    getStartupDiagLogger().log('WARN', 'renderer', 'BrowserWindow became unresponsive');
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (errorCode === -3) {
      return;
    }
    getStartupDiagLogger().log('ERROR', 'renderer', 'did-fail-load', {
      errorCode,
      errorDescription,
      validatedURL,
    });
    dialog.showErrorBox(
      APP_NAME,
      `No se pudo cargar la aplicación (${errorCode}: ${errorDescription}).\nOrigen: ${validatedURL}`
    );
  });

  win.on('closed', () => {
    clearTimeout(showFallbackTimer);
    mainWindow = null;
  });

  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    const distDir = resolveDistDir();
    const distIndexPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(distIndexPath)) {
      dialog.showErrorBox(
        APP_NAME,
        `No se encontró el archivo compilado dist/index.html en:\n${distIndexPath}`
      );
      app.quit();
      return win;
    }
    void win.loadURL(APP_ENTRY_URL);
  }

  mainWindow = win;
  return win;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    try {
      // Que otros programas no le quiten la CPU al motor de audio.
      os.setPriority(process.pid, os.constants.priority.PRIORITY_HIGH);
    } catch {
      // Sin permiso se sigue con la prioridad normal.
    }
    const devServerUrl = getDevServerUrl();
    if (!devServerUrl) {
      registerDistProtocol(resolveDistDir());
    }
    configurePermissions(devServerUrl);
    registerIpcHandlers();
    getStartupDiagLogger().log('INFO', 'startup', 'TEAC 144 window startup (lazy ASIO mode; Web Audio ready)', {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron ?? null,
    });
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  process.on('uncaughtException', (err) => {
    getStartupDiagLogger().log('ERROR', 'main-uncaught', err?.message || String(err));
  });

  process.on('unhandledRejection', (reason) => {
    getStartupDiagLogger().log(
      'ERROR',
      'main-unhandled-rejection',
      reason instanceof Error ? reason.message : String(reason)
    );
  });

  app.on('before-quit', () => {
    asioManager?.dispose();
    asioManager = null;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
