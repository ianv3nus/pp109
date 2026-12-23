import { useSyncExternalStore } from 'react';
import type { EngineLiveTelemetry } from '../engine/AudioEngine';

type TelemetryListener = (live: EngineLiveTelemetry) => void;

/**
 * Target visual update cadences for the renderer (audio engine & DSP rates stay untouched):
 * - Meters: ~16.7 FPS (15–20 FPS target) | Eco: 10 FPS
 * - Timeline playhead: ~11.8 FPS (10–15 FPS target) | Eco: ~6.7 FPS
 * - Cassette reels: ~13.3 FPS (12–15 FPS target) | Eco: static (0 FPS / no rAF)
 * - Counter: checked at 10 FPS max, committed only when formatted text changes
 */
export const UI_METERS_INTERVAL_MS = 60;
export const UI_TIMELINE_INTERVAL_MS = 85;
export const UI_REELS_INTERVAL_MS = 75;
export const UI_COUNTER_INTERVAL_MS = 100;
export const UI_LOW_POWER_METERS_INTERVAL_MS = 100;
export const UI_LOW_POWER_TIMELINE_INTERVAL_MS = 150;

export const LOW_POWER_STORAGE_KEY = 'teac144:ui-low-power';

function syncLowPowerDomAndStorage(enabled: boolean): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-ui-eco', enabled ? 'true' : 'false');
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOW_POWER_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

// Always start in ECO ON mode on every launch/reload, ignoring any prior localStorage value.
let lowPowerMode = true;
syncLowPowerDomAndStorage(lowPowerMode);
const lowPowerListeners = new Set<() => void>();

export function isLowPowerVisualMode(): boolean {
  return lowPowerMode;
}

export function setLowPowerVisualMode(enabled: boolean): void {
  const next = Boolean(enabled);
  syncLowPowerDomAndStorage(next);
  if (lowPowerMode === next) return;
  lowPowerMode = next;
  for (const listener of lowPowerListeners) {
    listener();
  }
}

export function toggleLowPowerVisualMode(): boolean {
  const next = !lowPowerMode;
  setLowPowerVisualMode(next);
  return next;
}

export function subscribeLowPowerVisualMode(cb: () => void): () => void {
  lowPowerListeners.add(cb);
  return () => {
    lowPowerListeners.delete(cb);
  };
}

export function useLowPowerVisualMode(): boolean {
  return useSyncExternalStore(
    subscribeLowPowerVisualMode,
    isLowPowerVisualMode,
    () => true
  );
}

export function getUiMetersIntervalMs(): number {
  return lowPowerMode ? UI_LOW_POWER_METERS_INTERVAL_MS : UI_METERS_INTERVAL_MS;
}

export function getUiTimelineIntervalMs(): number {
  return lowPowerMode ? UI_LOW_POWER_TIMELINE_INTERVAL_MS : UI_TIMELINE_INTERVAL_MS;
}

export function getUiReelsIntervalMs(): number {
  return UI_REELS_INTERVAL_MS;
}

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Detects discrete transport transitions or CLIP/overload transitions that must
 * bypass visual throttling and be reflected immediately.
 */
export function hasCriticalTelemetryTransition(
  prev: EngineLiveTelemetry | null,
  next: EngineLiveTelemetry
): boolean {
  if (!prev) return true;
  if (prev.transport.state !== next.transport.state) return true;

  const pTel = prev.telemetry;
  const nTel = next.telemetry;
  if (Boolean(pTel.busOverloadL) !== Boolean(nTel.busOverloadL)) return true;
  if (Boolean(pTel.busOverloadR) !== Boolean(nTel.busOverloadR)) return true;

  const pLeds = pTel.channelOverloadLeds;
  const nLeds = nTel.channelOverloadLeds;
  if (pLeds.length !== nLeds.length) return true;
  for (let i = 0; i < nLeds.length; i++) {
    if (Boolean(pLeds[i]) !== Boolean(nLeds[i])) return true;
  }

  const pMaster = pTel.masterMeters;
  const nMaster = nTel.masterMeters;
  if (
    Boolean(pMaster?.[0]?.clip) !== Boolean(nMaster?.[0]?.clip) ||
    Boolean(pMaster?.[1]?.clip) !== Boolean(nMaster?.[1]?.clip)
  ) {
    return true;
  }

  const pPre = pTel.masterPreFaderMeters;
  const nPre = nTel.masterPreFaderMeters;
  if (
    Boolean(pPre?.[0]?.clip) !== Boolean(nPre?.[0]?.clip) ||
    Boolean(pPre?.[1]?.clip) !== Boolean(nPre?.[1]?.clip)
  ) {
    return true;
  }

  const pCh = pTel.channelMeters;
  const nCh = nTel.channelMeters;
  if (pCh.length !== nCh.length) return true;
  for (let i = 0; i < nCh.length; i++) {
    const a = pCh[i];
    const b = nCh[i];
    if (
      Boolean(a.input?.clip) !== Boolean(b.input?.clip) ||
      Boolean(a.record?.clip) !== Boolean(b.record?.clip) ||
      Boolean(a.tapePlayback?.clip) !== Boolean(b.tapePlayback?.clip)
    ) {
      return true;
    }
  }

  const pBus = pTel.busMeters;
  const nBus = nTel.busMeters;
  if (pBus && nBus && pBus.length === nBus.length) {
    for (let i = 0; i < nBus.length; i++) {
      if (Boolean(pBus[i]?.clip) !== Boolean(nBus[i]?.clip)) return true;
    }
  }

  return false;
}

