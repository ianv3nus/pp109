import React, { useEffect, useMemo, useState } from 'react';
import {
  formatMeterDb,
  METER_CALIBRATION,
  StageMeterTelemetry,
  zeroVuRelativePeakToDbfs,
} from '../../dsp/metering/ChannelMeter';
import { NOMINAL_0VU_INTERNAL } from '../../dsp/preamps/ChannelPreampFactory';
import type { EngineLiveTelemetry } from '../../engine/AudioEngine';
import {
  getUiMetersIntervalMs,
  nowMs,
  useLowPowerVisualMode,
} from '../../app/useUiLiveTelemetry';
import { useClipLatch } from './useClipLatch';

export interface InputLedSegmentDef {
  id: string;
  scaleLabel?: string;
  thresholdDb: number;
  litColor: string;
  dimColor: string;
  isClip?: boolean;
}

/**
 * Escala LED vertical con las etiquetas y zonas de color del VU (ámbar a -6 VU, rojo desde 0 VU;
 * los umbrales están en dBFS). Nivel INPUT (pre-fader / pre-EQ / pre-grabación):
 *  - 0 VU nominal (-20.0 dBFS pico interno) corresponde al LED verde `-20`
 *  - +20 dB de headroom hasta 0 dBFS / saturación (`CLIP`)
 */
export const INPUT_LED_SEGMENTS: ReadonlyArray<InputLedSegmentDef> = [
  {
    id: 'clip',
    scaleLabel: 'OL',
    thresholdDb: -0.2,
    litColor: 'var(--case-danger)',
    dimColor: 'rgba(217, 54, 43, 0.22)',
    isClip: true,
  },
  {
    id: '-3',
    thresholdDb: -3.05,
    litColor: 'var(--case-vu-red)',
    dimColor: 'rgba(191, 38, 27, 0.20)',
  },
  {
    id: '-6',
    scaleLabel: '+14',
    thresholdDb: -6.05,
    litColor: 'var(--case-vu-red)',
    dimColor: 'rgba(191, 38, 27, 0.20)',
  },
  {
    id: '-10',
    thresholdDb: -10,
    litColor: 'var(--case-vu-red)',
    dimColor: 'rgba(191, 38, 27, 0.20)',
  },
  {
    id: '-14',
    thresholdDb: -14,
    litColor: 'var(--case-vu-red)',
    dimColor: 'rgba(191, 38, 27, 0.20)',
  },
  {
    id: '-20',
    scaleLabel: '0VU',
    thresholdDb: -20,
    litColor: 'var(--case-vu-red)',
    dimColor: 'rgba(191, 38, 27, 0.20)',
  },
  {
    id: '-26',
    thresholdDb: -26,
    litColor: 'var(--case-accent-2)',
    dimColor: 'rgba(217, 155, 38, 0.18)',
  },
  {
    id: '-32',
    thresholdDb: -32,
    litColor: 'var(--case-ok)',
    dimColor: 'rgba(37, 133, 75, 0.16)',
  },
  {
    id: '-40',
    scaleLabel: '-20',
    thresholdDb: -40,
    litColor: 'var(--case-ok)',
    dimColor: 'rgba(37, 133, 75, 0.15)',
  },
  {
    id: 'sig',
    thresholdDb: -54,
    litColor: 'var(--case-ok)',
    dimColor: 'rgba(37, 133, 75, 0.14)',
  },
];

/** Colores del modo de bajo consumo, con las mismas zonas que los normales. */
export function ecoLedColor(segment: { id: string; isClip?: boolean }): string {
  if (segment.isClip || ['-3', '-6', '-10', '-14', '-20'].includes(segment.id)) return '#ef4444';
  return segment.id === '-26' ? '#eab308' : '#22c55e';
}

export interface ComputedLedMeterState {
  instantDb: number;
  peakDb: number;
  clipLit: boolean;
  highestPeakIdx: number;
  segments: Array<{
    id: string;
    lit: boolean;
    peakHold: boolean;
    litColor: string;
    dimColor: string;
    scaleLabel?: string;
    isClip?: boolean;
  }>;
}

