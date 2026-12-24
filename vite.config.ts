import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import ts from 'typescript/lib/typescript.js';

function stripDesktopBrowserAudioMethods(code: string, id: string): string {
  const sourceFile = ts.createSourceFile(id, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Array<{ start: number; end: number; replacement: string }> = [];
  const disabledMethods = new Set([
    'createWebAudioContext',
    'ensureAudioWorkletModuleLoaded',
    'attachAudioWorkletProcessor',
  ]);
  const browserAudioApi = /(?:navigator\.mediaDevices|\.getUserMedia\b|new AudioWorkletNode|\.audioWorklet\.addModule|\.createScriptProcessor\b|\.createMediaStreamSource\b)/;

  const visit = (node: ts.Node): void => {
    if (ts.isMethodDeclaration(node) && node.body) {
      const name = node.name.getText(sourceFile);
      const body = node.body.getText(sourceFile);
      if (name === 'ensureAudioInputDevices') {
        ts.forEachChild(node, visit);
        return;
      }
      if (name === 'getMediaDevicesApi') {
        edits.push({
          start: node.body.getStart(sourceFile),
          end: node.body.getEnd(),
          replacement: '{ return undefined; }',
        });
      } else if (disabledMethods.has(name) || browserAudioApi.test(body)) {
        edits.push({
          start: node.body.getStart(sourceFile),
          end: node.body.getEnd(),
          replacement: "{ throw new Error('WebAudio está deshabilitado en TEAC 144 Desktop; se requiere ASIO nativo.'); }",
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    code = code.slice(0, edit.start) + edit.replacement + code.slice(edit.end);
  }
  return code.replaceAll('this.isDesktopNativeRuntime()', 'true')
    .replaceAll('this.getMediaDevicesApi()', 'undefined')
    .replaceAll('getUserMedia', 'disabledCaptureMethod');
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
      if (!desktopBuild) return null;
      if (
        /[\\/]src[\\/]engine[\\/]AudioEngine\.ts$/.test(id) ||
        /[\\/]src[\\/]audio[\\/]PhysicalLoopbackLatencyTester\.ts$/.test(id)
      ) {
        // Strip browser capture, AudioWorklet and ScriptProcessor method bodies
        // from the packaged Desktop renderer. Native DSP remains in the ASIO worker.
        const stripped = stripDesktopBrowserAudioMethods(code, id);
        const desktopLoopbackGuard = stripped.replace(
          /const desktopRuntime =\s*typeof window !== 'undefined'\s*&&\s*Boolean\([\s\S]*?\);/,
          'const desktopRuntime = true;'
        );
        return { code: desktopLoopbackGuard, map: null };
      }
      return null;
    },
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
