import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Menu, PanelLeft, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useMemo } from 'react';
import { Input } from '../../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select';
import {
  DEFAULT_SETTINGS_ID,
  type PomodoroSessionEntity,
  type TaskEntity,
} from '../../../core/types';
import { db, repos } from '../../../db/singleton';
import { useAppStore } from '../../../state/appStore';
import { SPRING_TACTILE } from '../../../ui/motion/presets';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { VernierScrubber } from '../../../ui/primitives/VernierScrubber';
import { ContextualTipBar } from '../../onboarding/ContextualTipBar';
import { useTodayIso } from '../../tasks/useTodayIso';
import { PomodoroRing } from './PomodoroRing';
import { PomodoroStats } from './PomodoroStats';
import { formatClockSeconds, type TimerMode, type TimerPhase } from './pomodoroLogic';
import { usePomodoroTimer } from './usePomodoroTimer';
import type { NoiseKind } from './whiteNoise';

export interface PomodoroViewProps {
  isMobile?: boolean | undefined;
  showSidebarToggle?: boolean | undefined;
  onToggleSidebar?: (() => void) | undefined;
}

function PomodoroHeader({ isMobile, showSidebarToggle, onToggleSidebar }: PomodoroViewProps) {
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
      <div className="flex items-center gap-2.5">
        {showSidebarToggle && onToggleSidebar && (
          <button
            type="button"
            data-testid="sidebar-toggle"
            onClick={onToggleSidebar}
            aria-label="切换导航栏"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {isMobile ? <Menu className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>
        )}
        <h1 className="text-[18px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-[20px] md:leading-7">
          番茄专注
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
  const options: readonly { id: TimerMode; label: string }[] = [
    { id: 'countdown', label: '倒计时' },
    { id: 'stopwatch', label: '正计时' },
  ];

  return (
    <div
      role="tablist"
      aria-label="计时模式"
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
  const startLabel = phase === 'running' ? '暂停' : phase === 'paused' ? '继续专注' : '开始专注';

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
        <span>完成并保存</span>
      </button>

      <button
        type="button"
        data-testid="pomodoro-reset-btn"
        disabled={phase === 'idle'}
        onClick={onAbortReset}
        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-[13px] font-medium text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>放弃</span>
      </button>
    </div>
  );
}

function NoiseEqualizer() {
  return (
    <span aria-hidden="true" className="inline-flex h-3 items-end gap-[2px]">
      {[0, 180, 360].map((delay) => (
        <span
          key={delay}
          style={{ animationDelay: `${delay}ms` }}
          className="enaga-eq-bar h-2.5 w-[2px] rounded-full bg-[var(--accent-cobalt)]"
        />
      ))}
    </span>
  );
}

function WhiteNoiseBar({
  noisePlaying,
  noiseKind,
  onToggleNoise,
  onChangeNoiseKind,
}: {
  noisePlaying: boolean;
  noiseKind: NoiseKind;
  onToggleNoise: () => void;
  onChangeNoiseKind: (kind: NoiseKind) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="pomodoro-noise-toggle"
          aria-pressed={noisePlaying}
          onClick={onToggleNoise}
          className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 text-[12px] font-medium transition-[background-color,border-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] active:scale-95 ${
            noisePlaying
              ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]'
              : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}
        >
          {noisePlaying ? (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{noisePlaying ? '白噪音开启' : '白噪音'}</span>
          {noisePlaying ? <NoiseEqualizer /> : null}
        </button>

        <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-0.5">
          {(
            [
              { id: 'brown', label: '棕噪' },
              { id: 'white', label: '白噪' },
            ] as const
          ).map((opt) => {
            const active = noiseKind === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`pomodoro-noise-${opt.id}`}
                aria-pressed={active}
                onClick={() => onChangeNoiseKind(opt.id)}
                className={`relative rounded-[var(--radius-xs)] px-2 py-1 text-[11px] font-medium transition-colors duration-[var(--dur-instant)] ${
                  active
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active ? (
                  <m.span
                    layoutId="pomodoro-noise-pill"
                    transition={SPRING_TACTILE}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-[var(--radius-xs)] bg-[var(--bg-canvas)] shadow-xs"
                  />
                ) : null}
                <span className="relative z-10">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <span className="text-[11px] text-[var(--text-muted)]">Web Audio 本地实时合成</span>
    </div>
  );
}

const NO_TASK_VALUE = '__none__';

function FocusOptionsPanel({
  mode,
  phase,
  durationMinutes,
  onChangeDuration,
  activeTasks,
  selectedTaskId,
  onChangeTaskId,
  note,
  onChangeNote,
  noisePlaying,
  noiseKind,
  onToggleNoise,
  onChangeNoiseKind,
}: {
  mode: TimerMode;
  phase: TimerPhase;
  durationMinutes: number;
  onChangeDuration: (val: number) => void;
  activeTasks: readonly TaskEntity[];
  selectedTaskId: string | null;
  onChangeTaskId: (id: string | null) => void;
  note: string;
  onChangeNote: (next: string) => void;
  noisePlaying: boolean;
  noiseKind: NoiseKind;
  onToggleNoise: () => void;
  onChangeNoiseKind: (kind: NoiseKind) => void;
}) {
  return (
    <div className="flex flex-col gap-4 border-t border-[var(--border-subtle)] pt-4">
      {mode === 'countdown' && (
        <div className={phase !== 'idle' ? 'pointer-events-none opacity-60' : ''}>
          <VernierScrubber
            value={durationMinutes}
            min={5}
            max={90}
            step={1}
            majorInterval={5}
            unit="分钟"
            label="专注时长"
            variant="featured"
            testId="pomodoro-duration-scrubber"
            onChange={onChangeDuration}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">关联任务</span>
          <Select
            value={selectedTaskId ?? NO_TASK_VALUE}
            onValueChange={(value) => onChangeTaskId(value === NO_TASK_VALUE ? null : value)}
          >
            <SelectTrigger
              data-testid="pomodoro-task-select"
              aria-label="关联任务"
              className="h-9 text-[13px]"
            >
              <SelectValue placeholder="不关联任务（自由专注）" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_TASK_VALUE}>不关联任务（自由专注）</SelectItem>
              {activeTasks.map((task) => (
                <SelectItem key={task.id} value={task.id}>
                  {task.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">专注备注</span>
          <Input
            type="text"
            data-testid="pomodoro-note-input"
            aria-label="专注备注"
            value={note}
            onChange={(e) => onChangeNote(e.target.value)}
            placeholder="记录本轮目标或心得（可选）"
            className="h-9 text-[13px]"
          />
        </label>
      </div>

      <WhiteNoiseBar
        noisePlaying={noisePlaying}
        noiseKind={noiseKind}
        onToggleNoise={onToggleNoise}
        onChangeNoiseKind={onChangeNoiseKind}
      />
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
                useAppStore.getState().showToast({ message: '保存专注记录失败' });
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
