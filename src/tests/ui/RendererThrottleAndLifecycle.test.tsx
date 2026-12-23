// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  LOW_POWER_STORAGE_KEY,
  UI_LOW_POWER_METERS_INTERVAL_MS,
  UI_LOW_POWER_TIMELINE_INTERVAL_MS,
  UI_METERS_INTERVAL_MS,
  UI_REELS_INTERVAL_MS,
  UI_TIMELINE_INTERVAL_MS,
  createThrottledTelemetrySubscriber,
  createUiLiveTelemetrySubscriber,
  getUiMetersIntervalMs,
  getUiTimelineIntervalMs,
  hasCriticalTelemetryTransition,
  isLowPowerVisualMode,
  setLowPowerVisualMode,
} from '../../app/useUiLiveTelemetry';
import App from '../../app/App';
import { useInputSignalFeed } from '../../app/useInputSignalFeed';
import { createIdleStageMeterTelemetry } from '../../dsp/metering/ChannelMeter';
import { AudioEngine, type EngineLiveTelemetry } from '../../engine/AudioEngine';
import { TEAC_144_HARDWARE_CONFIG } from '../../machines/teac144/Teac144Config';
import { CassetteBay244 } from '../../ui/cassette/CassetteBay244';
import {
  ChannelInputLedMeter,
  computeLedMeterSignature,
  computeLedMeterState,
} from '../../ui/meters/ChannelInputLedMeter';
import { MasterOutputLedMeter } from '../../ui/meters/MasterOutputLedMeter';
import { MeterBridge244 } from '../../ui/meters/MeterBridge244';
import { VuMeter } from '../../ui/meters/VuMeter';
import { TapeTimelinePanel } from '../../ui/transport/TapeTimelinePanel';

afterEach(() => {
  setLowPowerVisualMode(true);
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => false,
  });
  vi.restoreAllMocks();
  vi.useRealTimers();
  cleanup();
});

function makeLivePayload(
  base: EngineLiveTelemetry,
  overrides?: {
    state?: EngineLiveTelemetry['transport']['state'];
    positionMeters?: number;
    zeroReferenceMeters?: number;
    level?: number;
    clip?: boolean;
    busOverloadL?: boolean;
    supplyVel?: number;
    takeUpVel?: number;
  }
): EngineLiveTelemetry {
  const level = overrides?.level ?? 0.2;
  const clip = overrides?.clip ?? false;
  return {
    ...base,
    transport: {
      ...base.transport,
      state: overrides?.state ?? 'PLAY',
      positionMeters: overrides?.positionMeters ?? base.transport.positionMeters,
      zeroReferenceMeters:
        overrides?.zeroReferenceMeters ?? base.transport.zeroReferenceMeters,
      linearVelocityMetersPerSec: 0.047625,
      headEngagement: 1,
    },
    reelGeometry: {
      ...base.reelGeometry,
      supplyAngularVelocityRadPerSec: overrides?.supplyVel ?? -2.2,
      takeUpAngularVelocityRadPerSec: overrides?.takeUpVel ?? 2.8,
    },
    telemetry: {
      ...base.telemetry,
      busOverloadL: overrides?.busOverloadL ?? false,
      channelMeters: base.telemetry.channelMeters.map((triple) => ({
        input: { instant: level, vu: level * 0.8, peak: level, clip },
        record: { instant: level, vu: level * 0.8, peak: level, clip },
        tapePlayback: { instant: level, vu: level * 0.8, peak: level, clip },
      })),
      masterMeters: [
        { instant: level, vu: level * 0.8, peak: level, clip },
        { instant: level, vu: level * 0.8, peak: level, clip },
      ],
      masterPreFaderMeters: [
        { instant: level, vu: level * 0.8, peak: level, clip },
        { instant: level, vu: level * 0.8, peak: level, clip },
      ],
    },
  };
}

