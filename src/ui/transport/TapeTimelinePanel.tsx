import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CassetteState } from '../../cassette/Cassette';
import {
  EMPTY_TRACK_SIGNAL_ACTIVITY,
  TrackSignalActivityTuple,
} from '../../cassette/TapeActivity';
import type { EngineLiveTelemetry } from '../../engine/AudioEngine';
import type { LoopRangeState, TransportSnapshot } from '../../session/Session';
import type { TrackState } from '../../session/Track';
import {
  getUiTimelineIntervalMs,
  nowMs,
  useLowPowerVisualMode,
} from '../../app/useUiLiveTelemetry';

export interface TapeTimelinePanelProps {
  cassette?: CassetteState | null;
  transport: TransportSnapshot;
  subscribeLiveTelemetry?: (cb: (live: EngineLiveTelemetry) => void) => () => void;
  tracks?: readonly TrackState[];
  signalActivity?: TrackSignalActivityTuple;
  loop?: LoopRangeState;
  loopError?: string | null;
  nominalSpeedMetersPerSec: number;
  /** Desvío de velocidad activo (rueda PITCH): cambia los tiempos que se muestran, no el contador. */
  pitchFraction?: number;
  counterDigits?: 3 | 4;
  counterTextOverride?: string;
  formatCounterText?: (positionMeters: number, zeroReferenceMeters: number) => string;
  onSeekMeters?: (targetMeters: number) => void;
  onSetLoopIn?: (meters: number | null) => void;
  onSetLoopOut?: (meters: number | null) => void;
  onClearLoop?: () => void;
  onToggleLoop?: () => void;
  /** 'default' matches CassetteBay244 (.case-panel); 'clarion' / 'yamaha' style as recessed dark bay */
  variant?: 'default' | 'clarion' | 'yamaha';
}

const FALLBACK_TRACKS: readonly Pick<TrackState, 'id' | 'recordings'>[] = [
  { id: 1, recordings: [] },
  { id: 2, recordings: [] },
  { id: 3, recordings: [] },
  { id: 4, recordings: [] },
];

export function formatTimelineMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeEffectiveSpanMeters(
  timelineRangeMode: 'recording' | 'tape',
  maxRecordedMeters: number,
  totalTapeMeters: number,
  safeSpeedMps: number,
  positionMeters: number
): number {
  if (timelineRangeMode === 'tape' || maxRecordedMeters <= 0) {
    return totalTapeMeters;
  }
  const minWindowMeters = safeSpeedMps * 15;
  return Math.min(
    totalTapeMeters,
    Math.max(maxRecordedMeters * 1.15, positionMeters * 1.05, minWindowMeters)
  );
}

function isTransportRecOrReady(state: TransportSnapshot['state']): boolean {
  return state === 'RECORD' || state === 'RECORD_READY' || state === 'RECORD_PAUSE';
}

function formatHeadLabel(headEngagement: number): 'ACOPLADO' | 'PAUSA' | 'RETIRADO' {
  return headEngagement > 0.9 ? 'ACOPLADO' : headEngagement > 0.3 ? 'PAUSA' : 'RETIRADO';
}

const TimelineStaticGridLines = React.memo<{ eco?: boolean }>(({ eco = false }) => {
  if (eco) return null;
  return (
    <>
      <div
        style={{ backgroundColor: 'var(--case-border-muted)' }}
        className="pointer-events-none absolute inset-y-0 left-1/4 w-px opacity-50"
      />
      <div
        style={{ backgroundColor: 'var(--case-border-muted)' }}
        className="pointer-events-none absolute inset-y-0 left-1/2 w-px opacity-50"
      />
      <div
        style={{ backgroundColor: 'var(--case-border-muted)' }}
        className="pointer-events-none absolute inset-y-0 left-3/4 w-px opacity-50"
      />
    </>
  );
});

interface TimelineTrackLanesProps {
  resolvedTracks: readonly Pick<TrackState, 'id' | 'recordings'>[];
  signalActivity: TrackSignalActivityTuple;
  effectiveSpanMeters: number;
  timelineRangeMode: 'recording' | 'tape';
}

const TimelineTrackLanes = React.memo<TimelineTrackLanesProps>(
  ({ resolvedTracks, signalActivity, effectiveSpanMeters, timelineRangeMode }) => {
    const safeSpan = Math.max(0.01, effectiveSpanMeters);
    const minWidthPct = timelineRangeMode === 'tape' ? 0.28 : 0.14;
    return (
      <>
        {resolvedTracks.map((tr, trIdx) => {
          const segs = signalActivity[trIdx] ?? [];
          return (
            <div
              key={tr.id}
              data-testid={`timeline-track-${tr.id}`}
              data-active-segments={segs.length}
              style={{ backgroundColor: 'var(--case-timeline-neutral, var(--case-panel-2))' }}
              className="relative h-3 w-full rounded-[1px] overflow-hidden"
            >
              <span
                style={{ color: 'var(--case-ink-muted)' }}
                className="pointer-events-none absolute left-0.5 top-1/2 -translate-y-1/2 text-[8px] font-mono font-bold leading-none z-10"
              >
                {tr.id}
              </span>
              {/* Sectores grabados (tomas), aunque contengan silencio */}
              {tr.recordings.map((reg) => {
                const leftPct = (reg.startPosition / safeSpan) * 100;
                if (leftPct > 100) return null;
                const widthPct = Math.min(
                  100 - leftPct,
                  Math.max(minWidthPct, ((reg.endPosition - reg.startPosition) / safeSpan) * 100)
                );
                return (
                  <div
                    key={reg.id}
                    data-testid={`timeline-track-${tr.id}-region`}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor:
                        reg.generation > 1 ? 'var(--case-accent)' : 'var(--case-ok)',
                    }}
                    className="absolute top-0 bottom-0 opacity-40"
                  />
                );
              })}
              {segs.map((seg, sIdx) => {
                const leftPct = (seg.startMeters / safeSpan) * 100;
                if (leftPct > 100) return null;
                const rawWidthPct = ((seg.endMeters - seg.startMeters) / safeSpan) * 100;
                const widthPct = Math.min(100 - leftPct, Math.max(minWidthPct, rawWidthPct));
                return (
                  <div
                    key={`${tr.id}-${sIdx}-${seg.startMeters.toFixed(4)}`}
                    data-testid={`timeline-track-${tr.id}-seg`}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor:
                        seg.generation > 1 ? 'var(--case-accent)' : 'var(--case-ok)',
                    }}
                    className="absolute top-0 bottom-0 opacity-95"
                  />
                );
              })}
            </div>
          );
        })}
      </>
    );
  }
);