export function computeLedMeterState(
  meter: StageMeterTelemetry,
  fallbackSignalLevel = 0
): ComputedLedMeterState {
  const fallbackRatio =
    fallbackSignalLevel > 0 ? fallbackSignalLevel / NOMINAL_0VU_INTERNAL : 0;
  const effectiveInstant = Math.max(meter.instant, fallbackRatio);
  const effectivePeak = Math.max(meter.peak, fallbackRatio);

  const instantDb = zeroVuRelativePeakToDbfs(effectiveInstant);
  const peakDb = zeroVuRelativePeakToDbfs(effectivePeak);
  const clipLit = Boolean(meter.clip || (Number.isFinite(peakDb) && peakDb >= -0.2));

  let highestPeakIdx = -1;
  if (Number.isFinite(peakDb)) {
    for (let i = 0; i < INPUT_LED_SEGMENTS.length; i++) {
      const seg = INPUT_LED_SEGMENTS[i];
      if (seg.isClip) {
        if (clipLit) {
          highestPeakIdx = i;
          break;
        }
      } else if (peakDb >= seg.thresholdDb) {
        highestPeakIdx = i;
        break;
      }
    }
  } else if (clipLit) {
    highestPeakIdx = 0;
  }

  const segments = INPUT_LED_SEGMENTS.map((seg, i) => {
    const lit = seg.isClip
      ? clipLit
      : Number.isFinite(instantDb) && instantDb >= seg.thresholdDb;
    const peakHold = !lit && highestPeakIdx === i;
    return {
      id: seg.id,
      lit,
      peakHold,
      litColor: seg.litColor,
      dimColor: seg.dimColor,
      scaleLabel: seg.scaleLabel,
      isClip: seg.isClip,
    };
  });

  return {
    instantDb,
    peakDb,
    clipLit,
    highestPeakIdx,
    segments,
  };
}

/**
 * Zero-allocation visual signature for LED meter change detection.
 * Avoids building segment arrays on throttled or unchanged telemetry ticks.
 */
export function computeLedMeterSignature(
  meter: StageMeterTelemetry,
  fallbackSignalLevel = 0
): string {
  const fallbackRatio =
    fallbackSignalLevel > 0 ? fallbackSignalLevel / NOMINAL_0VU_INTERNAL : 0;
  const effectiveInstant = meter.instant >= fallbackRatio ? meter.instant : fallbackRatio;
  const effectivePeak = meter.peak >= fallbackRatio ? meter.peak : fallbackRatio;

  const instantDb = zeroVuRelativePeakToDbfs(effectiveInstant);
  const peakDb = zeroVuRelativePeakToDbfs(effectivePeak);
  const clipLit = Boolean(meter.clip || (Number.isFinite(peakDb) && peakDb >= -0.2));
  const instFinite = Number.isFinite(instantDb);
  const peakFinite = Number.isFinite(peakDb);

  let litMask = 0;
  let highestPeakIdx = -1;
  for (let i = 0; i < INPUT_LED_SEGMENTS.length; i++) {
    const seg = INPUT_LED_SEGMENTS[i];
    if (seg.isClip) {
      if (clipLit) {
        litMask |= 1 << i;
        if (highestPeakIdx === -1) highestPeakIdx = i;
      }
    } else {
      if (instFinite && instantDb >= seg.thresholdDb) litMask |= 1 << i;
      if (highestPeakIdx === -1 && peakFinite && peakDb >= seg.thresholdDb) {
        highestPeakIdx = i;
      }
    }
  }
  const instQ = instFinite && instantDb > -59.5 ? Math.round(instantDb * 2) : -1200;
  return `${litMask}|${highestPeakIdx}|${clipLit ? 1 : 0}|${instQ}`;
}

function isMeterClipLit(meter: StageMeterTelemetry, fallbackSignalLevel = 0): boolean {
  if (meter.clip) return true;
  const fallbackRatio =
    fallbackSignalLevel > 0 ? fallbackSignalLevel / NOMINAL_0VU_INTERNAL : 0;
  const effectivePeak = meter.peak >= fallbackRatio ? meter.peak : fallbackRatio;
  const peakDb = zeroVuRelativePeakToDbfs(effectivePeak);
  return Number.isFinite(peakDb) && peakDb >= -0.2;
}

const ChannelInputScaleLabels = React.memo<{
  segments: ComputedLedMeterState['segments'];
  clipLit: boolean;
  eco?: boolean;
}>(({ segments, clipLit, eco = false }) => (
  <div className="flex-1 min-w-0 flex flex-col justify-between py-[0.5px]">
    {segments.map((seg) => (
      <span
        key={seg.id}
        style={{
          color: seg.isClip
            ? clipLit
              ? '#ef4444'
              : eco
                ? '#9ca3af'
                : 'rgba(217, 54, 43, 0.85)'
            : seg.lit || seg.peakHold
              ? 'var(--case-well-ink)'
              : 'var(--case-well-muted)',
        }}
        className={`block flex-1 text-[5.5px] font-mono leading-none flex items-center whitespace-nowrap ${
          seg.isClip || seg.id === '-20' ? 'font-bold' : ''
        }`}
      >
        {seg.scaleLabel ?? ''}
      </span>
    ))}
  </div>
));