describe('Renderer visual throttling, Eco mode & lifecycle', () => {
  it('defines visual frequencies within the target FPS budgets', () => {
    const metersFps = 1000 / UI_METERS_INTERVAL_MS;
    const timelineFps = 1000 / UI_TIMELINE_INTERVAL_MS;
    const reelsFps = 1000 / UI_REELS_INTERVAL_MS;

    expect(metersFps).toBeGreaterThanOrEqual(15);
    expect(metersFps).toBeLessThanOrEqual(20);
    expect(timelineFps).toBeGreaterThanOrEqual(10);
    expect(timelineFps).toBeLessThanOrEqual(15);
    expect(reelsFps).toBeGreaterThanOrEqual(12);
    expect(reelsFps).toBeLessThanOrEqual(15);
    expect(UI_LOW_POWER_METERS_INTERVAL_MS).toBeGreaterThan(UI_METERS_INTERVAL_MS);
    expect(UI_LOW_POWER_TIMELINE_INTERVAL_MS).toBeGreaterThan(UI_TIMELINE_INTERVAL_MS);
  });

  it('cancels pending rAF immediately when document becomes hidden and recovers on visibilitychange', () => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });

    const cancelSpy = vi.fn();
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextId = 1;
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextId++;
        rafQueue.push({ id, cb });
        return id;
      })
    );
    vi.stubGlobal('cancelAnimationFrame', cancelSpy);

    const engine = new AudioEngine();
    const base = engine.getLiveTelemetry();
    let emit: ((live: EngineLiveTelemetry) => void) | null = null;
    const sub = createUiLiveTelemetrySubscriber((cb) => {
      emit = cb;
      return () => {
        emit = null;
      };
    });

    const received: EngineLiveTelemetry[] = [];
    const unsub = sub((live) => received.push(live));

    emit!(makeLivePayload(base, { positionMeters: 1.0 }));
    expect(rafQueue.length).toBe(1);
    const pendingId = rafQueue[0].id;

    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cancelSpy).toHaveBeenCalledWith(pendingId);

    // Further updates while hidden do not schedule rAF
    emit!(makeLivePayload(base, { positionMeters: 2.5 }));
    expect(rafQueue.length).toBe(1);
    expect(received.length).toBe(0);

    // Showing again reschedules and delivers the latest snapshot (2.5 m)
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(rafQueue.length).toBe(2);
    rafQueue[1].cb(16);
    expect(received.length).toBe(1);
    expect(received[0].transport.positionMeters).toBeCloseTo(2.5, 5);

    unsub();
    expect(emit).toBeNull();
  });

  it('throttles non-critical updates while passing through CLIP and state transitions immediately', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);

    const engine = new AudioEngine();
    const base = engine.getLiveTelemetry();
    let emit: ((live: EngineLiveTelemetry) => void) | null = null;
    const throttled = createThrottledTelemetrySubscriber(
      (cb) => {
        emit = cb;
        return () => {
          emit = null;
        };
      },
      UI_METERS_INTERVAL_MS
    );

    const received: EngineLiveTelemetry[] = [];
    const unsub = throttled((live) => received.push(live));

    // Initial delivery always goes through
    emit!(makeLivePayload(base, { level: 0.1, clip: false }));
    expect(received.length).toBe(1);

    // Within 60 ms window, non-critical updates are dropped
    vi.advanceTimersByTime(16);
    emit!(makeLivePayload(base, { level: 0.2, clip: false }));
    vi.advanceTimersByTime(16);
    emit!(makeLivePayload(base, { level: 0.3, clip: false }));
    expect(received.length).toBe(1);

    // CLIP false -> true bypasses throttle immediately
    vi.advanceTimersByTime(5);
    const clipPayload = makeLivePayload(base, { level: 1.5, clip: true });
    expect(hasCriticalTelemetryTransition(received[0], clipPayload)).toBe(true);
    emit!(clipPayload);
    expect(received.length).toBe(2);
    expect(received[1].telemetry.masterMeters[0].clip).toBe(true);

    // While CLIP stays true within window, no continuous bypass flood
    vi.advanceTimersByTime(10);
    emit!(makeLivePayload(base, { level: 1.4, clip: true }));
    expect(received.length).toBe(2);

    // After full interval, next update passes through
    vi.advanceTimersByTime(UI_METERS_INTERVAL_MS);
    emit!(makeLivePayload(base, { level: 1.2, clip: true }));
    expect(received.length).toBe(3);

    // Transport state transition bypasses immediately
    vi.advanceTimersByTime(5);
    emit!(makeLivePayload(base, { state: 'STOP', level: 0, clip: true }));
    expect(received.length).toBe(4);
    expect(received[3].transport.state).toBe('STOP');

    unsub();
  });

  it('uses consolidated telemetry subscription in TapeTimelinePanel, throttles playhead writes, and preserves seek/loops', () => {
    setLowPowerVisualMode(false);
    vi.useFakeTimers();
    vi.setSystemTime(1000);

    const engine = new AudioEngine();
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    const base = engine.getLiveTelemetry();

    let subscribeCalls = 0;
    const listeners = new Set<(live: EngineLiveTelemetry) => void>();
    const sub = (cb: (live: EngineLiveTelemetry) => void) => {
      subscribeCalls += 1;
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    };

    const setIn = vi.fn();
    const setOut = vi.fn();
    const { unmount } = render(
      <TapeTimelinePanel
        cassette={snap.cassette}
        transport={snap.session.transport}
        subscribeLiveTelemetry={sub}
        tracks={snap.session.tracks}
        loop={{ enabled: false, inMeters: null, outMeters: null }}
        nominalSpeedMetersPerSec={TEAC_144_HARDWARE_CONFIG.tapeSpeed.nominalSpeedMetersPerSec}
        onSetLoopIn={setIn}
        onSetLoopOut={setOut}
      />
    );

    // Single consolidated subscription (previously 5 independent subscriptions)
    expect(subscribeCalls).toBe(1);

    const slider = screen.getByRole('slider', {
      name: /Línea de tiempo navegable de la cinta/i,
    });

    // Leading emit at t=1000 updates playhead
    act(() => {
      for (const cb of listeners) {
        cb(makeLivePayload(base, { positionMeters: 0.05 }));
      }
    });
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(0.05, 2);

    // Rapid 16 ms frames within the 85 ms window are throttled (trailing flush holds 0.08)
    act(() => {
      vi.advanceTimersByTime(16);
      for (const cb of listeners) cb(makeLivePayload(base, { positionMeters: 0.06 }));
      vi.advanceTimersByTime(16);
      for (const cb of listeners) cb(makeLivePayload(base, { positionMeters: 0.07 }));
      vi.advanceTimersByTime(16);
      for (const cb of listeners) cb(makeLivePayload(base, { positionMeters: 0.08 }));
    });
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(0.05, 2);

    // Advancing past the 85 ms interval flushes the latest trailing position (0.08)
    act(() => {
      vi.advanceTimersByTime(UI_TIMELINE_INTERVAL_MS);
    });
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(0.08, 2);

    // Large seek jump (>= 0.25 m) updates immediately
    act(() => {
      vi.advanceTimersByTime(5);
      for (const cb of listeners) cb(makeLivePayload(base, { positionMeters: 2.5 }));
    });
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(2.5, 2);

    unmount();
    expect(listeners.size).toBe(0);
  });

  it('stops cassette reel rAF loop completely in Eco mode and skips counter re-renders on sub-count movement', () => {
    const rafCalls: FrameRequestCallback[] = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        rafCalls.push(cb);
        return rafCalls.length;
      })
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const engine = new AudioEngine();
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    const base = engine.getLiveTelemetry();
    const listeners = new Set<(live: EngineLiveTelemetry) => void>();
    const noop = () => {};

    setLowPowerVisualMode(true);

    let commits = 0;
    const { unmount } = render(
      <React.Profiler id="bay-eco" onRender={() => { commits += 1; }}>
        <CassetteBay244
          cassette={snap.cassette}
          transport={{ ...snap.session.transport, state: 'PLAY', headEngagement: 1 }}
          reelGeometry={{
            ...base.reelGeometry,
            supplyAngularVelocityRadPerSec: -2.2,
            takeUpAngularVelocityRadPerSec: 2.8,
          }}
          subscribeLiveTelemetry={(cb) => {
            listeners.add(cb);
            return () => {
              listeners.delete(cb);
            };
          }}
          tracks={snap.session.tracks}
          hardwareConfig={TEAC_144_HARDWARE_CONFIG}
          onResetCounter={noop}
          onZeroReturn={noop}
          onChangePitch={noop}
          onChangeFormulation={noop}
          onSeekMeters={noop}
        />
      </React.Profiler>
    );

    // Eco mode keeps reels static: zero rAF scheduled even while rolling
    expect(rafCalls.length).toBe(0);

    const commitsAfterMount = commits;
    // Tiny position drift that does NOT change visible integer counter or mm:ss -> 0 commits
    act(() => {
      for (let i = 1; i <= 10; i++) {
        for (const cb of listeners) {
          cb(makeLivePayload(base, { positionMeters: 0.0005 * i }));
        }
      }
    });
    expect(commits).toBe(commitsAfterMount);

    // Movement that changes visible counter commits once
    act(() => {
      for (const cb of listeners) {
        cb(makeLivePayload(base, { positionMeters: 1.5 }));
      }
    });
    expect(commits).toBeGreaterThan(commitsAfterMount);
    expect(screen.getByLabelText('Contador de cinta').textContent).not.toContain('00000:00');

    unmount();
    expect(listeners.size).toBe(0);
  });

  it('keeps zero-allocation LED signature consistent and triggers CLIP immediately without throttle flood', () => {
    setLowPowerVisualMode(false);
    vi.useFakeTimers();
    vi.setSystemTime(1000);

    const sampleMeter = { instant: 0.5, vu: 0.4, peak: 0.9, clip: false };
    const sig1 = computeLedMeterSignature(sampleMeter);
    const sig2 = computeLedMeterSignature({ ...sampleMeter, peak: 1.6, clip: true });
    expect(sig1).not.toBe(sig2);
    expect(computeLedMeterState({ ...sampleMeter, clip: true }).clipLit).toBe(true);

    // ChannelInputLedMeter: immediate CLIP, throttled subsequent active updates
    let chCb: ((live: EngineLiveTelemetry) => void) | null = null;
    const engine = new AudioEngine();
    const base = engine.getLiveTelemetry();
    let chCommits = 0;

    render(
      <React.Profiler id="ch-led" onRender={() => { chCommits += 1; }}>
        <ChannelInputLedMeter
          channelNumber={1}
          initialMeter={createIdleStageMeterTelemetry()}
          subscribeLiveTelemetry={(cb) => {
            chCb = cb;
            return () => {
              chCb = null;
            };
          }}
        />
      </React.Profiler>
    );
    const chMounted = chCommits;
    act(() => {
      chCb!(makeLivePayload(base, { level: 0.3, clip: false }));
    });
    expect(chCommits).toBe(chMounted + 1);

    // Throttled within 60 ms
    act(() => {
      vi.advanceTimersByTime(16);
      chCb!(makeLivePayload(base, { level: 0.5, clip: false }));
    });
    expect(chCommits).toBe(chMounted + 1);

    // CLIP false -> true bypasses immediately
    act(() => {
      vi.advanceTimersByTime(5);
      chCb!(makeLivePayload(base, { level: 1.5, clip: true }));
    });
    expect(chCommits).toBe(chMounted + 2);
    expect(screen.getByTestId('channel-1-input-led-meter').getAttribute('data-clip')).toBe('true');

    // Staying in clip inside window does NOT bypass continuously
    act(() => {
      vi.advanceTimersByTime(10);
      chCb!(makeLivePayload(base, { level: 1.2, clip: true }));
    });
    expect(chCommits).toBe(chMounted + 2);
    cleanup();

    // MasterOutputLedMeter: same guarantee
    let mCb: ((live: EngineLiveTelemetry) => void) | null = null;
    let mCommits = 0;
    render(
      <React.Profiler id="m-led" onRender={() => { mCommits += 1; }}>
        <MasterOutputLedMeter
          initialMeters={base.telemetry.masterMeters}
          initialPreFaderMeters={base.telemetry.masterPreFaderMeters}
          subscribeLiveTelemetry={(cb) => {
            mCb = cb;
            return () => {
              mCb = null;
            };
          }}
        />
      </React.Profiler>
    );
    const mMounted = mCommits;
    act(() => {
      mCb!(makeLivePayload(base, { level: 0.25, clip: false }));
    });
    expect(mCommits).toBe(mMounted + 1);
    act(() => {
      vi.advanceTimersByTime(10);
      mCb!(makeLivePayload(base, { level: 1.5, clip: true }));
    });
    expect(mCommits).toBe(mMounted + 2);
    expect(screen.getByTestId('master-post-fader-led-meter').getAttribute('data-clip')).toBe('true');
    cleanup();

    // MeterBridge244: respects 60 ms throttle and bypasses on CLIP transition
    const bridgeSubs = new Set<(live: EngineLiveTelemetry) => void>();
    let bridgeCommits = 0;
    const noop = () => {};
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    render(
      <React.Profiler id="bridge-throttle" onRender={() => { bridgeCommits += 1; }}>
        <MeterBridge244
          telemetry={base.telemetry}
          subscribeLiveTelemetry={(cb) => {
            bridgeSubs.add(cb);
            return () => bridgeSubs.delete(cb);
          }}
          dbxEnabled={false}
          recordingMode={snap.session.recordingMode}
          micConnected={false}
          availablePhysicalInputs={4}
          hardwareConfig={TEAC_144_HARDWARE_CONFIG}
          channels={snap.session.mixer.channels}
          transportState="PLAY"
          onToggleDbx={noop}
          onChangeRecordingMode={noop}
          onConnectMicrophone={noop}
          onTriggerSynthNote={noop}
        />
      </React.Profiler>
    );
    const bridgeMounted = bridgeCommits;
    act(() => {
      for (const cb of bridgeSubs) cb(makeLivePayload(base, { level: 0.3, clip: false }));
    });
    const afterFirst = bridgeCommits;
    expect(afterFirst).toBeGreaterThan(bridgeMounted);
    act(() => {
      vi.advanceTimersByTime(16);
      for (const cb of bridgeSubs) cb(makeLivePayload(base, { level: 0.55, clip: false }));
    });
    expect(bridgeCommits).toBe(afterFirst);
    act(() => {
      vi.advanceTimersByTime(5);
      for (const cb of bridgeSubs) cb(makeLivePayload(base, { level: 1.5, clip: true }));
    });
    expect(bridgeCommits).toBeGreaterThan(afterFirst);
  });

  it('pauses useInputSignalFeed polling while document is hidden and resumes on visibilitychange', () => {
    vi.useFakeTimers();
    let hidden = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });

    const getLevels = vi.fn(() => [0, 0, 0, 0, 0, 0]);
    const mockEngine = { getChannelInputSignalLevels: getLevels } as unknown as AudioEngine;

    const Harness: React.FC = () => {
      useInputSignalFeed(mockEngine, true);
      return null;
    };

    const { unmount } = render(<Harness />);
    expect(getLevels).toHaveBeenCalledTimes(1);

    hidden = true;
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(getLevels).toHaveBeenCalledTimes(1);

    hidden = false;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(getLevels).toHaveBeenCalledTimes(2);

    unmount();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(getLevels).toHaveBeenCalledTimes(2);
  });

  it('toggles Eco UI button inside MeterBridge244/CassetteBay without breaking playback state', () => {
    setLowPowerVisualMode(false);
    const noop = () => {};
    const engine = new AudioEngine();
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    const base = engine.getLiveTelemetry();

    const { rerender } = render(
      <CassetteBay244
        cassette={snap.cassette}
        transport={snap.session.transport}
        reelGeometry={base.reelGeometry}
        tracks={snap.session.tracks}
        hardwareConfig={TEAC_144_HARDWARE_CONFIG}
        onResetCounter={noop}
        onZeroReturn={noop}
        onChangePitch={noop}
        onChangeFormulation={noop}
        onSeekMeters={noop}
        onSetLoopIn={noop}
        onSetLoopOut={noop}
      />
    );
    expect(screen.getByTestId('tape-timeline-panel')).toBeTruthy();

    // Toggling Eco mode triggers zero errors and preserves timeline UI
    act(() => {
      setLowPowerVisualMode(true);
    });
    rerender(
      <CassetteBay244
        cassette={snap.cassette}
        transport={snap.session.transport}
        reelGeometry={base.reelGeometry}
        tracks={snap.session.tracks}
        hardwareConfig={TEAC_144_HARDWARE_CONFIG}
        onResetCounter={noop}
        onZeroReturn={noop}
        onChangePitch={noop}
        onChangeFormulation={noop}
        onSeekMeters={noop}
        onSetLoopIn={noop}
        onSetLoopOut={noop}
      />
    );
    expect(fireEvent.click(screen.getByTestId('timeline-set-in-btn'))).toBe(true);
  });

  it('boots in ECO ON even if localStorage previously stored OFF, syncs DOM/button/storage, and allows session toggle', async () => {
    // 1. Fresh boot with stale OFF in localStorage must still force ECO ON immediately
    window.localStorage.setItem(LOW_POWER_STORAGE_KEY, '0');
    document.documentElement.setAttribute('data-ui-eco', 'false');

    vi.resetModules();
    const freshTelemetry = await import('../../app/useUiLiveTelemetry');
    expect(freshTelemetry.isLowPowerVisualMode()).toBe(true);
    expect(document.documentElement.getAttribute('data-ui-eco')).toBe('true');
    expect(window.localStorage.getItem(LOW_POWER_STORAGE_KEY)).toBe('1');
    expect(freshTelemetry.getUiMetersIntervalMs()).toBe(UI_LOW_POWER_METERS_INTERVAL_MS);
    expect(freshTelemetry.getUiTimelineIntervalMs()).toBe(UI_LOW_POWER_TIMELINE_INTERVAL_MS);

    // 2. Also verify our main module instance boots coherently with App UI
    setLowPowerVisualMode(true);
    const { container, unmount } = render(<App />);
    const btn = screen.getByTestId('toggle-ui-eco-btn');
    const appRoot = container.querySelector('[data-ui-eco]');

    expect(btn.textContent?.trim()).toBe('ECO ON');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.getAttribute('data-ui-eco')).toBe('true');
    expect(appRoot?.getAttribute('data-ui-eco')).toBe('true');
    expect(window.localStorage.getItem(LOW_POWER_STORAGE_KEY)).toBe('1');
    expect(getUiMetersIntervalMs()).toBe(UI_LOW_POWER_METERS_INTERVAL_MS);
    expect(getUiTimelineIntervalMs()).toBe(UI_LOW_POWER_TIMELINE_INTERVAL_MS);

    // 3. Manual deactivation during session -> ECO OFF, normal intervals, CSS & storage synced
    fireEvent.click(btn);
    expect(btn.textContent?.trim()).toBe('ECO OFF');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(document.documentElement.getAttribute('data-ui-eco')).toBe('false');
    expect(appRoot?.getAttribute('data-ui-eco')).toBe('false');
    expect(window.localStorage.getItem(LOW_POWER_STORAGE_KEY)).toBe('0');
    expect(isLowPowerVisualMode()).toBe(false);
    expect(getUiMetersIntervalMs()).toBe(UI_METERS_INTERVAL_MS);
    expect(getUiTimelineIntervalMs()).toBe(UI_TIMELINE_INTERVAL_MS);

    // 4. Manual reactivation during session -> ECO ON again
    fireEvent.click(btn);
    expect(btn.textContent?.trim()).toBe('ECO ON');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.getAttribute('data-ui-eco')).toBe('true');
    expect(appRoot?.getAttribute('data-ui-eco')).toBe('true');
    expect(window.localStorage.getItem(LOW_POWER_STORAGE_KEY)).toBe('1');
    expect(isLowPowerVisualMode()).toBe(true);
    expect(getUiMetersIntervalMs()).toBe(UI_LOW_POWER_METERS_INTERVAL_MS);
    expect(getUiTimelineIntervalMs()).toBe(UI_LOW_POWER_TIMELINE_INTERVAL_MS);

    unmount();

    // 5. Simulate restart after leaving ECO OFF in localStorage -> boots ECO ON again
    window.localStorage.setItem(LOW_POWER_STORAGE_KEY, '0');
    document.documentElement.setAttribute('data-ui-eco', 'false');
    vi.resetModules();
    const restartedTelemetry = await import('../../app/useUiLiveTelemetry');
    expect(restartedTelemetry.isLowPowerVisualMode()).toBe(true);
    expect(document.documentElement.getAttribute('data-ui-eco')).toBe('true');
    expect(window.localStorage.getItem(LOW_POWER_STORAGE_KEY)).toBe('1');
  });

  it('schedules cassette reel rAF when ECO is turned OFF and stops it when ECO is ON', () => {
    const rafCalls: FrameRequestCallback[] = [];
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        rafCalls.push(cb);
        return rafCalls.length;
      })
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const engine = new AudioEngine();
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    const base = engine.getLiveTelemetry();
    const noop = () => {};

    // Start in ECO ON -> zero rAF
    setLowPowerVisualMode(true);
    const { unmount } = render(
      <CassetteBay244
        cassette={snap.cassette}
        transport={{ ...snap.session.transport, state: 'PLAY', headEngagement: 1 }}
        reelGeometry={{
          ...base.reelGeometry,
          supplyAngularVelocityRadPerSec: -2.2,
          takeUpAngularVelocityRadPerSec: 2.8,
        }}
        tracks={snap.session.tracks}
        hardwareConfig={TEAC_144_HARDWARE_CONFIG}
        onResetCounter={noop}
        onZeroReturn={noop}
        onChangePitch={noop}
        onChangeFormulation={noop}
        onSeekMeters={noop}
      />
    );
    expect(rafCalls.length).toBe(0);

    // Manually turn ECO OFF -> reel rAF loop starts
    act(() => {
      setLowPowerVisualMode(false);
    });
    expect(rafCalls.length).toBeGreaterThan(0);

    // Turn ECO ON again -> no further rAF scheduled
    const countBeforeEcoOn = rafCalls.length;
    act(() => {
      setLowPowerVisualMode(true);
    });
    expect(rafCalls.length).toBe(countBeforeEcoOn);
    unmount();
  });

  it('keeps reduced update intervals in ECO ON for meters (100 ms) and timeline playhead (150 ms)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    setLowPowerVisualMode(true);

    const engine = new AudioEngine();
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    const base = engine.getLiveTelemetry();

    // Meter throttled to 100 ms in ECO ON (does not commit at 60 ms)
    let mCb: ((live: EngineLiveTelemetry) => void) | null = null;
    let mCommits = 0;
    const { unmount: unmountMeter } = render(
      <React.Profiler id="eco-meter" onRender={() => { mCommits += 1; }}>
        <ChannelInputLedMeter
          channelNumber={1}
          initialMeter={createIdleStageMeterTelemetry()}
          subscribeLiveTelemetry={(cb) => {
            mCb = cb;
            return () => {
              mCb = null;
            };
          }}
        />
      </React.Profiler>
    );
    const mounted = mCommits;
    act(() => {
      mCb!(makeLivePayload(base, { level: 0.3, clip: false }));
    });
    expect(mCommits).toBe(mounted + 1);
    act(() => {
      vi.advanceTimersByTime(UI_METERS_INTERVAL_MS);
      mCb!(makeLivePayload(base, { level: 0.6, clip: false }));
    });
    expect(mCommits).toBe(mounted + 1);
    act(() => {
      vi.advanceTimersByTime(UI_LOW_POWER_METERS_INTERVAL_MS - UI_METERS_INTERVAL_MS);
      mCb!(makeLivePayload(base, { level: 0.6, clip: false }));
    });
    expect(mCommits).toBe(mounted + 2);
    unmountMeter();

    // Timeline playhead throttled to 150 ms in ECO ON (does not flush at 85 ms)
    const listeners = new Set<(live: EngineLiveTelemetry) => void>();
    const { unmount: unmountTimeline } = render(
      <TapeTimelinePanel
        cassette={snap.cassette}
        transport={snap.session.transport}
        subscribeLiveTelemetry={(cb) => {
          listeners.add(cb);
          return () => {
            listeners.delete(cb);
          };
        }}
        tracks={snap.session.tracks}
        loop={{ enabled: false, inMeters: null, outMeters: null }}
        nominalSpeedMetersPerSec={TEAC_144_HARDWARE_CONFIG.tapeSpeed.nominalSpeedMetersPerSec}
      />
    );
    const slider = screen.getByRole('slider', {
      name: /Línea de tiempo navegable de la cinta/i,
    });
    act(() => {
      for (const cb of listeners) cb(makeLivePayload(base, { positionMeters: 0.05 }));
    });
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(0.05, 2);
    act(() => {
      vi.advanceTimersByTime(20);
      for (const cb of listeners) cb(makeLivePayload(base, { positionMeters: 0.09 }));
      vi.advanceTimersByTime(UI_TIMELINE_INTERVAL_MS);
    });
    // Still 0.05 at 105 ms elapsed (< 150 ms ECO interval)
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(0.05, 2);
    act(() => {
      vi.advanceTimersByTime(UI_LOW_POWER_TIMELINE_INTERVAL_MS - UI_TIMELINE_INTERVAL_MS);
    });
    expect(Number(slider.getAttribute('aria-valuenow'))).toBeCloseTo(0.09, 2);
    unmountTimeline();
  });

  it('renders stark simplified static visuals in ECO ON and restores full analog SVG visuals in ECO OFF', () => {
    const engine = new AudioEngine();
    engine.selectMachine('teac-144');
    const snap = engine.getSnapshot();
    const base = engine.getLiveTelemetry();
    const noop = () => {};

    // 1. ECO ON -> static simplified cassette (no SVG), flat bar VU (no SVG), opaque LED off segments
    setLowPowerVisualMode(true);
    const { container: vuContainer, unmount: unmountVu } = render(
      <VuMeter label="CH 1" level={0.5} peak={false} stageTag="PB" />
    );
    expect(screen.getByTestId('vu-meter-eco')).toBeTruthy();
    expect(screen.getByTestId('vu-meter-eco-bar')).toBeTruthy();
    expect(vuContainer.querySelector('svg')).toBeNull();

    // Turning ECO OFF restores full analog SVG VU dial with rotating needle
    act(() => {
      setLowPowerVisualMode(false);
    });
    expect(screen.queryByTestId('vu-meter-eco')).toBeNull();
    const svgNeedle = vuContainer.querySelector('svg g[transform^="rotate("]');
    expect(svgNeedle).not.toBeNull();
    unmountVu();

    // 2. CassetteBay244: ECO ON renders static schematic (no SVG); ECO OFF restores full SVG cassette
    setLowPowerVisualMode(true);
    const { container: bayContainer, unmount: unmountBay } = render(
      <CassetteBay244
        cassette={snap.cassette}
        transport={{ ...snap.session.transport, state: 'STOP' }}
        reelGeometry={base.reelGeometry}
        tracks={snap.session.tracks}
        hardwareConfig={TEAC_144_HARDWARE_CONFIG}
        onResetCounter={noop}
        onZeroReturn={noop}
        onChangePitch={noop}
        onChangeFormulation={noop}
        onSeekMeters={noop}
      />
    );
    expect(screen.getByTestId('cassette-eco-static')).toBeTruthy();
    expect(bayContainer.querySelector('svg[aria-label^="Cassette"]')).toBeNull();

    act(() => {
      setLowPowerVisualMode(false);
    });
    expect(screen.queryByTestId('cassette-eco-static')).toBeNull();
    expect(bayContainer.querySelector('svg[aria-label^="Cassette"]')).not.toBeNull();
    unmountBay();

    // 3. LED meter: opaque flat off color in ECO ON (no translucent rgba)
    setLowPowerVisualMode(true);
    const { container: ledContainer, unmount: unmountLed } = render(
      <ChannelInputLedMeter
        channelNumber={1}
        initialMeter={createIdleStageMeterTelemetry()}
      />
    );
    const firstLed = ledContainer.querySelector('[data-led-id="sig"]') as HTMLElement;
    expect(firstLed.style.opacity).toBe('1');
    expect(firstLed.style.backgroundColor).not.toContain('rgba(');
    unmountLed();
  });
});
