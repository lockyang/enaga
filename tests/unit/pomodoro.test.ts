import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PomodoroSessionEntity } from '../../src/core/types';
import {
  computeCountdownRemainingMs,
  computeFocusStats,
  computeStopwatchElapsedSec,
  formatClockSeconds,
} from '../../src/features/v2/pomodoro/pomodoroLogic';
import { createWhiteNoiseEngine } from '../../src/features/v2/pomodoro/whiteNoise';

function makeSession(
  overrides: Partial<PomodoroSessionEntity> & { startedAt: number; durationSec: number },
): PomodoroSessionEntity {
  const { startedAt, durationSec, ...rest } = overrides;
  return {
    id: crypto.randomUUID(),
    taskId: null,
    startedAt,
    endedAt: startedAt + durationSec * 1000,
    durationSec,
    mode: 'countdown',
    completed: true,
    note: '',
    createdAt: startedAt,
    updatedAt: startedAt,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {},
    ...rest,
  };
}

function localTimestamp(isoDate: string, hour = 10, minute = 0): number {
  const [y = 2026, m = 1, d = 1] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute, 0, 0).getTime();
}

describe('pomodoroLogic timestamp calibration', () => {
  it('reconciles countdown remaining time accurately after a 15-minute suspend jump', () => {
    const startedAt = 1_700_000_000_000;
    const durationMs = 25 * 60_000;
    const fifteenMinutesMs = 15 * 60_000;

    // Immediately after start
    expect(computeCountdownRemainingMs(startedAt, durationMs, 0, startedAt)).toBe(25 * 60_000);

    // Jump 15 minutes forward (simulating background suspend)
    expect(
      computeCountdownRemainingMs(startedAt, durationMs, 0, startedAt + fifteenMinutesMs),
    ).toBe(10 * 60_000);

    // Jump past end (30 minutes forward) clamps cleanly at 0
    expect(computeCountdownRemainingMs(startedAt, durationMs, 0, startedAt + 30 * 60_000)).toBe(0);
  });

  it('subtracts accumulated pause time for both countdown and stopwatch modes', () => {
    const startedAt = 1_700_000_000_000;
    const durationMs = 25 * 60_000;
    const fifteenMinJump = 15 * 60_000;
    const pausedForThreeMin = 3 * 60_000;

    // Wall clock jumped 18 min total, with 3 min accumulated pause => 15 min active elapsed => 10 min left
    const nowAfterPause = startedAt + fifteenMinJump + pausedForThreeMin;
    expect(
      computeCountdownRemainingMs(startedAt, durationMs, pausedForThreeMin, nowAfterPause),
    ).toBe(10 * 60_000);

    // Stopwatch active elapsed seconds after 15-minute jump + 3-minute pause => 900s
    expect(computeStopwatchElapsedSec(startedAt, pausedForThreeMin, nowAfterPause)).toBe(900);

    // Sub-second remainder is floored for stopwatch
    expect(computeStopwatchElapsedSec(startedAt, 0, startedAt + 42_900)).toBe(42);
  });

  it('formats MM:SS cleanly including >= 60 minute durations', () => {
    expect(formatClockSeconds(0)).toBe('00:00');
    expect(formatClockSeconds(59)).toBe('00:59');
    expect(formatClockSeconds(25 * 60)).toBe('25:00');
    expect(formatClockSeconds(60 * 60)).toBe('60:00');
    expect(formatClockSeconds(90 * 60)).toBe('90:00');
    expect(formatClockSeconds(105 * 60 + 9)).toBe('105:09');
    expect(formatClockSeconds(-12)).toBe('00:00');
    expect(formatClockSeconds(Number.NaN)).toBe('00:00');
  });
});

describe('computeFocusStats daily/weekly aggregation', () => {
  it('aggregates today and current week sessions while ignoring soft-deleted entries', () => {
    // 2026-12-10 is Thursday; Monday-start week is 2026-12-07 .. 2026-12-13
    const todayIso = '2026-12-10';
    const sessions: PomodoroSessionEntity[] = [
      // Today: 25 min + 15 min = 40 min, 2 sessions
      makeSession({ startedAt: localTimestamp('2026-12-10', 9, 0), durationSec: 25 * 60 }),
      makeSession({
        startedAt: localTimestamp('2026-12-10', 14, 30),
        durationSec: 15 * 60,
        mode: 'stopwatch',
      }),
      // Soft-deleted today session (must be ignored)
      makeSession({
        startedAt: localTimestamp('2026-12-10', 16, 0),
        durationSec: 50 * 60,
        deletedAt: localTimestamp('2026-12-10', 16, 5),
      }),
      // Earlier same week (Monday 2026-12-07): 30 min
      makeSession({ startedAt: localTimestamp('2026-12-07', 11, 0), durationSec: 30 * 60 }),
      // Previous week (Sunday 2026-12-06): 45 min (excluded from Mon-start week)
      makeSession({ startedAt: localTimestamp('2026-12-06', 20, 0), durationSec: 45 * 60 }),
    ];

    expect(computeFocusStats(sessions, todayIso, 1)).toEqual({
      todayMinutes: 40,
      todaySessions: 2,
      weekMinutes: 70,
      weekSessions: 3,
    });

    // With Sunday-start week (2026-12-06 .. 2026-12-12), Sunday Dec 6 is included
    expect(computeFocusStats(sessions, todayIso, 0)).toEqual({
      todayMinutes: 40,
      todaySessions: 2,
      weekMinutes: 115,
      weekSessions: 4,
    });
  });
});