interface TimelineTimeReadoutHandle {
  updatePosition: (nextMeters: number) => void;
}

interface TimelineLiveTimeReadoutProps {
  initialPositionMeters: number;
  scrubMeters: number | null;
  safeSpeedMps: number;
  effectiveSpanMeters: number;
}

const TimelineLiveTimeReadout = React.memo(
  forwardRef<TimelineTimeReadoutHandle, TimelineLiveTimeReadoutProps>(
    ({ initialPositionMeters, scrubMeters, safeSpeedMps, effectiveSpanMeters }, ref) => {
      const computeKey = useCallback(
        (m: number) => {
          const secs = Math.max(0, Math.floor(Math.max(0, m) / safeSpeedMps));
          const decM = Math.round(Math.max(0, m) * 10);
          return `${secs}|${decM}`;
        },
        [safeSpeedMps]
      );

      const [liveMeters, setLiveMeters] = useState(initialPositionMeters);
      const lastKeyRef = useRef<string>(computeKey(initialPositionMeters));

      useEffect(() => {
        const nextKey = computeKey(initialPositionMeters);
        if (lastKeyRef.current !== nextKey) {
          lastKeyRef.current = nextKey;
          setLiveMeters(initialPositionMeters);
        }
      }, [initialPositionMeters, computeKey]);

      useImperativeHandle(
        ref,
        () => ({
          updatePosition: (nextMeters: number) => {
            const nextKey = computeKey(nextMeters);
            if (lastKeyRef.current === nextKey) return;
            lastKeyRef.current = nextKey;
            setLiveMeters(nextMeters);
          },
        }),
        [computeKey]
      );

      const displayedMeters = scrubMeters !== null ? scrubMeters : liveMeters;
      const elapsedSeconds = displayedMeters / safeSpeedMps;
      const spanSeconds = effectiveSpanMeters / safeSpeedMps;

      return (
        <>
          <span style={{ color: 'var(--case-accent)' }} className="font-bold">
            {formatTimelineMmSs(elapsedSeconds)} / {formatTimelineMmSs(spanSeconds)}
          </span>
          <span className="hidden 2xl:inline">
            ({displayedMeters.toFixed(1)} m / {effectiveSpanMeters.toFixed(1)} m)
          </span>
        </>
      );
    }
  )
);

interface TimelineHeadStatusHandle {
  updateEngagement: (nextEngagement: number) => void;
}

interface TimelineLiveHeadStatusProps {
  initialHeadEngagement: number;
}

const TimelineLiveHeadStatus = React.memo(
  forwardRef<TimelineHeadStatusHandle, TimelineLiveHeadStatusProps>(
    ({ initialHeadEngagement }, ref) => {
      const [headLabel, setHeadLabel] = useState(() => formatHeadLabel(initialHeadEngagement));
      const headLabelRef = useRef(headLabel);
      headLabelRef.current = headLabel;

      const applyEngagement = useCallback((engagement: number) => {
        const nextLabel = formatHeadLabel(engagement);
        if (headLabelRef.current !== nextLabel) {
          headLabelRef.current = nextLabel;
          setHeadLabel(nextLabel);
        }
      }, []);

      useEffect(() => {
        applyEngagement(initialHeadEngagement);
      }, [initialHeadEngagement, applyEngagement]);

      useImperativeHandle(
        ref,
        () => ({
          updateEngagement: applyEngagement,
        }),
        [applyEngagement]
      );

      return <span className="hidden 2xl:inline">CABEZAL: {headLabel}</span>;
    }
  )
);

interface TimelineMarkersHandle {
  updateMarkers: (nextZero: number, nextMemory: number | null | undefined) => void;
}

interface TimelineLiveMarkersOverlayProps {
  initialZeroReferenceMeters: number;
  initialMemoryMeters: number | null | undefined;
  effectiveSpanMeters: number;
}

const TimelineLiveMarkersOverlay = React.memo(
  forwardRef<TimelineMarkersHandle, TimelineLiveMarkersOverlayProps>(
    ({ initialZeroReferenceMeters, initialMemoryMeters, effectiveSpanMeters }, ref) => {
      const [markers, setMarkers] = useState({
        zeroReferenceMeters: initialZeroReferenceMeters,
        memoryMeters: initialMemoryMeters ?? null,
      });
      const markersRef = useRef(markers);
      markersRef.current = markers;

      const applyMarkers = useCallback(
        (nextZero: number, nextMemory: number | null | undefined) => {
          const nextMem = nextMemory ?? null;
          if (
            markersRef.current.zeroReferenceMeters === nextZero &&
            markersRef.current.memoryMeters === nextMem
          ) {
            return;
          }
          const updated = { zeroReferenceMeters: nextZero, memoryMeters: nextMem };
          markersRef.current = updated;
          setMarkers(updated);
        },
        []
      );

      useEffect(() => {
        applyMarkers(initialZeroReferenceMeters, initialMemoryMeters);
      }, [initialZeroReferenceMeters, initialMemoryMeters, applyMarkers]);

      useImperativeHandle(
        ref,
        () => ({
          updateMarkers: applyMarkers,
        }),
        [applyMarkers]
      );

      const safeSpan = Math.max(0.01, effectiveSpanMeters);
      const zeroRefPct = Math.max(
        0,
        Math.min(100, (markers.zeroReferenceMeters / safeSpan) * 100)
      );

      return (
        <>
          {markers.zeroReferenceMeters > 0 && zeroRefPct > 0 && zeroRefPct <= 100 && (
            <div
              style={{ left: `${zeroRefPct}%`, backgroundColor: 'var(--case-accent-2)' }}
              className="pointer-events-none absolute inset-y-0 w-px opacity-80"
            />
          )}

          {markers.memoryMeters !== null && (
            <div
              data-testid="timeline-memory-marker"
              style={{
                left: `${Math.max(
                  0,
                  Math.min(100, (markers.memoryMeters / safeSpan) * 100)
                )}%`,
                backgroundColor: 'var(--case-accent)',
              }}
              className="pointer-events-none absolute inset-y-0 w-[1.5px] opacity-90 z-[14]"
            />
          )}
        </>
      );
    }
  )
);

