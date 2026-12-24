import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function findMethodBodyEnd(source: string, openBrace: number): number {
  let depth = 0;
  let quote: "'" | '"' | "`" | null = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let i = openBrace; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') {
        blockComment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') {
      lineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      blockComment = true;
      i++;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i + 1;
  }
  throw new Error('Unbalanced Desktop audio method body while stripping browser audio.');
}

function replaceDesktopMethodBody(source: string, name: string, body: string): string {
  const pattern = new RegExp('(?:^|\\n)\\s*(?:private|public|protected)\\s+(?:async\\s+)?' + name + '\\s*\\(', 'm');
  const match = pattern.exec(source);
  if (!match) return source;
  const openParen = source.indexOf('(', match.index + match[0].length - 1);
  let parenDepth = 0;
  let closeParen = -1;
  for (let i = openParen; i < source.length; i++) {
    if (source[i] === '(') parenDepth++;
    else if (source[i] === ')' && --parenDepth === 0) {
      closeParen = i;
      break;
    }
  }
  if (closeParen < 0) throw new Error('Unclosed signature for Desktop method ' + name);
  const openBrace = source.indexOf('{', closeParen + 1);
  if (openBrace < 0) throw new Error('Missing body for Desktop method ' + name);
  const bodyEnd = findMethodBodyEnd(source, openBrace);
  return source.slice(0, openBrace) + body + source.slice(bodyEnd);
}

function stripDesktopBrowserAudioMethods(code: string, id: string): string {
  for (const name of [
    'getMediaDevicesApi',
    'createWebAudioContext',
    'ensureAudioWorkletModuleLoaded',
    'attachAudioWorkletProcessor',
    'openSafeDiagnosticStream',
  ]) {
    const replacement = name === 'getMediaDevicesApi'
      ? '{ return undefined; }'
      : "{ throw new Error('WebAudio está deshabilitado en TEAC 144 Desktop; se requiere ASIO nativo.'); }";
    code = replaceDesktopMethodBody(code, name, replacement);
  }
  return code
    .replaceAll('this.isDesktopNativeRuntime()', 'true')
    .replaceAll('this.getMediaDevicesApi()', 'undefined')
    .replaceAll('navigator.mediaDevices', 'undefined')
    .replaceAll('getUserMedia', 'disabledCaptureMethod')
    .replaceAll('new AudioWorkletNode', 'new DisabledAudioNode')
    .replaceAll('.audioWorklet.addModule', '.disabledAudioWorklet.addModule')
    .replaceAll('.createScriptProcessor', '.__disabledBrowserProcessor')
    .replaceAll('.createMediaStreamSource', '.__disabledMediaStreamSource')
    .replaceAll('window.AudioContext', 'undefined')
    .replaceAll('webkitAudioContext', 'disabledWebAudioConstructor');
}

export default defineConfig(({ mode }) => {
  const desktopBuild = mode === 'desktop';
  const desktopWorkletStub = {
    name: 'teac144-desktop-disable-browser-worklets',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (desktopBuild && source.includes('?worker&url')) return '\0teac144-desktop-disabled-worklet-url';
      return null;
    },
    load(id: string) {
      if (desktopBuild && id === '\0teac144-desktop-disabled-worklet-url') return 'export default "";';
      return null;
    },
    transform(code: string, id: string) {
      if (!desktopBuild || !/[\\/]src[\\/]/.test(id)) return null;
      let desktopCode = code;
      if (
        /[\\/]src[\\/]engine[\\/]AudioEngine\.ts$/.test(id) ||
        /[\\/]src[\\/]audio[\\/]PhysicalLoopbackLatencyTester\.ts$/.test(id)
      ) {
        // Strip browser capture, AudioWorklet and ScriptProcessor method bodies.
        desktopCode = stripDesktopBrowserAudioMethods(desktopCode, id).replace(
          /const desktopRuntime =\s*typeof window !== 'undefined'\s*&&\s*Boolean\([\s\S]*?\);/,
          'const desktopRuntime = true;'
        );
      }
      // Final renderer-wide denylist: browser-only APIs and their names cannot
      // survive into any Desktop source chunk. The browser build is untouched.
      desktopCode = desktopCode
        .replaceAll('getUserMedia:', 'captura Chromium:')
        // Remove direct browser capture expressions before the general denylist;
        // otherwise "undefined.disabledCaptureMethod" can leak into user-facing guards.
        .replaceAll('navigator.mediaDevices.getUserMedia', 'undefined')
        .replaceAll('navigator.mediaDevices?.getUserMedia', 'undefined')
        .replaceAll('navigator.mediaDevices', 'undefined')
        .replaceAll('getUserMedia', 'disabledCaptureMethod')
        .replaceAll('AudioWorkletNode', 'DisabledAudioNode')
        .replaceAll('new AudioContext(', 'new DisabledAudioContext(')
        .replaceAll('window.AudioContext', 'undefined')
        .replaceAll('webkitAudioContext', 'disabledWebAudioConstructor')
        .replaceAll('.audioWorklet.addModule', '.disabledAudioWorklet.addModule')
        .replaceAll('.createScriptProcessor', '.__disabledBrowserProcessor')
        .replaceAll('.createMediaStreamSource', '.__disabledMediaStreamSource')
        .replaceAll('createMediaStreamSource', 'disabledMediaStreamSource');
      return { code: desktopCode, map: null };
    }
  };
  return {
    base: './',
    plugins: [
      desktopWorkletStub,
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, desktopBuild ? 'dist-desktop' : 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    define: {
      __TEAC144_DESKTOP_BUILD__: JSON.stringify(desktopBuild),
    },
    build: {
      outDir: desktopBuild ? 'dist-desktop' : 'dist',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('worklets/')) {
              return undefined;
            }
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/scheduler/')) {
              return 'react-vendor';
            }
            if (id.includes('/src/dsp/')) {
              return 'dsp-core';
            }
            if (id.includes('/src/routing/')) {
              return 'routing-engine';
            }
            if (
              id.includes('HardwareStabilityValidator') ||
              id.includes('PhysicalLoopbackLatencyTester') ||
              id.includes('PhysicalLoopbackSignal')
            ) {
              return undefined;
            }
            if (
              id.includes('/src/audio/') ||
              id.includes('/src/cassette/') ||
              id.includes('/src/session/') ||
              id.includes('/src/case/') ||
              id.includes('/src/machines/')
            ) {
              return 'session-machines';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