describe('createWhiteNoiseEngine lazy AudioContext lifecycle', () => {
  const originalWindow = globalThis.window;
  const originalNavigator = globalThis.navigator;
  const originalDocument = globalThis.document;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Object.defineProperty(globalThis, 'window', { value: originalWindow, configurable: true });
    }
    if (originalNavigator === undefined) {
      Reflect.deleteProperty(globalThis, 'navigator');
    } else {
      Object.defineProperty(globalThis, 'navigator', {
        value: originalNavigator,
        configurable: true,
      });
    }
    if (originalDocument === undefined) {
      Reflect.deleteProperty(globalThis, 'document');
    } else {
      Object.defineProperty(globalThis, 'document', {
        value: originalDocument,
        configurable: true,
      });
    }
  });

  function installAudioMocks(initialState: AudioContextState = 'running') {
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const disconnectMock = vi.fn();
    const suspendMock = vi.fn().mockResolvedValue(undefined);
    const closeMock = vi.fn().mockResolvedValue(undefined);
    const resumeMock = vi.fn().mockResolvedValue(undefined);
    const listeners = new Map<string, Set<() => void>>();
    const docListeners = new Map<string, Set<() => void>>();
    const createdSources: Array<{ loop: boolean; start: typeof startMock }> = [];

    const mockContext = {
      sampleRate: 44_100,
      state: initialState,
      destination: {},
      createBuffer: (_channels: number, length: number, rate: number) => ({
        duration: length / rate,
        getChannelData: () => new Float32Array(length),
      }),
      createBufferSource: () => {
        const src = {
          buffer: null as unknown,
          loop: false,
          loopStart: 0,
          loopEnd: 0,
          connect: vi.fn(),
          disconnect: disconnectMock,
          start: startMock,
          stop: stopMock,
        };
        createdSources.push(src);
        return src;
      },
      createBiquadFilter: () => ({
        type: 'lowpass',
        frequency: { value: 0 },
        connect: vi.fn(),
        disconnect: disconnectMock,
      }),
      createGain: () => ({
        gain: { value: 0 },
        connect: vi.fn(),
        disconnect: disconnectMock,
      }),
      addEventListener: (event: string, cb: () => void) => {
        const set = listeners.get(event) ?? new Set<() => void>();
        set.add(cb);
        listeners.set(event, set);
      },
      removeEventListener: (event: string, cb: () => void) => {
        listeners.get(event)?.delete(cb);
      },
      suspend: suspendMock,
      resume: resumeMock,
      close: closeMock,
    };

    const ctorSpy = vi.fn(function MockAudioContext() {
      return mockContext;
    });
    const audioSession = { type: 'playback' };

    Object.defineProperty(globalThis, 'window', {
      value: { AudioContext: ctorSpy },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: { audioSession },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        visibilityState: 'visible',
        addEventListener: (event: string, cb: () => void) => {
          const set = docListeners.get(event) ?? new Set<() => void>();
          set.add(cb);
          docListeners.set(event, set);
        },
        removeEventListener: (event: string, cb: () => void) => {
          docListeners.get(event)?.delete(cb);
        },
      },
      configurable: true,
    });

    return {
      ctorSpy,
      mockContext,
      audioSession,
      startMock,
      stopMock,
      suspendMock,
      closeMock,
      resumeMock,
      createdSources,
      emitDocEvent: (event: string) => {
        docListeners.get(event)?.forEach((cb) => cb());
      },
    };
  }

  it('keeps ambient audioSession, reuses AudioContext across toggles and kind switches, and closes on dispose', () => {
    const m = installAudioMocks('running');

    const engine = createWhiteNoiseEngine('brown');
    expect(m.ctorSpy).not.toHaveBeenCalled();
    expect(engine.isPlaying()).toBe(false);

    // Changing kind while off must not create AudioContext
    engine.setKind('white');
    expect(m.ctorSpy).not.toHaveBeenCalled();

    // Toggle ON configures ambient session, unlocks synchronously, and starts looping source
    engine.setKind('brown');
    expect(engine.toggle()).toBe(true);
    expect(m.ctorSpy).toHaveBeenCalledTimes(1);
    expect(m.audioSession.type).toBe('ambient');
    expect(m.startMock).toHaveBeenCalledTimes(2); // 1 silent unlock + 1 noise loop
    expect(m.createdSources.at(-1)?.loop).toBe(true);
    expect(engine.isPlaying()).toBe(true);

    // Switching noise kind while playing reuses the SAME AudioContext without closing it
    engine.setKind('white');
    expect(m.ctorSpy).toHaveBeenCalledTimes(1);
    expect(m.stopMock).toHaveBeenCalledTimes(1);
    expect(m.startMock).toHaveBeenCalledTimes(3);
    expect(m.createdSources.at(-1)?.loop).toBe(true);

    // Toggle OFF suspends AudioContext (without closing) so iOS keeps gesture unlock
    expect(engine.toggle()).toBe(false);
    expect(m.stopMock).toHaveBeenCalledTimes(2);
    expect(m.suspendMock).toHaveBeenCalledTimes(1);
    expect(m.closeMock).not.toHaveBeenCalled();
    expect(engine.isPlaying()).toBe(false);

    // Toggle ON again reuses same AudioContext and resumes if suspended
    m.mockContext.state = 'suspended';
    expect(engine.toggle()).toBe(true);
    expect(m.ctorSpy).toHaveBeenCalledTimes(1);
    expect(m.resumeMock).toHaveBeenCalledTimes(1);

    // Interruption / visibility resume while playing calls resume()
    m.mockContext.state = 'interrupted' as AudioContextState;
    m.emitDocEvent('visibilitychange');
    expect(m.resumeMock).toHaveBeenCalledTimes(2);

    // Dispose closes the AudioContext completely
    engine.dispose();
    expect(m.closeMock).toHaveBeenCalledTimes(1);
    expect(engine.isPlaying()).toBe(false);
  });
});