export interface UiLiveTelemetryOptions {
  /** Optional minimum interval (ms) between deliveries. 0 = 1 coalesced delivery per rAF. */
  minIntervalMs?: number | (() => number);
  /** Returns true when a payload transition must bypass throttling immediately (e.g. CLIP). */
  bypassThrottle?: (prev: EngineLiveTelemetry | null, next: EngineLiveTelemetry) => boolean;
}

/**
 * Coalesces high-frequency live telemetry events from AudioEngine into at most
 * one UI delivery per animation frame (and optional minimum interval), pauses
 * visual updates and cancels pending rAFs while the window is hidden
 * (`document.hidden === true`), and flushes the latest snapshot when visible again.
 *
 * AudioEngine itself remains 100% synchronous for discrete transport/state
 * subscribers and unit tests that subscribe to `engine.subscribeLiveTelemetry`.
 */
export function createUiLiveTelemetrySubscriber(
  rawSubscribe: (cb: TelemetryListener) => () => void,
  options?: UiLiveTelemetryOptions
): (cb: TelemetryListener) => () => void {
  const listeners = new Set<TelemetryListener>();
  let rawUnsub: (() => void) | null = null;
  let rafId: number | null = null;
  let pendingPayload: EngineLiveTelemetry | null = null;
  let lastDeliveredPayload: EngineLiveTelemetry | null = null;
  let lastDeliveredTs = -Infinity;
  let visibilityAttached = false;

  const getMinInterval = (): number => {
    const opt = options?.minIntervalMs;
    if (typeof opt === 'function') return Math.max(0, opt());
    return typeof opt === 'number' && opt > 0 ? opt : 0;
  };
  const bypassCheck = options?.bypassThrottle ?? hasCriticalTelemetryTransition;

  const isDocHidden = (): boolean =>
    typeof document !== 'undefined' && document.hidden === true;

  const cancelPendingRaf = () => {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const flushPending = () => {
    rafId = null;
    if (isDocHidden()) return;
    const payload = pendingPayload;
    if (!payload) return;

    const minInterval = getMinInterval();
    const t = nowMs();
    if (
      minInterval > 0 &&
      lastDeliveredPayload !== null &&
      t - lastDeliveredTs < minInterval &&
      !bypassCheck(lastDeliveredPayload, payload)
    ) {
      return;
    }

    pendingPayload = null;
    lastDeliveredPayload = payload;
    lastDeliveredTs = t;
    for (const listener of listeners) {
      listener(payload);
    }
  };

  const scheduleFlush = () => {
    if (rafId !== null || isDocHidden()) return;
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(flushPending);
    } else {
      flushPending();
    }
  };

  const handleVisibilityChange = () => {
    if (isDocHidden()) {
      cancelPendingRaf();
    } else if (pendingPayload) {
      scheduleFlush();
    }
  };

  const ensureSubscribed = () => {
    if (!rawUnsub) {
      rawUnsub = rawSubscribe((live) => {
        pendingPayload = live;
        scheduleFlush();
      });
    }
    if (!visibilityAttached && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
      visibilityAttached = true;
    }
  };

  const cleanupIfIdle = () => {
    if (listeners.size > 0) return;
    cancelPendingRaf();
    pendingPayload = null;
    lastDeliveredPayload = null;
    lastDeliveredTs = -Infinity;
    if (rawUnsub) {
      rawUnsub();
      rawUnsub = null;
    }
    if (visibilityAttached && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      visibilityAttached = false;
    }
  };

  return (cb: TelemetryListener) => {
    listeners.add(cb);
    ensureSubscribed();
    return () => {
      listeners.delete(cb);
      cleanupIfIdle();
    };
  };
}

/**
 * Wraps an existing live telemetry subscriber with a minimum delivery interval
 * while immediately passing through critical transitions (CLIP / overload / transport state).
 */
export function createThrottledTelemetrySubscriber(
  sourceSubscribe: (cb: TelemetryListener) => () => void,
  minIntervalMs: number | (() => number),
  bypassThrottle: (prev: EngineLiveTelemetry | null, next: EngineLiveTelemetry) => boolean =
    hasCriticalTelemetryTransition
): (cb: TelemetryListener) => () => void {
  const listeners = new Set<TelemetryListener>();
  let sourceUnsub: (() => void) | null = null;
  let lastPayload: EngineLiveTelemetry | null = null;
  let lastTs = -Infinity;

  const getInterval = (): number =>
    typeof minIntervalMs === 'function' ? Math.max(0, minIntervalMs()) : Math.max(0, minIntervalMs);

  const ensureSubscribed = () => {
    if (sourceUnsub) return;
    sourceUnsub = sourceSubscribe((live) => {
      if (typeof document !== 'undefined' && document.hidden === true) return;
      const t = nowMs();
      const interval = getInterval();
      const bypass = bypassThrottle(lastPayload, live);
      if (!bypass && lastPayload !== null && t - lastTs < interval) {
        return;
      }
      lastPayload = live;
      lastTs = t;
      for (const listener of listeners) {
        listener(live);
      }
    });
  };

  const cleanupIfIdle = () => {
    if (listeners.size > 0) return;
    if (sourceUnsub) {
      sourceUnsub();
      sourceUnsub = null;
    }
    lastPayload = null;
    lastTs = -Infinity;
  };

  return (cb: TelemetryListener) => {
    listeners.add(cb);
    ensureSubscribed();
    return () => {
      listeners.delete(cb);
      cleanupIfIdle();
    };
  };
}