export interface ChannelInputLedMeterProps {
  channelNumber: number;
  initialMeter: StageMeterTelemetry;
  subscribeLiveTelemetry?: (cb: (live: EngineLiveTelemetry) => void) => () => void;
  subscribeChannelInputSignal?: (
    channelIndex: number,
    cb: (level: number) => void
  ) => () => void;
  enableFallbackSignal?: boolean;
  fallbackSignalLevel?: number;
  sourceLabel?: string;
  darkPanel?: boolean;
}

export const ChannelInputLedMeter: React.FC<ChannelInputLedMeterProps> = React.memo(({
  channelNumber,
  initialMeter,
  subscribeLiveTelemetry,
  subscribeChannelInputSignal,
  enableFallbackSignal = true,
  fallbackSignalLevel = 0,
  sourceLabel,
  darkPanel = false,
}) => {
  const lowPowerMode = useLowPowerVisualMode();
  const [meter, setMeter] = useState<StageMeterTelemetry>(initialMeter);
  const [liveFallbackSignal, setLiveFallbackSignal] = useState<number>(
    enableFallbackSignal ? fallbackSignalLevel : 0
  );
  const meterRef = React.useRef(meter);
  meterRef.current = meter;
  const fallbackRef = React.useRef(liveFallbackSignal);
  fallbackRef.current = liveFallbackSignal;
  const enableFallbackRef = React.useRef(enableFallbackSignal);
  enableFallbackRef.current = enableFallbackSignal;
  const lastVisualCommitTsRef = React.useRef<number>(-Infinity);
  const pendingCommitRef = React.useRef<boolean>(false);

  useEffect(() => {
    if (pendingCommitRef.current) {
      pendingCommitRef.current = false;
      lastVisualCommitTsRef.current = nowMs();
    }
  }, [meter, liveFallbackSignal]);

  useEffect(() => {
    meterRef.current = initialMeter;
    setMeter(initialMeter);
  }, [
    initialMeter.instant,
    initialMeter.vu,
    initialMeter.peak,
    initialMeter.clip,
  ]);

  useEffect(() => {
    const nextFallback = enableFallbackSignal ? fallbackSignalLevel : 0;
    fallbackRef.current = nextFallback;
    setLiveFallbackSignal(nextFallback);
  }, [enableFallbackSignal, fallbackSignalLevel]);

  useEffect(() => {
    if (!subscribeChannelInputSignal || !enableFallbackSignal) {
      if (!enableFallbackSignal && fallbackRef.current !== 0) {
        fallbackRef.current = 0;
        setLiveFallbackSignal(0);
      }
      return;
    }
    const idx = channelNumber - 1;
    return subscribeChannelInputSignal(idx, (level) => {
      if (fallbackRef.current === level) return;
      const prevSig = computeLedMeterSignature(meterRef.current, fallbackRef.current);
      const nextSig = computeLedMeterSignature(meterRef.current, level);
      if (prevSig === nextSig) return;
      const clipChanged =
        isMeterClipLit(meterRef.current, level) !==
        isMeterClipLit(meterRef.current, fallbackRef.current);
      const now = nowMs();
      if (
        !pendingCommitRef.current &&
        !clipChanged &&
        level > 0.002 &&
        now - lastVisualCommitTsRef.current < getUiMetersIntervalMs()
      ) {
        return;
      }
      pendingCommitRef.current = true;
      fallbackRef.current = level;
      setLiveFallbackSignal(level);
    });
  }, [subscribeChannelInputSignal, enableFallbackSignal, channelNumber]);

  useEffect(() => {
    if (!subscribeLiveTelemetry) return;
    const idx = channelNumber - 1;
    return subscribeLiveTelemetry((live) => {
      const next = live.telemetry.channelMeters[idx]?.input;
      if (!next) return;
      const prev = meterRef.current;
      if (
        prev.instant === next.instant &&
        prev.peak === next.peak &&
        prev.clip === next.clip
      ) {
        return;
      }
      const fb = enableFallbackRef.current ? fallbackRef.current : 0;
      if (computeLedMeterSignature(prev, fb) === computeLedMeterSignature(next, fb)) {
        return;
      }
      const clipTransition = isMeterClipLit(next, fb) !== isMeterClipLit(prev, fb);
      const droppedToSilence = prev.instant > 0.002 && next.instant <= 0.002;
      const now = nowMs();
      if (
        !pendingCommitRef.current &&
        !clipTransition &&
        !droppedToSilence &&
        now - lastVisualCommitTsRef.current < getUiMetersIntervalMs()
      ) {
        return;
      }
      pendingCommitRef.current = true;
      const cloned = { ...next };
      meterRef.current = cloned;
      setMeter(cloned);
    });
  }, [subscribeLiveTelemetry, channelNumber]);

  const effectiveFallback = enableFallbackSignal ? liveFallbackSignal : 0;
  const [clipHeld, resetClip] = useClipLatch(isMeterClipLit(meter, effectiveFallback));
  const computed = useMemo(
    () => computeLedMeterState(clipHeld ? { ...meter, clip: true } : meter, effectiveFallback),
    [meter, effectiveFallback, clipHeld]
  );
  const ariaValueNow = Number.isFinite(computed.instantDb)
    ? Math.max(-60, Math.min(0, Number(computed.instantDb.toFixed(1))))
    : -60;
  const readoutText = computed.clipLit
    ? 'CLIP'
    : Number.isFinite(computed.instantDb) && computed.instantDb > -59.5
      ? formatMeterDb(computed.instantDb - METER_CALIBRATION.zeroVuDbfsPeakReference)
      : '-∞';

  return (
    <div
      role="meter"
      data-testid={`channel-${channelNumber}-input-led-meter`}
      data-clip={computed.clipLit ? 'true' : 'false'}
      data-source={sourceLabel ?? ''}
      onClick={resetClip}
      aria-label={`Medidor LED INPUT canal ${channelNumber}${sourceLabel ? ` (${sourceLabel})` : ''}`}
      aria-valuemin={-60}
      aria-valuemax={0}
      aria-valuenow={ariaValueNow}
      title={`CH ${channelNumber} INPUT LED${sourceLabel ? ` · Fuente: ${sourceLabel}` : ''}\nInst: ${formatMeterDb(computed.instantDb)} dBFS · Pico: ${formatMeterDb(computed.peakDb)} dBFS${computed.clipLit ? ' · CLIP' : ''}\n(Etapa INPUT independiente de RECORD)${clipHeld ? '\nClic para borrar el clip' : ''}`}
      className="flex flex-col items-center select-none shrink-0 w-[34px]"
    >
      <div
        style={{
          backgroundColor: lowPowerMode ? '#0b0e12' : 'var(--case-well)',
          borderColor: computed.clipLit
            ? '#ef4444'
            : lowPowerMode
              ? '#3a414c'
              : 'var(--case-border)',
          contain: 'layout style paint',
        }}
        className={`w-full h-[110px] border p-[2px] flex items-stretch gap-[2px] ${
          lowPowerMode ? '' : 'rounded-[3px]'
        }`}
      >
        {/* Barra vertical de 10 LEDs INPUT */}
        <div className="w-[10px] flex flex-col justify-between gap-[1.5px] py-[1px]">
          {computed.segments.map((seg) => {
            const active = seg.lit || seg.peakHold;
            const ecoLitColor = ecoLedColor(seg);
            return (
              <span
                key={seg.id}
                data-led-id={seg.id}
                data-lit={active ? 'true' : 'false'}
                style={{
                  backgroundColor: lowPowerMode
                    ? active
                      ? ecoLitColor
                      : '#1c2128'
                    : active
                      ? seg.litColor
                      : seg.dimColor,
                  opacity: lowPowerMode ? 1 : seg.peakHold && !seg.lit ? 0.85 : 1,
                }}
                className={`block w-full flex-1 ${lowPowerMode ? '' : 'rounded-[1px]'}`}
              />
            );
          })}
        </div>

        {/* Escala visual clara dBFS / 0VU / CLIP */}
        <ChannelInputScaleLabels
          segments={computed.segments}
          clipLit={computed.clipLit}
          eco={lowPowerMode}
        />
      </div>

      {/* Lectura compacta alineada con el fader */}
      <div className="flex flex-col items-center mt-0">
        <span
          style={{
            color: computed.clipLit
              ? 'var(--case-danger)'
              : darkPanel
                ? '#94a3b8'
                : 'var(--case-face-ink-muted)',
          }}
          className={`text-[8px] font-mono tabular-nums leading-none mb-0.5 ${
            computed.clipLit ? 'font-bold' : ''
          }`}
        >
          {readoutText}
        </span>
        <span
          style={{ color: darkPanel ? '#f1f5f9' : 'var(--case-face-ink)' }}
          className="text-[8px] font-display font-bold tracking-[0.06em] uppercase leading-none whitespace-nowrap"
        >
          INPUT
        </span>
      </div>
    </div>
  );
});
