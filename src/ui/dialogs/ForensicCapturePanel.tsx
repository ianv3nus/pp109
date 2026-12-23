import React from 'react';
import {
  FORENSIC_WINDOWS_SCENARIOS,
  type ForensicReport,
} from '../../engine/ForensicInstrumentation';

export interface ForensicCaptureController {
  setForensicEnabled: (enabled: boolean) => Promise<void>;
  resetForensicStats: () => Promise<void>;
  buildForensicReport: (options?: {
    scenarioId?: string | null;
    scenarioLabel?: string | null;
    ecoUiEnabled?: boolean | null;
    partialCapture?: boolean;
    targetCaptureDurationMs?: number;
    captureDurationMsOverride?: number;
  }) => Promise<ForensicReport>;
  exportForensicReport: (options?: {
    scenarioId?: string | null;
    scenarioLabel?: string | null;
    ecoUiEnabled?: boolean | null;
    filePrefix?: string;
    precomputedReport?: ForensicReport;
  }) => Promise<{
    report: ForensicReport;
    csv: string;
    markdown: string;
    saved: { ok: boolean; dir: string; files: string[]; error: string | null } | null;
  }>;
  getEcoUiEnabled: () => boolean;
}

interface ForensicCapturePanelProps {
  controller: ForensicCaptureController;
  activeBackend: string;
  deviceName: string | null;
  sampleRateHz: number;
  bufferFrames: number | null;
}

type CapturePhase = 'detenido' | 'calentamiento' | 'capturando' | 'exportando';

const WARMUP_MS = 10_000;
const CAPTURE_MS = 60_000;

const PHASE_LABEL: Record<CapturePhase, string> = {
  detenido: 'DETENIDO',
  calentamiento: 'CALENTAMIENTO',
  capturando: 'CAPTURANDO',
  exportando: 'EXPORTANDO',
};

function fmtUs(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/D';
  return `${val.toFixed(0)} µs`;
}