interface TimelinePlayheadHandle {
  updatePosition: (
    nextPos: number,
    nextZero: number,
    forceImmediate?: boolean
  ) => void;
}

interface TimelineLivePlayheadProps {
  initialPositionMeters: number;
  initialZeroReferenceMeters: number;
  scrubMeters: number | null;
  effectiveSpanMeters: number;
  safeSpeedMps: number;
  timeSpeedMps: number;
  counterDigits: 3 | 4;
  counterTextOverride?: string;
  formatCounterText?: (positionMeters: number, zeroReferenceMeters: number) => string;
  timelineTrackRef: React.RefObject<HTMLDivElement | null>;
}

const TimelineLivePlayhead = React.memo(
  forwardRef<TimelinePlayheadHandle, TimelineLivePlayheadProps>(
    (
      {
        initialPositionMeters,
        initialZeroReferenceMeters,
        scrubMeters,
        effectiveSpanMeters,
        safeSpeedMps,
        timeSpeedMps,
        counterDigits,
        counterTextOverride,
        formatCounterText,
        timelineTrackRef,
      },
      ref
    ) => {
      const carrierRef = useRef<HTMLDivElement>(null);
      const stateRef = useRef({
        positionMeters: initialPositionMeters,
        zeroReferenceMeters: initialZeroReferenceMeters,
      });
      const lastRenderedPctRef = useRef<number>(-1);
      const lastRenderedPosRef = useRef<number>(initialPositionMeters);
      const lastAriaKeyRef = useRef<string>('');
      const lastLiveDomTsRef = useRef<number>(-Infinity);
      const trailingTimerRef = useRef<number | null>(null);

      const clearTrailingTimer = useCallback(() => {
        if (trailingTimerRef.current !== null && typeof window !== 'undefined') {
          window.clearTimeout(trailingTimerRef.current);
          trailingTimerRef.current = null;
        }
      }, []);

      const applyPlayheadPosition = useCallback(
        (posMeters: number, zeroMeters: number) => {
          const displayedMeters = scrubMeters !== null ? scrubMeters : posMeters;
          const pct = Math.max(
            0,
            Math.min(100, (displayedMeters / Math.max(0.01, effectiveSpanMeters)) * 100)
          );
          const carrierEl = carrierRef.current;
          if (carrierEl && Math.abs(pct - lastRenderedPctRef.current) >= 0.01) {
            lastRenderedPctRef.current = pct;
            carrierEl.style.transform = `translate3d(${pct.toFixed(3)}%, 0, 0)`;
          }
          lastRenderedPosRef.current = posMeters;
          lastLiveDomTsRef.current = nowMs();

          const trackEl = timelineTrackRef.current;
          if (trackEl) {
            const ariaNow = Number.isFinite(displayedMeters)
              ? Number(displayedMeters.toFixed(2))
              : 0;
            const elapsedSeconds = displayedMeters / timeSpeedMps;
            const relMeters = displayedMeters - zeroMeters;
            const counterModulus = counterDigits === 4 ? 10000 : 1000;
            const rawCounts = Math.round((relMeters / safeSpeedMps) * 2.5);
            const absCounts = Math.abs(rawCounts) % counterModulus;
            const computedCounterText = formatCounterText
              ? formatCounterText(displayedMeters, zeroMeters)
              : `${rawCounts < 0 ? '-' : ''}${String(absCounts).padStart(counterDigits, '0')}`;
            const counterText = counterTextOverride ?? computedCounterText;
            const nextAriaText = `${formatTimelineMmSs(elapsedSeconds)} · Contador ${counterText}`;
            const key = `${ariaNow}|${nextAriaText}`;
            if (lastAriaKeyRef.current !== key) {
              lastAriaKeyRef.current = key;
              trackEl.setAttribute('aria-valuenow', String(ariaNow));
              trackEl.setAttribute('aria-valuetext', nextAriaText);
            }
          }
        },
        [
          scrubMeters,
          effectiveSpanMeters,
          timelineTrackRef,
          safeSpeedMps,
          timeSpeedMps,
          counterDigits,
          formatCounterText,
          counterTextOverride,
        ]
      );

      useEffect(() => {
        stateRef.current = {
          positionMeters: initialPositionMeters,
          zeroReferenceMeters: initialZeroReferenceMeters,
        };
        clearTrailingTimer();
        applyPlayheadPosition(initialPositionMeters, initialZeroReferenceMeters);
      }, [
        initialPositionMeters,
        initialZeroReferenceMeters,
        applyPlayheadPosition,
        clearTrailingTimer,
      ]);

      useEffect(() => {
        if (typeof document === 'undefined') return;
        const onVis = () => {
          if (document.hidden) {
            clearTrailingTimer();
          } else {
            applyPlayheadPosition(
              stateRef.current.positionMeters,
              stateRef.current.zeroReferenceMeters
            );
          }
        };
        document.addEventListener('visibilitychange', onVis);
        return () => {
          document.removeEventListener('visibilitychange', onVis);
          clearTrailingTimer();
        };
      }, [applyPlayheadPosition, clearTrailingTimer]);

      useImperativeHandle(
        ref,
        () => ({
          updatePosition: (nextPos: number, nextZero: number, forceImmediate = false) => {
            if (
              !forceImmediate &&
              stateRef.current.positionMeters === nextPos &&
              stateRef.current.zeroReferenceMeters === nextZero
            ) {
              return;
            }
            stateRef.current = { positionMeters: nextPos, zeroReferenceMeters: nextZero };
            if (typeof document !== 'undefined' && document.hidden) return;

            const interval = getUiTimelineIntervalMs();
            const elapsed = nowMs() - lastLiveDomTsRef.current;
            const jumped = Math.abs(nextPos - lastRenderedPosRef.current) >= 0.25;

            if (forceImmediate || jumped || elapsed >= interval) {
              clearTrailingTimer();
              applyPlayheadPosition(nextPos, nextZero);
              return;
            }

            if (trailingTimerRef.current === null && typeof window !== 'undefined') {
              trailingTimerRef.current = window.setTimeout(() => {
                trailingTimerRef.current = null;
                if (typeof document !== 'undefined' && document.hidden) return;
                applyPlayheadPosition(
                  stateRef.current.positionMeters,
                  stateRef.current.zeroReferenceMeters
                );
              }, Math.max(16, interval - elapsed));
            }
          },
        }),
        [applyPlayheadPosition, clearTrailingTimer]
      );

      const initialDisplayedMeters =
        scrubMeters !== null ? scrubMeters : stateRef.current.positionMeters;
      const initialPct = Math.max(
        0,
        Math.min(100, (initialDisplayedMeters / Math.max(0.01, effectiveSpanMeters)) * 100)
      );

      return (
        <div
          ref={carrierRef}
          style={{
            transform: `translate3d(${initialPct.toFixed(3)}%, 0, 0)`,
          }}
          className="pointer-events-none absolute inset-0 z-20"
        >
          <div
            data-testid="timeline-playhead"
            className="pointer-events-none absolute top-0 bottom-0 left-0 -translate-x-1/2 flex flex-col items-center"
          >
            <div
              style={{
                backgroundColor: 'var(--case-danger)',
                borderColor: 'var(--case-border)',
              }}
              className="w-2.5 h-1.5 border rounded-t-[1px]"
            />
            <div style={{ backgroundColor: 'var(--case-danger)' }} className="flex-1 w-[2px]" />
          </div>
        </div>
      );
    }
  )
);

