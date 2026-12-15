import { useCallback, useEffect, useRef, useState } from 'react';
import { repos } from '../../../db/singleton';
import { t } from '../../../i18n';
import { useAppStore } from '../../../state/appStore';
import { syncController } from '../../../sync/syncRuntime';
import {
  computeCountdownRemainingMs,
  computeStopwatchElapsedSec,
  type TimerMode,
  type TimerPhase,
} from './pomodoroLogic';
import { createWhiteNoiseEngine, type NoiseKind } from './whiteNoise';

interface ClockState {
  startedAtMs: number | null;
  accumulatedPauseMs: number;
  pausedAtMs: number | null;
}

const INITIAL_CLOCK: ClockState = {
  startedAtMs: null,
  accumulatedPauseMs: 0,
  pausedAtMs: null,
};

function clampWorkMinutes(minutes: number | undefined): number {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes)) return 25;
  return Math.max(5, Math.min(90, Math.round(minutes)));
}

function computeDisplaySnapshot(
  mode: TimerMode,
  phase: TimerPhase,
  durationMinutes: number,
  clock: ClockState,
  now: number,
): { displaySeconds: number; progress: number } {
  const durationMs = durationMinutes * 60_000;
  if (phase === 'idle' || clock.startedAtMs === null) {
    return {
      displaySeconds: mode === 'countdown' ? durationMinutes * 60 : 0,
      progress: 0,
    };
  }
  const effectiveNow = phase === 'paused' && clock.pausedAtMs !== null ? clock.pausedAtMs : now;
  if (mode === 'countdown') {
    const remainingMs = computeCountdownRemainingMs(
      clock.startedAtMs,
      durationMs,
      clock.accumulatedPauseMs,
      effectiveNow,
    );
    const displaySeconds = remainingMs <= 0 ? 0 : Math.ceil(remainingMs / 1000);
    const progress = durationMs > 0 ? Math.max(0, Math.min(1, 1 - remainingMs / durationMs)) : 0;
    return { displaySeconds, progress };
  }
  const elapsedSec = computeStopwatchElapsedSec(
    clock.startedAtMs,
    clock.accumulatedPauseMs,
    effectiveNow,
  );
  const elapsedMs = Math.max(0, effectiveNow - clock.startedAtMs - clock.accumulatedPauseMs);
  return {
    displaySeconds: elapsedSec,
    progress: (elapsedMs % 60_000) / 60_000,
  };
}

function useWhiteNoiseState() {
  const [noiseKind, setNoiseKind] = useState<NoiseKind>('brown');
  const [noisePlaying, setNoisePlaying] = useState(false);
  const engineRef = useRef(createWhiteNoiseEngine('brown'));

  useEffect(() => {
    const engine = engineRef.current;
    return () => {
      engine.dispose();
    };
  }, []);

  const handleToggleNoise = () => setNoisePlaying(engineRef.current.toggle());
  const handleChangeNoiseKind = (kind: NoiseKind) => {
    setNoiseKind(kind);
    engineRef.current.setKind(kind);
  };

  return { noiseKind, noisePlaying, handleToggleNoise, handleChangeNoiseKind };
}