export const ForensicCapturePanel: React.FC<ForensicCapturePanelProps> = ({
  controller,
  activeBackend,
  deviceName,
  sampleRateHz,
  bufferFrames,
}) => {
  const [scenarioId, setScenarioId] = React.useState<string>(FORENSIC_WINDOWS_SCENARIOS[0].id);
  const [phase, setPhase] = React.useState<CapturePhase>('detenido');
  const [elapsedMs, setElapsedMs] = React.useState<number>(0);
  const [lastReport, setLastReport] = React.useState<ForensicReport | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const timerRef = React.useRef<number | null>(null);
  const phaseRef = React.useRef<CapturePhase>('detenido');
  const phaseStartMsRef = React.useRef<number>(0);
  const captureStartMsRef = React.useRef<number>(0);
  const activeScenarioRef = React.useRef<string>(scenarioId);
  const finishingRef = React.useRef<boolean>(false);

  const selectedScenario =
    FORENSIC_WINDOWS_SCENARIOS.find((s) => s.id === scenarioId) ?? FORENSIC_WINDOWS_SCENARIOS[0];
  const isAsioNative = activeBackend === 'native-asio-bridge';

  const clearUiTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const finalizeCapture = React.useCallback(
    async (partial: boolean, durationOverrideMs?: number) => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      clearUiTimer();
      const sc =
        FORENSIC_WINDOWS_SCENARIOS.find((s) => s.id === activeScenarioRef.current) ??
        FORENSIC_WINDOWS_SCENARIOS[0];
      const finalDurationMs =
        durationOverrideMs !== undefined
          ? Math.max(0, durationOverrideMs)
          : captureStartMsRef.current > 0
            ? Math.max(0, performance.now() - captureStartMsRef.current)
            : 0;
      setPhase('detenido');
      phaseRef.current = 'detenido';
      setElapsedMs(finalDurationMs);
      try {
        const report = await controller.buildForensicReport({
          scenarioId: sc.id,
          scenarioLabel: sc.label,
          ecoUiEnabled: controller.getEcoUiEnabled(),
          partialCapture: partial,
          targetCaptureDurationMs: CAPTURE_MS,
          captureDurationMsOverride: finalDurationMs,
        });
        await controller.setForensicEnabled(false);
        setLastReport(report);
        setErrorMsg(null);
        setStatusMsg(
          partial
            ? `Captura parcial conservada (${(finalDurationMs / 1000).toFixed(1)} s). Lista para exportar.`
            : `Captura completa (${(finalDurationMs / 1000).toFixed(1)} s). Lista para exportar.`
        );
      } catch (err) {
        await controller.setForensicEnabled(false).catch(() => undefined);
        setErrorMsg(err instanceof Error ? err.message : String(err));
      } finally {
        finishingRef.current = false;
      }
    },
    [clearUiTimer, controller]
  );

  React.useEffect(() => {
    return () => {
      clearUiTimer();
      if (phaseRef.current === 'calentamiento' || phaseRef.current === 'capturando') {
        void controller.setForensicEnabled(false).catch(() => undefined);
      }
    };
  }, [clearUiTimer, controller]);

  const handleStart = async () => {
    if (phase !== 'detenido') return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (!isAsioNative) {
      setErrorMsg(
        `Backend activo: ${activeBackend}. La captura forense Fase 1B requiere ASIO nativo (native-asio-bridge).`
      );
      return;
    }

    activeScenarioRef.current = scenarioId;
    setLastReport(null);
    setElapsedMs(0);

    try {
      await controller.setForensicEnabled(true);
      await controller.resetForensicStats();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      return;
    }

    const startNow = performance.now();
    phaseStartMsRef.current = startNow;
    captureStartMsRef.current = 0;
    phaseRef.current = 'calentamiento';
    setPhase('calentamiento');
    setStatusMsg(
      `Calentamiento 10 s · ${selectedScenario.id} · ${deviceName ?? 'ASIO'} · ${sampleRateHz} Hz / ${bufferFrames ?? 'N/D'} muestras.`
    );

    let switchingToCapture = false;
    timerRef.current = window.setInterval(() => {
      const now = performance.now();
      if (phaseRef.current === 'calentamiento') {
        const dt = now - phaseStartMsRef.current;
        setElapsedMs(Math.min(WARMUP_MS, dt));
        if (dt >= WARMUP_MS && !switchingToCapture) {
          switchingToCapture = true;
          void controller
            .resetForensicStats()
            .then(() => {
              if (phaseRef.current !== 'calentamiento') return;
              const capStart = performance.now();
              phaseStartMsRef.current = capStart;
              captureStartMsRef.current = capStart;
              phaseRef.current = 'capturando';
              setPhase('capturando');
              setElapsedMs(0);
              setStatusMsg(`Capturando 60 s · ${activeScenarioRef.current}...`);
            })
            .catch((err) => {
              clearUiTimer();
              phaseRef.current = 'detenido';
              setPhase('detenido');
              setErrorMsg(err instanceof Error ? err.message : String(err));
              void controller.setForensicEnabled(false).catch(() => undefined);
            });
        }
      } else if (phaseRef.current === 'capturando') {
        const dt = now - captureStartMsRef.current;
        setElapsedMs(Math.min(CAPTURE_MS, dt));
        if (dt >= CAPTURE_MS) {
          void finalizeCapture(false, dt);
        }
      }
    }, 200);
  };

  const handleStop = async () => {
    if (phase === 'calentamiento') {
      clearUiTimer();
      phaseRef.current = 'detenido';
      setPhase('detenido');
      setElapsedMs(0);
      await controller.setForensicEnabled(false).catch(() => undefined);
      setStatusMsg('Captura detenida durante el calentamiento (sin muestras de captura).');
      return;
    }
    if (phase === 'capturando') {
      const dt = captureStartMsRef.current > 0 ? performance.now() - captureStartMsRef.current : 0;
      await finalizeCapture(true, dt);
    }
  };

  const handleExport = async () => {
    if (!lastReport || phase !== 'detenido') return;
    setErrorMsg(null);
    phaseRef.current = 'exportando';
    setPhase('exportando');
    try {
      const res = await controller.exportForensicReport({
        scenarioId: lastReport.scenarioId,
        scenarioLabel: lastReport.scenarioLabel,
        ecoUiEnabled: lastReport.ecoUiEnabled,
        filePrefix: lastReport.scenarioId ?? 'teac144-forensic',
        precomputedReport: lastReport,
      });
      if (res.saved?.ok) {
        setStatusMsg(`Exportado en ${res.saved.dir} (${res.saved.files.length} archivos: JSON/CSV/MD).`);
      } else if (res.saved && !res.saved.ok) {
        setErrorMsg(`Error al exportar: ${res.saved.error ?? 'desconocido'}`);
      } else {
        setStatusMsg('Informe generado en memoria (exportación a disco solo disponible en Electron).');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      phaseRef.current = 'detenido';
      setPhase('detenido');
    }
  };

  const handleReset = async () => {
    if (phase === 'exportando') return;
    if (phase === 'calentamiento' || phase === 'capturando') {
      clearUiTimer();
      phaseRef.current = 'detenido';
      setPhase('detenido');
      await controller.setForensicEnabled(false).catch(() => undefined);
    }
    await controller.resetForensicStats().catch(() => undefined);
    setElapsedMs(0);
    setLastReport(null);
    setErrorMsg(null);
    setStatusMsg('Estadísticas forenses reiniciadas.');
  };

  const busy = phase === 'calentamiento' || phase === 'capturando';
  const targetSec =
    phase === 'calentamiento'
      ? WARMUP_MS / 1000
      : phase === 'capturando'
        ? CAPTURE_MS / 1000
        : lastReport?.targetCaptureDurationMs
          ? lastReport.targetCaptureDurationMs / 1000
          : CAPTURE_MS / 1000;

  const dspStats = lastReport?.worker?.workletProcess ?? lastReport?.workletOnly?.workletProcess;
  const wakeP99 = lastReport?.worker?.wakeLatency.p99Us ?? null;
  const flushMax =
    lastReport?.worker?.worklet.flushDirtyChunks.maxUs ??
    lastReport?.workletOnly?.flushDirtyChunks.maxUs ??
    null;

  return (
    <div
      style={{ borderColor: 'var(--case-border-muted)' }}
      className="pt-2.5 border-t flex flex-col gap-2"
      data-testid="forensic-capture-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold text-[10.5px]">
            Captura Forense ASIO (Fase 1B · 10 s + 60 s)
          </span>
          <span
            style={{
              backgroundColor:
                phase === 'capturando'
                  ? 'var(--case-danger)'
                  : phase === 'calentamiento'
                    ? 'var(--case-accent-2)'
                    : phase === 'exportando'
                      ? 'var(--case-accent)'
                      : 'var(--case-panel-soft)',
              color:
                phase === 'capturando'
                  ? 'var(--case-danger-ink)'
                  : phase === 'calentamiento'
                    ? 'var(--case-accent-2-ink)'
                    : phase === 'exportando'
                      ? 'var(--case-accent-ink)'
                      : 'var(--case-ink-muted)',
              borderColor: 'var(--case-border-muted)',
            }}
            className="px-1.5 py-0.5 text-[9.5px] font-mono font-bold border rounded-[2px]"
            data-testid="forensic-capture-phase"
          >
            {PHASE_LABEL[phase]}
          </span>
        </div>
        <span className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--case-ink-muted)' }}>
          {sampleRateHz} Hz · buf {bufferFrames ?? 'N/D'} ·{' '}
          {isAsioNative ? deviceName ?? 'ASIO activo' : `no-ASIO (${activeBackend})`} ·{' '}
          <strong>
            {(elapsedMs / 1000).toFixed(1)} s / {targetSec.toFixed(0)} s
          </strong>
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-[10px] font-mono">
          <span style={{ color: 'var(--case-ink-muted)' }}>Escenario:</span>
          <select
            value={scenarioId}
            disabled={busy || phase === 'exportando'}
            onChange={(e) => setScenarioId(e.target.value)}
            data-testid="forensic-scenario-select"
            style={{
              backgroundColor: 'var(--case-panel-soft)',
              borderColor: 'var(--case-border-muted)',
              color: 'var(--case-ink)',
            }}
            className="px-1.5 py-1 border text-[10px] font-mono rounded-[2px]"
          >
            {FORENSIC_WINDOWS_SCENARIOS.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.id} — {sc.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busy || phase === 'exportando'}
            onClick={() => void handleStart()}
            data-testid="forensic-start-btn"
            style={
              isAsioNative && !busy
                ? { backgroundColor: 'var(--case-ok)', color: 'var(--case-ok-ink)', borderColor: 'var(--case-ok)' }
                : undefined
            }
            className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            Iniciar captura
          </button>
          <button
            type="button"
            disabled={!busy}
            onClick={() => void handleStop()}
            data-testid="forensic-stop-btn"
            className="case-drawn-btn px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            Detener captura
          </button>
          <button
            type="button"
            disabled={!lastReport || phase !== 'detenido'}
            onClick={() => void handleExport()}
            data-testid="forensic-export-btn"
            className="case-drawn-btn-accent px-2 py-1 text-[10px] font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            Exportar informe
          </button>
          <button
            type="button"
            disabled={phase === 'exportando'}
            onClick={() => void handleReset()}
            data-testid="forensic-reset-btn"
            className="case-drawn-btn px-2 py-1 text-[10px] font-mono cursor-pointer disabled:opacity-50"
          >
            Reiniciar estadísticas
          </button>
        </div>
      </div>

      <div style={{ color: 'var(--case-ink-muted)' }} className="font-mono text-[9.5px]">
        {selectedScenario.instructions}
      </div>

      {errorMsg && (
        <div
          style={{
            borderColor: 'var(--case-danger)',
            color: 'var(--case-danger)',
          }}
          className="case-panel-soft border px-2 py-1 font-mono text-[10px]"
          data-testid="forensic-capture-error"
        >
          {errorMsg}
        </div>
      )}

      {statusMsg && !errorMsg && (
        <div
          style={{ color: 'var(--case-ink)' }}
          className="font-mono text-[10px]"
          data-testid="forensic-capture-status"
        >
          {statusMsg}
        </div>
      )}

      {lastReport && (
        <div
          className="grid grid-cols-2 md:grid-cols-4 gap-1.5 font-mono text-[10px] tabular-nums"
          data-testid="forensic-capture-summary"
        >
          <div className="case-panel-soft p-1.5">
            <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
              DSP p50 / p95 / p99 / MAX
            </div>
            <div className="font-bold">
              {fmtUs(dspStats?.p50Us)} / {fmtUs(dspStats?.p95Us)} / {fmtUs(dspStats?.p99Us)} /{' '}
              {fmtUs(dspStats?.maxUs)}
            </div>
          </div>
          <div className="case-panel-soft p-1.5">
            <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
              WAKE p99 / ASIO p99
            </div>
            <div className="font-bold">
              {fmtUs(wakeP99)} /{' '}
              {lastReport.asioNative.available ? fmtUs(lastReport.asioNative.callbackP99Us) : 'N/D'}
            </div>
          </div>
          <div className="case-panel-soft p-1.5">
            <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
              MISSES / XRUNS / FLUSH MAX
            </div>
            <div className="font-bold">
              {dspStats?.overBudgetCount ?? 0} /{' '}
              {lastReport.asioNative.available
                ? `${lastReport.asioNative.underruns}u/${lastReport.asioNative.overruns}o`
                : 'N/D'}{' '}
              / {fmtUs(flushMax)}
            </div>
          </div>
          <div className="case-panel-soft p-1.5">
            <div style={{ color: 'var(--case-ink-muted)' }} className="text-[9px]">
              CORRELACIÓN FLUSH → SLOW
            </div>
            <div className="font-bold">
              {lastReport.correlation
                ? `solap: ${lastReport.correlation.overlappingFlushDuringSlowBlock} · ≤10ms: ${lastReport.correlation.precededByFlushWithin10ms} · ≤50ms: ${lastReport.correlation.precededByFlushWithin50ms} / ${lastReport.correlation.dspSlowOrMissCount}`
                : 'N/D'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