export const TapeTimelinePanel: React.FC<TapeTimelinePanelProps> = React.memo(
  ({
    cassette = null,
    transport,
    subscribeLiveTelemetry,
    tracks,
    signalActivity = EMPTY_TRACK_SIGNAL_ACTIVITY,
    loop = { enabled: false, inMeters: null, outMeters: null },
    loopError = null,
    nominalSpeedMetersPerSec,
    pitchFraction = 0,
    counterDigits = 3,
    counterTextOverride,
    formatCounterText,
    onSeekMeters,
    onSetLoopIn,
    onSetLoopOut,
    onClearLoop,
    onToggleLoop,
    variant = 'default',
  }) => {
    const timelineTrackRef = useRef<HTMLDivElement>(null);
    const timeReadoutRef = useRef<TimelineTimeReadoutHandle>(null);
    const headStatusRef = useRef<TimelineHeadStatusHandle>(null);
    const markersRef = useRef<TimelineMarkersHandle>(null);
    const playheadRef = useRef<TimelinePlayheadHandle>(null);
    const dragTrackRectRef = useRef<DOMRect | null>(null);
    const draggingPointerIdRef = useRef<number | null>(null);
    const draggingLoopHandleRef = useRef<'in' | 'out' | null>(null);
    const lastDragSeekTimeRef = useRef<number>(0);
    const lastSpanUpdateTsRef = useRef<number>(-Infinity);
    const lastTransportStateRef = useRef<TransportSnapshot['state']>(transport.state);

    const livePositionMetersRef = useRef(transport.positionMeters);
    livePositionMetersRef.current = transport.positionMeters;

    const [isRecOrReady, setIsRecOrReady] = useState<boolean>(() =>
      isTransportRecOrReady(transport.state)
    );
    const isRecOrReadyRef = useRef(isRecOrReady);
    isRecOrReadyRef.current = isRecOrReady;

    const [scrubMeters, setScrubMeters] = useState<number | null>(null);

    const resolvedTracks = tracks && tracks.length > 0 ? tracks : FALLBACK_TRACKS;

    const maxRecordedMeters = useMemo(() => {
      let maxEnd = 0;
      for (const segs of signalActivity) {
        for (const seg of segs) {
          if (seg.endMeters > maxEnd) maxEnd = seg.endMeters;
        }
      }
      for (const tr of resolvedTracks) {
        for (const reg of tr.recordings) {
          if (reg.endPosition > maxEnd) maxEnd = reg.endPosition;
        }
      }
      return maxEnd;
    }, [signalActivity, resolvedTracks]);

    const [timelineRangeMode, setTimelineRangeMode] = useState<'recording' | 'tape'>(() =>
      maxRecordedMeters > 0 ? 'recording' : 'tape'
    );

    // Con la primera toma se pasa a la vista "Grabación": en la cinta completa apenas se vería.
    const hadRecordedRef = useRef(maxRecordedMeters > 0);
    useEffect(() => {
      const hasRecorded = maxRecordedMeters > 0;
      if (hasRecorded && !hadRecordedRef.current) setTimelineRangeMode('recording');
      hadRecordedRef.current = hasRecorded;
    }, [maxRecordedMeters]);

    const totalTapeMeters = Math.max(1, cassette?.totalLengthMeters ?? 85.725);
    const lowPowerMode = useLowPowerVisualMode();
    const cassetteCode = cassette?.lengthCode ?? 'C-60';
    const safeSpeedMps = Math.max(0.001, nominalSpeedMetersPerSec);
    const timeSpeedMps = safeSpeedMps * (1 + pitchFraction);

    const baseSpanMeters = useMemo(
      () =>
        computeEffectiveSpanMeters(
          timelineRangeMode,
          maxRecordedMeters,
          totalTapeMeters,
          safeSpeedMps,
          transport.positionMeters
        ),
      [
        timelineRangeMode,
        maxRecordedMeters,
        totalTapeMeters,
        safeSpeedMps,
        transport.positionMeters,
      ]
    );

    const [effectiveSpanMeters, setEffectiveSpanMeters] = useState<number>(baseSpanMeters);
    const effectiveSpanMetersRef = useRef(effectiveSpanMeters);
    effectiveSpanMetersRef.current = effectiveSpanMeters;

    useEffect(() => {
      if (Math.abs(effectiveSpanMetersRef.current - baseSpanMeters) > 0.001) {
        effectiveSpanMetersRef.current = baseSpanMeters;
        setEffectiveSpanMeters(baseSpanMeters);
      }
    }, [baseSpanMeters]);

    useEffect(() => {
      const nextRec = isTransportRecOrReady(transport.state);
      if (isRecOrReadyRef.current !== nextRec) {
        isRecOrReadyRef.current = nextRec;
        setIsRecOrReady(nextRec);
      }
    }, [transport.state]);

    // Single consolidated live telemetry subscription for the entire timeline panel
    useEffect(() => {
      if (!subscribeLiveTelemetry) return;
      return subscribeLiveTelemetry((live) => {
        const nextPos = live.transport.positionMeters;
        const nextZero = live.transport.zeroReferenceMeters;
        const nextState = live.transport.state;
        const stateChanged = lastTransportStateRef.current !== nextState;
        lastTransportStateRef.current = nextState;
        livePositionMetersRef.current = nextPos;

        const nextRec = isTransportRecOrReady(nextState);
        if (isRecOrReadyRef.current !== nextRec) {
          isRecOrReadyRef.current = nextRec;
          setIsRecOrReady(nextRec);
        }

        if (timelineRangeMode === 'recording' && maxRecordedMeters > 0) {
          const nextSpan = computeEffectiveSpanMeters(
            timelineRangeMode,
            maxRecordedMeters,
            totalTapeMeters,
            safeSpeedMps,
            nextPos
          );
          const spanDelta = Math.abs(nextSpan - effectiveSpanMetersRef.current);
          const now = nowMs();
          if (
            spanDelta >= 0.05 &&
            (stateChanged || now - lastSpanUpdateTsRef.current >= getUiTimelineIntervalMs())
          ) {
            lastSpanUpdateTsRef.current = now;
            effectiveSpanMetersRef.current = nextSpan;
            setEffectiveSpanMeters(nextSpan);
          }
        }

        timeReadoutRef.current?.updatePosition(nextPos);
        headStatusRef.current?.updateEngagement(live.transport.headEngagement);
        markersRef.current?.updateMarkers(nextZero, live.transport.memoryMeters);
        playheadRef.current?.updatePosition(nextPos, nextZero, stateChanged);
      });
    }, [
      subscribeLiveTelemetry,
      timelineRangeMode,
      maxRecordedMeters,
      totalTapeMeters,
      safeSpeedMps,
    ]);

    const currentDisplayedMeters =
      scrubMeters !== null ? scrubMeters : livePositionMetersRef.current;
    const relMeters = currentDisplayedMeters - transport.zeroReferenceMeters;
    const counterModulus = counterDigits === 4 ? 10000 : 1000;
    const rawCounts = Math.round((relMeters / safeSpeedMps) * 2.5);
    const absCounts = Math.abs(rawCounts) % counterModulus;
    const computedCounterText = formatCounterText
      ? formatCounterText(currentDisplayedMeters, transport.zeroReferenceMeters)
      : `${rawCounts < 0 ? '-' : ''}${String(absCounts).padStart(counterDigits, '0')}`;
    const counterText = counterTextOverride ?? computedCounterText;
    const initialElapsedSeconds = currentDisplayedMeters / timeSpeedMps;

    const clientXToMeters = useCallback(
      (clientX: number): number => {
        const el = timelineTrackRef.current;
        const rect = dragTrackRectRef.current ?? el?.getBoundingClientRect() ?? null;
        if (!rect || rect.width <= 0) {
          return scrubMeters !== null ? scrubMeters : livePositionMetersRef.current;
        }
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        return Math.max(0, Math.min(totalTapeMeters, ratio * effectiveSpanMetersRef.current));
      },
      [scrubMeters, totalTapeMeters]
    );

    const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      draggingPointerIdRef.current = e.pointerId;
      dragTrackRectRef.current = timelineTrackRef.current?.getBoundingClientRect() ?? null;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const targetMeters = clientXToMeters(e.clientX);
      setScrubMeters(targetMeters);
      lastDragSeekTimeRef.current = performance.now();
      onSeekMeters?.(targetMeters);
    };

    const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (draggingPointerIdRef.current !== e.pointerId) return;
      const targetMeters = clientXToMeters(e.clientX);
      setScrubMeters(targetMeters);
      const now = performance.now();
      if (now - lastDragSeekTimeRef.current >= 32) {
        lastDragSeekTimeRef.current = now;
        onSeekMeters?.(targetMeters);
      }
    };

    const handleTimelinePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
      if (draggingPointerIdRef.current !== e.pointerId) return;
      draggingPointerIdRef.current = null;
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const finalMeters = clientXToMeters(e.clientX);
      dragTrackRectRef.current = null;
      setScrubMeters(null);
      onSeekMeters?.(finalMeters);
    };

    const safeSpan = Math.max(0.01, effectiveSpanMeters);
    const loopInPct =
      loop.inMeters !== null
        ? Math.max(0, Math.min(100, (loop.inMeters / safeSpan) * 100))
        : null;
    const loopOutPct =
      loop.outMeters !== null
        ? Math.max(0, Math.min(100, (loop.outMeters / safeSpan) * 100))
        : null;
    const hasValidLoopRange =
      loop.inMeters !== null && loop.outMeters !== null && loop.outMeters > loop.inMeters;
    const loopStepMeters = 0.5 * safeSpeedMps;

    const handleLoopHandlePointerDown =
      (kind: 'in' | 'out') => (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        draggingLoopHandleRef.current = kind;
        dragTrackRectRef.current = timelineTrackRef.current?.getBoundingClientRect() ?? null;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      };

    const handleLoopHandlePointerMove =
      (kind: 'in' | 'out') => (e: React.PointerEvent<HTMLDivElement>) => {
        if (draggingLoopHandleRef.current !== kind) return;
        e.stopPropagation();
        const rawMeters = Math.min(
          maxRecordedMeters > 0 ? maxRecordedMeters : totalTapeMeters,
          clientXToMeters(e.clientX)
        );
        if (kind === 'in') {
          const clamped =
            loop.outMeters !== null
              ? Math.min(rawMeters, Math.max(0, loop.outMeters - 0.005))
              : rawMeters;
          onSetLoopIn?.(Math.max(0, clamped));
        } else {
          const clamped =
            loop.inMeters !== null ? Math.max(rawMeters, loop.inMeters + 0.005) : rawMeters;
          onSetLoopOut?.(clamped);
        }
      };

    const handleLoopHandlePointerEnd =
      (kind: 'in' | 'out') => (e: React.PointerEvent<HTMLDivElement>) => {
        if (draggingLoopHandleRef.current !== kind) return;
        e.stopPropagation();
        draggingLoopHandleRef.current = null;
        dragTrackRectRef.current = null;
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      };

    const handleTimelineKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const stepSeconds = e.shiftKey ? 5 : 1;
      const stepMeters = stepSeconds * safeSpeedMps;
      const posMeters = livePositionMetersRef.current;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        onSeekMeters?.(Math.min(effectiveSpanMeters, posMeters + stepMeters));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onSeekMeters?.(Math.max(0, posMeters - stepMeters));
      } else if (e.key === 'Home') {
        e.preventDefault();
        onSeekMeters?.(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        onSeekMeters?.(effectiveSpanMeters);
      }
    };

    const containerClass =
      variant === 'clarion'
        ? 'clarion-dark-bay rounded-[2px] px-1.5 py-[2px] flex flex-col gap-[2px]'
        : variant === 'yamaha'
        ? 'yamaha-dark-bay rounded-[2px] px-1.5 py-[2px] flex flex-col gap-[2px]'
        : 'case-panel px-1.5 py-[2px] flex flex-col gap-[2px]';

    const wrapperStyle: React.CSSProperties =
      variant !== 'default'
        ? ({
            '--case-ink': '#f1f4f8',
            '--case-ink-muted': '#9ea7b6',
            '--case-timeline-neutral': '#181c23',
            '--case-btn-bg': '#242830',
            '--case-btn-ink': '#f1f4f8',
            '--case-btn-hover': '#313743',
            '--case-btn-border': '#13161b',
            contain: 'layout style',
          } as React.CSSProperties)
        : { contain: 'layout style' };

    return (
      <div
        data-testid="tape-timeline-panel"
        style={wrapperStyle}
        className={containerClass}
      >
        <div
          style={{ color: 'var(--case-ink-muted)' }}
          className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-[2px] text-[8px] font-mono tabular-nums leading-none"
        >
          <div className="flex items-center gap-1.5">
            <span
              style={{ color: 'var(--case-ink)' }}
              className="font-display font-bold tracking-wider"
            >
              LÍNEA DE TIEMPO
            </span>
            <TimelineLiveTimeReadout
              ref={timeReadoutRef}
              initialPositionMeters={transport.positionMeters}
              scrubMeters={scrubMeters}
              safeSpeedMps={timeSpeedMps}
              effectiveSpanMeters={effectiveSpanMeters}
            />
          </div>

          {(onSetLoopIn || onSetLoopOut || onToggleLoop) && (
            <div className="flex flex-wrap items-center gap-1">
              {onToggleLoop ? (
                <button
                  type="button"
                  data-testid="transport-loop-btn"
                  aria-pressed={loop.enabled}
                  onClick={onToggleLoop}
                  disabled={isRecOrReady}
                  title={
                    isRecOrReady
                      ? 'LOOP solo disponible en modo reproducción'
                      : loop.enabled
                      ? 'Desactivar LOOP de reproducción (volver a reproducción normal)'
                      : 'Activar bucle de reproducción entre IN y OUT'
                  }
                  style={
                    loop.enabled
                      ? {
                          backgroundColor: 'var(--case-ok)',
                          color: 'var(--case-ok-ink)',
                          borderColor: 'var(--case-border)',
                        }
                      : isRecOrReady
                      ? {
                          backgroundColor: 'var(--case-btn-disabled-bg)',
                          color: 'var(--case-btn-disabled-ink)',
                          borderColor: 'var(--case-border-muted)',
                        }
                      : undefined
                  }
                  className={`px-1.5 py-0 text-[8px] font-mono font-bold rounded-[2px] border-[1.5px] whitespace-nowrap inline-flex items-center gap-1 leading-tight ${
                    loop.enabled
                      ? 'cursor-pointer'
                      : isRecOrReady
                      ? 'cursor-not-allowed'
                      : 'case-drawn-btn cursor-pointer'
                  }`}
                >
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full ${
                      loop.enabled ? 'bg-current' : 'bg-current opacity-35'
                    }`}
                  />
                  {loop.enabled ? 'LOOP ON' : 'LOOP'}
                </button>
              ) : (
                <span
                  style={
                    loop.enabled
                      ? { backgroundColor: 'var(--case-ok)', color: 'var(--case-ok-ink)' }
                      : undefined
                  }
                  className={`px-1 py-0 rounded-[2px] font-bold tracking-wider ${
                    loop.enabled ? '' : 'opacity-75'
                  }`}
                >
                  {loop.enabled ? 'LOOP ON' : 'BUCLE'}
                </span>
              )}

              {(onSetLoopIn || onSetLoopOut) && (
                <>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-testid="timeline-set-in-btn"
                      disabled={maxRecordedMeters <= 0}
                      onClick={() =>
                        onSetLoopIn?.(
                          scrubMeters !== null ? scrubMeters : livePositionMetersRef.current
                        )
                      }
                      title="Fijar punto IN del bucle en la posición actual"
                      className={`px-1 py-0 rounded-[2px] font-bold whitespace-nowrap ${
                        maxRecordedMeters <= 0
                          ? 'opacity-45 cursor-not-allowed case-drawn-btn'
                          : 'case-drawn-btn cursor-pointer'
                      }`}
                    >
                      IN{' '}
                      {loop.inMeters !== null
                        ? formatTimelineMmSs(loop.inMeters / timeSpeedMps)
                        : '--:--'}
                    </button>
                    {loop.inMeters !== null && (
                      <>
                        <button
                          type="button"
                          aria-label="Retrasar punto IN"
                          onClick={() =>
                            onSetLoopIn?.(Math.max(0, loop.inMeters! - loopStepMeters))
                          }
                          className="case-drawn-btn px-1 py-0 rounded-[2px] cursor-pointer"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          aria-label="Adelantar punto IN"
                          onClick={() => onSetLoopIn?.(loop.inMeters! + loopStepMeters)}
                          className="case-drawn-btn px-1 py-0 rounded-[2px] cursor-pointer"
                        >
                          ▶
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-testid="timeline-set-out-btn"
                      disabled={maxRecordedMeters <= 0}
                      onClick={() =>
                        onSetLoopOut?.(
                          scrubMeters !== null ? scrubMeters : livePositionMetersRef.current
                        )
                      }
                      title="Fijar punto OUT del bucle en la posición actual"
                      className={`px-1 py-0 rounded-[2px] font-bold whitespace-nowrap ${
                        maxRecordedMeters <= 0
                          ? 'opacity-45 cursor-not-allowed case-drawn-btn'
                          : 'case-drawn-btn cursor-pointer'
                      }`}
                    >
                      OUT{' '}
                      {loop.outMeters !== null
                        ? formatTimelineMmSs(loop.outMeters / timeSpeedMps)
                        : '--:--'}
                    </button>
                    {loop.outMeters !== null && (
                      <>
                        <button
                          type="button"
                          aria-label="Retrasar punto OUT"
                          onClick={() =>
                            onSetLoopOut?.(Math.max(0, loop.outMeters! - loopStepMeters))
                          }
                          className="case-drawn-btn px-1 py-0 rounded-[2px] cursor-pointer"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          aria-label="Adelantar punto OUT"
                          onClick={() => onSetLoopOut?.(loop.outMeters! + loopStepMeters)}
                          className="case-drawn-btn px-1 py-0 rounded-[2px] cursor-pointer"
                        >
                          ▶
                        </button>
                      </>
                    )}
                  </div>

                  {(loop.inMeters !== null || loop.outMeters !== null) && onClearLoop && (
                    <button
                      type="button"
                      data-testid="timeline-clear-loop-btn"
                      onClick={onClearLoop}
                      title="Limpiar puntos IN y OUT"
                      className="case-drawn-btn px-1 py-0 rounded-[2px] cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </>
              )}

              {hasValidLoopRange && (
                <span
                  style={{ color: loop.enabled ? 'var(--case-ok)' : 'var(--case-accent)' }}
                  className="font-semibold whitespace-nowrap"
                >
                  {((loop.outMeters! - loop.inMeters!) / timeSpeedMps).toFixed(1)}s
                </span>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <TimelineLiveHeadStatus
              ref={headStatusRef}
              initialHeadEngagement={transport.headEngagement}
            />
            <div className="case-well flex items-center p-[1px]">
              <button
                type="button"
                disabled={maxRecordedMeters <= 0}
                onClick={() => setTimelineRangeMode('recording')}
                style={
                  timelineRangeMode === 'recording' && maxRecordedMeters > 0
                    ? {
                        backgroundColor: 'var(--case-accent)',
                        color: 'var(--case-accent-ink)',
                      }
                    : {
                        color:
                          maxRecordedMeters <= 0
                            ? 'var(--case-btn-disabled-ink)'
                            : 'var(--case-well-muted)',
                      }
                }
                className={`px-1.5 py-0 text-[8px] font-mono font-semibold rounded-[1px] whitespace-nowrap leading-tight ${
                  maxRecordedMeters <= 0 ? 'cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                Grabación
              </button>
              <button
                type="button"
                onClick={() => setTimelineRangeMode('tape')}
                style={
                  timelineRangeMode === 'tape' || maxRecordedMeters <= 0
                    ? {
                        backgroundColor: 'var(--case-accent)',
                        color: 'var(--case-accent-ink)',
                      }
                    : { color: 'var(--case-well-muted)' }
                }
                className="px-1.5 py-0 text-[8px] font-mono font-semibold rounded-[1px] whitespace-nowrap leading-tight cursor-pointer"
              >
                Cinta ({cassetteCode})
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Track Scrubber */}
        <div
          ref={timelineTrackRef}
          role="slider"
          tabIndex={0}
          aria-label="Línea de tiempo navegable de la cinta"
          aria-valuemin={0}
          aria-valuemax={Number(effectiveSpanMeters.toFixed(2))}
          aria-valuenow={Number(currentDisplayedMeters.toFixed(2))}
          aria-valuetext={`${formatTimelineMmSs(initialElapsedSeconds)} · Contador ${counterText}`}
          onPointerDown={handleTimelinePointerDown}
          onPointerMove={handleTimelinePointerMove}
          onPointerUp={handleTimelinePointerEnd}
          onPointerCancel={handleTimelinePointerEnd}
          onKeyDown={handleTimelineKeyDown}
          title="Haz clic o arrastra para navegar por la cinta"
          style={{
            backgroundColor: 'var(--case-well)',
            borderColor: 'var(--case-border)',
          }}
          className="relative flex flex-col gap-[1px] p-[1px] rounded-[3px] border-[1.5px] cursor-ew-resize select-none touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--case-accent)]"
        >
          <TimelineStaticGridLines eco={lowPowerMode} />

          {hasValidLoopRange && loopInPct !== null && loopOutPct !== null && (
            <div
              data-testid="timeline-loop-region"
              data-loop-enabled={loop.enabled ? 'true' : 'false'}
              style={{
                left: `${loopInPct}%`,
                width: `${Math.max(0.4, loopOutPct - loopInPct)}%`,
                backgroundColor: lowPowerMode
                  ? loop.enabled
                    ? '#10291a'
                    : '#241b0f'
                  : loop.enabled
                    ? 'rgba(74, 222, 128, 0.22)'
                    : 'rgba(245, 158, 11, 0.14)',
                borderColor: loop.enabled ? 'var(--case-ok)' : 'var(--case-accent)',
              }}
              className={`pointer-events-none absolute inset-y-0 border-x z-[12] ${
                loop.enabled || lowPowerMode ? 'border-solid' : 'border-dashed opacity-75'
              }`}
            />
          )}

          <TimelineLiveMarkersOverlay
            ref={markersRef}
            initialZeroReferenceMeters={transport.zeroReferenceMeters}
            initialMemoryMeters={transport.memoryMeters}
            effectiveSpanMeters={effectiveSpanMeters}
          />

          <TimelineTrackLanes
            resolvedTracks={resolvedTracks}
            signalActivity={signalActivity}
            effectiveSpanMeters={effectiveSpanMeters}
            timelineRangeMode={timelineRangeMode}
          />

          {loopInPct !== null && (
            <div
              data-testid="timeline-loop-in-handle"
              title="Arrastrá para mover el punto IN"
              onPointerDown={handleLoopHandlePointerDown('in')}
              onPointerMove={handleLoopHandlePointerMove('in')}
              onPointerUp={handleLoopHandlePointerEnd('in')}
              onPointerCancel={handleLoopHandlePointerEnd('in')}
              style={{ left: `${loopInPct}%` }}
              className="absolute top-0 bottom-0 -translate-x-1/2 w-2.5 flex flex-col items-center cursor-ew-resize z-[18]"
            >
              <div
                style={{
                  backgroundColor: loop.enabled ? 'var(--case-ok)' : 'var(--case-accent)',
                  color: '#000',
                }}
                className="px-0.5 text-[6px] font-mono font-bold rounded-[1px] leading-none"
              >
                I
              </div>
              <div
                style={{ backgroundColor: loop.enabled ? 'var(--case-ok)' : 'var(--case-accent)' }}
                className="flex-1 w-[1.5px]"
              />
            </div>
          )}

          {loopOutPct !== null && (
            <div
              data-testid="timeline-loop-out-handle"
              title="Arrastrá para mover el punto OUT"
              onPointerDown={handleLoopHandlePointerDown('out')}
              onPointerMove={handleLoopHandlePointerMove('out')}
              onPointerUp={handleLoopHandlePointerEnd('out')}
              onPointerCancel={handleLoopHandlePointerEnd('out')}
              style={{ left: `${loopOutPct}%` }}
              className="absolute top-0 bottom-0 -translate-x-1/2 w-2.5 flex flex-col items-center cursor-ew-resize z-[18]"
            >
              <div
                style={{
                  backgroundColor: loop.enabled ? 'var(--case-ok)' : 'var(--case-accent)',
                  color: '#000',
                }}
                className="px-0.5 text-[6px] font-mono font-bold rounded-[1px] leading-none"
              >
                O
              </div>
              <div
                style={{ backgroundColor: loop.enabled ? 'var(--case-ok)' : 'var(--case-accent)' }}
                className="flex-1 w-[1.5px]"
              />
            </div>
          )}

          {/* Interactive Playhead */}
          <TimelineLivePlayhead
            ref={playheadRef}
            initialPositionMeters={transport.positionMeters}
            initialZeroReferenceMeters={transport.zeroReferenceMeters}
            scrubMeters={scrubMeters}
            effectiveSpanMeters={effectiveSpanMeters}
            safeSpeedMps={safeSpeedMps}
            timeSpeedMps={timeSpeedMps}
            counterDigits={counterDigits}
            counterTextOverride={counterTextOverride}
            formatCounterText={formatCounterText}
            timelineTrackRef={timelineTrackRef}
          />
        </div>

        {loopError && (
          <div
            data-testid="timeline-loop-error"
            style={{
              backgroundColor: 'var(--case-danger)',
              color: 'var(--case-danger-ink)',
              borderColor: 'var(--case-border)',
            }}
            className="text-[8.5px] font-mono px-1.5 py-0.25 rounded-[2px] border"
          >
            {loopError}
          </div>
        )}
      </div>
    );
  }
);
