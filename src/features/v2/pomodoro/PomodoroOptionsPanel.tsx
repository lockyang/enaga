import { Volume2, VolumeX } from 'lucide-react';
import { m } from 'motion/react';
import { Input } from '../../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select';
import type { TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { SPRING_TACTILE } from '../../../ui/motion/presets';
import { VernierScrubber } from '../../../ui/primitives/VernierScrubber';
import type { TimerMode, TimerPhase } from './pomodoroLogic';
import type { NoiseKind } from './whiteNoise';

const NO_TASK_VALUE = '__none__';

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
  const { t } = useI18n();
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
          <span>{noisePlaying ? t('pomodoro.noise.on') : t('pomodoro.noise.off')}</span>
          {noisePlaying ? <NoiseEqualizer /> : null}
        </button>

        <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-0.5">
          {(
            [
              { id: 'brown', label: t('pomodoro.noise.brown') },
              { id: 'white', label: t('pomodoro.noise.white') },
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

      <span className="text-[11px] text-[var(--text-muted)]">{t('pomodoro.noise.engineNote')}</span>
    </div>
  );
}

function FocusTaskAndNoteFields({
  activeTasks,
  selectedTaskId,
  onChangeTaskId,
  note,
  onChangeNote,
}: {
  activeTasks: readonly TaskEntity[];
  selectedTaskId: string | null;
  onChangeTaskId: (id: string | null) => void;
  note: string;
  onChangeNote: (next: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          {t('pomodoro.task.label')}
        </span>
        <Select
          value={selectedTaskId ?? NO_TASK_VALUE}
          onValueChange={(value) => onChangeTaskId(value === NO_TASK_VALUE ? null : value)}
        >
          <SelectTrigger
            data-testid="pomodoro-task-select"
            aria-label={t('pomodoro.task.label')}
            className="h-9 text-[13px]"
          >
            <SelectValue placeholder={t('pomodoro.task.none')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_TASK_VALUE}>{t('pomodoro.task.none')}</SelectItem>
            {activeTasks.map((task) => (
              <SelectItem key={task.id} value={task.id}>
                {task.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">
          {t('pomodoro.note.label')}
        </span>
        <Input
          type="text"
          data-testid="pomodoro-note-input"
          aria-label={t('pomodoro.note.label')}
          value={note}
          onChange={(e) => onChangeNote(e.target.value)}
          placeholder={t('pomodoro.note.placeholder')}
          className="h-9 text-[13px]"
        />
      </label>
    </div>
  );
}

export function FocusOptionsPanel({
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
  const { t } = useI18n();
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
            unit={t('pomodoro.durationUnit')}
            label={t('pomodoro.durationLabel')}
            variant="featured"
            testId="pomodoro-duration-scrubber"
            onChange={onChangeDuration}
          />
        </div>
      )}

      <FocusTaskAndNoteFields
        activeTasks={activeTasks}
        selectedTaskId={selectedTaskId}
        onChangeTaskId={onChangeTaskId}
        note={note}
        onChangeNote={onChangeNote}
      />

      <WhiteNoiseBar
        noisePlaying={noisePlaying}
        noiseKind={noiseKind}
        onToggleNoise={onToggleNoise}
        onChangeNoiseKind={onChangeNoiseKind}
      />
    </div>
  );
}
