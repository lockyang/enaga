import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Menu, PanelLeft, Pause, Play, RotateCcw } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useMemo } from 'react';
import {
  DEFAULT_SETTINGS_ID,
  type PomodoroSessionEntity,
  type TaskEntity,
} from '../../../core/types';
import { db, repos } from '../../../db/singleton';
import { useI18n } from '../../../i18n';
import { useAppStore } from '../../../state/appStore';
import { SPRING_TACTILE } from '../../../ui/motion/presets';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { ContextualTipBar } from '../../onboarding/ContextualTipBar';
import { useTodayIso } from '../../tasks/useTodayIso';
import { FocusOptionsPanel } from './PomodoroOptionsPanel';
import { PomodoroRing } from './PomodoroRing';
import { PomodoroStats } from './PomodoroStats';
import { formatClockSeconds, type TimerMode, type TimerPhase } from './pomodoroLogic';
import { usePomodoroTimer } from './usePomodoroTimer';

export interface PomodoroViewProps {
  isMobile?: boolean | undefined;
  showSidebarToggle?: boolean | undefined;
  onToggleSidebar?: (() => void) | undefined;
}

function PomodoroHeader({ isMobile, showSidebarToggle, onToggleSidebar }: PomodoroViewProps) {
  const { t } = useI18n();
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
      <div className="flex items-center gap-2.5">
        {showSidebarToggle && onToggleSidebar && (
          <button
            type="button"
            data-testid="sidebar-toggle"
            onClick={onToggleSidebar}
            aria-label={t('pomodoro.toggleSidebar')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {isMobile ? <Menu className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>
        )}
        <h1 className="text-[18px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-[20px] md:leading-7">
          {t('pomodoro.title')}
        </h1>
      </div>
    </header>
  );
}

function ModeSwitchBar({
  mode,
  disabled,
  onChangeMode,
}: {
  mode: TimerMode;
  disabled: boolean;
  onChangeMode: (next: TimerMode) => void;
}) {
  const { t } = useI18n();
  const options: readonly { id: TimerMode; label: string }[] = [
    { id: 'countdown', label: t('pomodoro.mode.countdown') },
    { id: 'stopwatch', label: t('pomodoro.mode.stopwatch') },
  ];

  return (
    <div
      role="tablist"
      aria-label={t('pomodoro.mode.ariaLabel')}
      className="inline-flex rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-1"
    >
      {options.map((opt) => {
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            data-testid={`pomodoro-mode-${opt.id}`}
            aria-selected={active}
            disabled={disabled}
            onClick={() => onChangeMode(opt.id)}
            className={`relative rounded-[var(--radius-sm)] px-4 py-1.5 text-[12px] font-medium transition-colors duration-[var(--dur-fast)] ${
              active
                ? 'text-[var(--accent-cobalt)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            {active ? (
              <m.span
                layoutId="pomodoro-mode-pill"
                transition={SPRING_TACTILE}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[var(--radius-sm)] bg-[var(--accent-subtle)]"
              />
            ) : null}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function TimerControls({
  phase,
  onStartOrPause,
  onCompleteAndSave,
  onAbortReset,
}: {
  phase: TimerPhase;
  onStartOrPause: () => void;
  onCompleteAndSave: () => void;
  onAbortReset: () => void;
}) {
  const { t } = useI18n();
  const startLabel =
    phase === 'running'
      ? t('pomodoro.controls.pause')
      : phase === 'paused'
        ? t('pomodoro.controls.resume')
        : t('pomodoro.controls.start');

  return (
    <div className="flex flex-wrap items-center justify-center gap-2.5">
      <m.button
        type="button"
        data-testid="pomodoro-start-btn"
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.95 }}
        transition={SPRING_TACTILE}
        onClick={onStartOrPause}
        className="inline-flex h-10 min-w-[128px] items-center justify-center gap-2 rounded-[var(--radius-pill)] bg-[var(--accent-cobalt)] px-5 text-[13px] font-medium text-[var(--accent-on-primary)] transition-colors duration-[var(--dur-fast)] hover:bg-[var(--accent-cobalt-hover)] active:bg-[var(--accent-cobalt-active)]"
      >
        <AnimatePresence mode="wait" initial={false}>
          <m.span
            key={phase === 'running' ? 'pause' : 'play'}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={SPRING_TACTILE}
            className="inline-flex"
          >
            {phase === 'running' ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
          </m.span>
        </AnimatePresence>
        <span>{startLabel}</span>
      </m.button>

      <button
        type="button"
        data-testid="pomodoro-complete-btn"
        disabled={phase === 'idle'}
        onClick={onCompleteAndSave}
        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-4 text-[13px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Check className="h-4 w-4 text-[var(--accent-cobalt)]" aria-hidden="true" />
        <span>{t('pomodoro.controls.completeSave')}</span>
      </button>

      <button
        type="button"
        data-testid="pomodoro-reset-btn"
        disabled={phase === 'idle'}
        onClick={onAbortReset}
        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-[13px] font-medium text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t('pomodoro.controls.abort')}</span>
      </button>
    </div>
  );
}

export function PomodoroView({
  isMobile = false,
  showSidebarToggle = false,
  onToggleSidebar,
}: PomodoroViewProps = {}) {
  const allTasks = useLiveQuery(() => db.tasks.toArray(), [], [] as TaskEntity[]);
  const settings = useLiveQuery(() => db.settings.get(DEFAULT_SETTINGS_ID), [], undefined);
  const sessions = useLiveQuery(
    () => repos.listPomodoroSessions(),
    [],
    [] as PomodoroSessionEntity[],
  );

  const activeTasks = useMemo(
    () => allTasks.filter((t) => t.deletedAt === null && t.status === 'active'),
    [allTasks],
  );
  const taskTitleMap = useMemo(() => new Map(allTasks.map((t) => [t.id, t.title])), [allTasks]);

  const { t } = useI18n();
  const timer = usePomodoroTimer(settings?.pomodoroWorkMinutes);
  const todayIso = useTodayIso();

  return (
    <div
      data-testid="v2-pomodoro-view"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
    >
      {!isMobile && (
        <PomodoroHeader
          isMobile={isMobile}
          showSidebarToggle={showSidebarToggle}
          onToggleSidebar={onToggleSidebar}
        />
      )}

      <ContextualTipBar tipId="pomodoro" />

      <ScrollShadowContainer shadowSize="md" scrollClassName="px-4 py-5 md:px-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-5">
          <div className="flex justify-center">
            <ModeSwitchBar
              mode={timer.mode}
              disabled={timer.phase !== 'idle'}
              onChangeMode={timer.handleModeChange}
            />
          </div>

          <PomodoroRing
            formattedTime={formatClockSeconds(timer.displaySeconds)}
            progress={timer.progress}
            phase={timer.phase}
            mode={timer.mode}
          />

          <TimerControls
            phase={timer.phase}
            onStartOrPause={timer.handleStartOrPause}
            onCompleteAndSave={() => {
              void timer.handleCompleteAndSave().catch(() => {
                useAppStore.getState().showToast({ message: t('pomodoro.toast.saveFailed') });
              });
            }}
            onAbortReset={timer.handleAbortReset}
          />

          <FocusOptionsPanel
            mode={timer.mode}
            phase={timer.phase}
            durationMinutes={timer.durationMinutes}
            onChangeDuration={timer.handleDurationChange}
            activeTasks={activeTasks}
            selectedTaskId={timer.selectedTaskId}
            onChangeTaskId={timer.setSelectedTaskId}
            note={timer.note}
            onChangeNote={timer.setNote}
            noisePlaying={timer.noisePlaying}
            noiseKind={timer.noiseKind}
            onToggleNoise={timer.handleToggleNoise}
            onChangeNoiseKind={timer.handleChangeNoiseKind}
          />

          <PomodoroStats
            sessions={sessions}
            taskTitleMap={taskTitleMap}
            todayIso={todayIso}
            weekStart={settings?.weekStart ?? 1}
          />
        </div>
      </ScrollShadowContainer>
    </div>
  );
}