function useRunningClockSync(params: {
  phase: TimerPhase;
  mode: TimerMode;
  durationMinutes: number;
  clock: ClockState;
  completingRef: React.RefObject<boolean>;
  setTickNow: (now: number) => void;
  onCountdownExpire: (startedAt: number, endedAt: number, durationSec: number) => void;
}) {
  const { phase, mode, durationMinutes, clock, completingRef, setTickNow, onCountdownExpire } =
    params;

  useEffect(() => {
    if (phase !== 'running') return;
    const syncClock = () => {
      const now = Date.now();
      setTickNow(now);
      if (mode !== 'countdown' || clock.startedAtMs === null || completingRef.current) return;
      const durationMs = durationMinutes * 60_000;
      const rem = computeCountdownRemainingMs(
        clock.startedAtMs,
        durationMs,
        clock.accumulatedPauseMs,
        now,
      );
      if (rem <= 0) {
        completingRef.current = true;
        const endedAt = clock.startedAtMs + durationMs + clock.accumulatedPauseMs;
        onCountdownExpire(clock.startedAtMs, endedAt, durationMinutes * 60);
      }
    };
    syncClock();
    const timer = window.setInterval(syncClock, 250);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [clock, completingRef, durationMinutes, mode, onCountdownExpire, phase, setTickNow]);
}

function nextClockOnToggle(
  phase: TimerPhase,
  clock: ClockState,
  now: number,
): { nextPhase: TimerPhase; nextClock: ClockState } {
  if (phase === 'idle') {
    return {
      nextPhase: 'running',
      nextClock: { startedAtMs: now, accumulatedPauseMs: 0, pausedAtMs: null },
    };
  }
  if (phase === 'running') {
    return { nextPhase: 'paused', nextClock: { ...clock, pausedAtMs: now } };
  }
  const extraPause = clock.pausedAtMs !== null ? Math.max(0, now - clock.pausedAtMs) : 0;
  return {
    nextPhase: 'running',
    nextClock: {
      startedAtMs: clock.startedAtMs,
      accumulatedPauseMs: clock.accumulatedPauseMs + extraPause,
      pausedAtMs: null,
    },
  };
}

function usePomodoroPersistence(
  mode: TimerMode,
  note: string,
  selectedTaskId: string | null,
  setNote: (v: string) => void,
) {
  return useCallback(
    async (startedAt: number, endedAt: number, durationSec: number) => {
      await repos.createPomodoroSession({
        taskId: selectedTaskId,
        startedAt,
        endedAt,
        durationSec,
        mode,
        completed: true,
        note: note.trim(),
      });
      syncController.notifyLocalChange();
      setNote('');
      useAppStore.getState().showToast({ message: t('pomodoro.toast.saved') });
    },
    [mode, note, selectedTaskId, setNote],
  );
}

export function usePomodoroTimer(defaultWorkMinutes: number | undefined) {
  const [mode, setMode] = useState<TimerMode>('countdown');
  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [customMinutes, setCustomMinutes] = useState<number | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [clock, setClock] = useState<ClockState>(INITIAL_CLOCK);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const completingRef = useRef(false);
  const durationMinutes = customMinutes ?? clampWorkMinutes(defaultWorkMinutes);
  const noise = useWhiteNoiseState();

  const resetToIdle = useCallback(() => {
    completingRef.current = false;
    setClock(INITIAL_CLOCK);
    setPhase('idle');
    setTickNow(Date.now());
  }, []);

  const persistSession = usePomodoroPersistence(mode, note, selectedTaskId, setNote);

  const onCountdownExpire = useCallback(
    (startedAt: number, endedAt: number, durationSec: number) => {
      resetToIdle();
      void persistSession(startedAt, endedAt, durationSec).catch(() => {
        useAppStore.getState().showToast({ message: t('pomodoro.toast.saveFailed') });
      });
    },
    [persistSession, resetToIdle],
  );

  useRunningClockSync({
    phase,
    mode,
    durationMinutes,
    clock,
    completingRef,
    setTickNow,
    onCountdownExpire,
  });

  const handleStartOrPause = () => {
    const now = Date.now();
    if (phase === 'idle') completingRef.current = false;
    const { nextPhase, nextClock } = nextClockOnToggle(phase, clock, now);
    setTickNow(now);
    setClock(nextClock);
    setPhase(nextPhase);
  };

  const handleCompleteAndSave = async () => {
    if (phase === 'idle' || clock.startedAtMs === null || completingRef.current) return;
    completingRef.current = true;
    const effectiveNow =
      phase === 'paused' && clock.pausedAtMs !== null ? clock.pausedAtMs : Date.now();
    const activeMs = Math.max(0, effectiveNow - clock.startedAtMs - clock.accumulatedPauseMs);
    const durationSec = Math.max(1, Math.round(activeMs / 1000));
    const startedAt = clock.startedAtMs;
    resetToIdle();
    await persistSession(startedAt, effectiveNow, durationSec);
  };

  const snapshot = computeDisplaySnapshot(mode, phase, durationMinutes, clock, tickNow);

  return {
    mode,
    phase,
    durationMinutes,
    selectedTaskId,
    setSelectedTaskId,
    note,
    setNote,
    ...noise,
    displaySeconds: snapshot.displaySeconds,
    progress: snapshot.progress,
    handleStartOrPause,
    handleCompleteAndSave,
    handleAbortReset: resetToIdle,
    handleModeChange: (nextMode: TimerMode) => {
      if (phase === 'idle') {
        setMode(nextMode);
        setTickNow(Date.now());
      }
    },
    handleDurationChange: (nextMinutes: number) => setCustomMinutes(clampWorkMinutes(nextMinutes)),
  };
}
