import { MessageSquare, Pencil, SkipForward } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useMemo, useState } from 'react';
import { Input } from '../../../components/ui/input';
import type { HabitEntity, HabitLogEntity } from '../../../core/types';
import { repos } from '../../../db/singleton';
import { useI18n, type ResolvedLocale, type TranslationKey } from '../../../i18n';
import { isImeComposing } from '../../../lib/ime';
import { useAppStore } from '../../../state/appStore';
import { syncController } from '../../../sync/syncRuntime';
import { CompletionBurst } from '../../../ui/motion/CompletionBurst';
import { SPRING_BOUNCE, SPRING_SNAPPY } from '../../../ui/motion/presets';
import { RollingNumber } from '../../../ui/motion/RollingNumber';
import { resolvePaletteColor } from '../../../ui/palette';
import { HabitIconGlyph } from './habitIcons';
import { computeCompletionRate, computeHabitStreak } from './habitLogic';

const WEEKDAY_SHORT_KEYS: readonly TranslationKey[] = [
  'habits.weekday.sun',
  'habits.weekday.mon',
  'habits.weekday.tue',
  'habits.weekday.wed',
  'habits.weekday.thu',
  'habits.weekday.fri',
  'habits.weekday.sat',
];

function formatHabitFrequency(
  habit: HabitEntity,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
  locale: ResolvedLocale,
): string {
  if (habit.frequency === 'daily') return t('habits.row.freqDaily');
  if (habit.frequency === 'weekly_count') {
    return t('habits.row.freqWeeklyCount', { count: habit.targetCountPerWeek });
  }
  const labels = habit.targetDays
    .toSorted((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
    .map((d) => {
      const key = WEEKDAY_SHORT_KEYS[d];
      return key ? t(key) : '';
    })
    .filter(Boolean);
  const sep = locale === 'zh-CN' ? '、' : ', ';
  return labels.length > 0
    ? t('habits.row.freqWeeklyDays', { days: labels.join(sep) })
    : t('habits.row.freqWeekly');
}

function formatStreakUnit(
  habit: HabitEntity,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  if (habit.frequency === 'weekly_count') return t('habits.row.unitWeek');
  if (habit.frequency === 'weekly_days') return t('habits.row.unitTimes');
  return t('habits.row.unitDay');
}

async function toggleHabitStatus(
  habitId: string,
  todayIso: string,
  targetStatus: HabitLogEntity['status'],
  todayLog: HabitLogEntity | undefined,
): Promise<void> {
  if (todayLog && todayLog.status === targetStatus) {
    await repos.softDeleteHabitLog(todayLog.id);
  } else {
    await repos.upsertHabitLog({
      habitId,
      date: todayIso,
      status: targetStatus,
      note: todayLog?.note ?? '',
    });
  }
  syncController.notifyLocalChange();
}

async function saveHabitDailyNote(
  habitId: string,
  todayIso: string,
  todayLog: HabitLogEntity | undefined,
  note: string,
): Promise<void> {
  await repos.upsertHabitLog({
    habitId,
    date: todayIso,
    status: todayLog?.status ?? 'done',
    note: note.trim(),
  });
  syncController.notifyLocalChange();
}

function HabitDailyNoteEditor({
  habitId,
  initialNote,
  onSave,
  onCancel,
}: {
  readonly habitId: string;
  readonly initialNote: string;
  readonly onSave: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(initialNote);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft);
      }}
      className="mt-2 flex items-center gap-2 pl-9"
    >
      <Input
        type="text"
        autoFocus
        aria-label={t('habits.note.ariaLabel')}
        enterKeyHint="done"
        data-testid={`habit-note-input-${habitId}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && isImeComposing(e)) e.preventDefault();
        }}
        placeholder={t('habits.note.placeholder')}
        maxLength={140}
        className="h-7 min-w-0 flex-1 rounded-[var(--radius-xs)] px-2.5 text-[12px]"
      />
      <button
        type="submit"
        data-testid={`habit-note-save-${habitId}`}
        className="h-7 rounded-[var(--radius-xs)] bg-[var(--accent-cobalt)] px-2.5 text-[11px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-cobalt-hover)]"
      >
        {t('habits.note.save')}
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="h-7 rounded-[var(--radius-xs)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
      >
        {t('habits.note.cancel')}
      </button>
    </form>
  );
}

function HabitRowStatusSummary({
  habit,
  todayLog,
  accentColor,
  isDone,
  isSkipped,
  onToggleDone,
}: {
  readonly habit: HabitEntity;
  readonly todayLog: HabitLogEntity | undefined;
  readonly accentColor: string;
  readonly isDone: boolean;
  readonly isSkipped: boolean;
  readonly onToggleDone: () => void;
}) {
  const { locale, t } = useI18n();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <m.button
        type="button"
        data-testid={`habit-checkin-${habit.id}`}
        aria-label={
          isDone
            ? t('habits.row.undoCheckin', { name: habit.name })
            : t('habits.row.doCheckin', { name: habit.name })
        }
        aria-pressed={isDone}
        initial={false}
        animate={{ scale: isDone ? [1, 0.8, 1.16, 1] : 1 }}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.88 }}
        transition={SPRING_BOUNCE}
        onClick={onToggleDone}
        style={
          isDone
            ? { backgroundColor: accentColor, borderColor: accentColor }
            : { borderColor: accentColor }
        }
        className={`relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-[var(--dur-fast)] ease-[var(--ease-spring)] ${
          isDone ? 'text-[var(--accent-on-primary)]' : 'bg-transparent text-transparent'
        }`}
      >
        <CompletionBurst active={isDone} color={accentColor} size={38} />
        <svg
          viewBox="0 0 12 12"
          className="relative z-10 h-3.5 w-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <path
            d="M2.5 6.2 5 8.6 9.5 3.6"
            pathLength={16}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              strokeDasharray: 16,
              strokeDashoffset: isDone ? 0 : 16,
              opacity: isDone ? 1 : 0,
              transition:
                'stroke-dashoffset 160ms var(--ease-spring), opacity 100ms var(--ease-standard)',
            }}
          />
        </svg>
      </m.button>

      <span
        aria-hidden="true"
        style={{ color: accentColor }}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-input)] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-105"
      >
        <HabitIconGlyph name={habit.icon} className="h-4 w-4" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={`truncate text-[14px] font-medium ${
              isDone || isSkipped ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {habit.name}
          </span>
          {isSkipped && (
            <span className="rounded-[var(--radius-xs)] bg-[var(--bg-input)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)]">
              {t('habits.row.skipped')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <span>{formatHabitFrequency(habit, t, locale)}</span>
          {todayLog?.note ? (
            <span className="truncate text-[var(--text-secondary)]">· {todayLog.note}</span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function HabitRowActions({
  habit,
  streak,
  rate,
  isSkipped,
  hasNote,
  onToggleSkip,
  onToggleNote,
  onEdit,
}: {
  readonly habit: HabitEntity;
  readonly streak: number;
  readonly rate: number;
  readonly isSkipped: boolean;
  readonly hasNote: boolean;
  readonly onToggleSkip: () => void;
  readonly onToggleNote: () => void;
  readonly onEdit: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 items-center gap-2">
      <div className="flex items-center gap-2 text-right">
        <span
          data-testid={`habit-streak-${habit.id}`}
          className="tabular-readout rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-2 py-0.5 text-[12px] font-semibold text-[var(--accent-cobalt)]"
        >
          <RollingNumber value={streak} suffix={formatStreakUnit(habit, t)} />
        </span>
        <span className="tabular-readout hidden text-[11px] text-[var(--text-secondary)] sm:inline">
          <RollingNumber value={rate} suffix="%" />
        </span>
      </div>

      <button
        type="button"
        data-testid={`habit-skip-${habit.id}`}
        aria-label={isSkipped ? t('habits.row.undoSkip') : t('habits.row.skipToday')}
        title={isSkipped ? t('habits.row.undoSkip') : t('habits.row.skipToday')}
        aria-pressed={isSkipped}
        onClick={onToggleSkip}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] transition-[background-color,color,transform] duration-[var(--dur-instant)] active:scale-90 ${
          isSkipped
            ? 'bg-[var(--bg-selected)] text-[var(--accent-cobalt)]'
            : 'text-[var(--text-muted)] hover:bg-[var(--bg-input)] hover:text-[var(--text-primary)]'
        }`}
      >
        <SkipForward className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        data-testid={`habit-note-btn-${habit.id}`}
        aria-label={t('habits.row.dailyNote')}
        title={t('habits.row.dailyNote')}
        onClick={onToggleNote}
        className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] transition-[background-color,color,transform] duration-[var(--dur-instant)] active:scale-90 ${
          hasNote
            ? 'text-[var(--accent-cobalt)] hover:bg-[var(--bg-input)]'
            : 'text-[var(--text-muted)] hover:bg-[var(--bg-input)] hover:text-[var(--text-primary)]'
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        data-testid={`habit-edit-${habit.id}`}
        aria-label={t('habits.row.editHabitAria', { name: habit.name })}
        title={t('habits.row.editHabit')}
        onClick={onEdit}
        className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-[background-color,color,transform] duration-[var(--dur-instant)] hover:bg-[var(--bg-input)] hover:text-[var(--text-primary)] active:scale-90"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function HabitRow({
  habit,
  logs,
  todayIso,
  todayLog,
  onEdit,
}: {
  readonly habit: HabitEntity;
  readonly logs: readonly HabitLogEntity[];
  readonly todayIso: string;
  readonly todayLog: HabitLogEntity | undefined;
  readonly onEdit: (habit: HabitEntity) => void;
}) {
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const [noteOpen, setNoteOpen] = useState(false);

  const accentColor = resolvePaletteColor(habit.color, resolvedTheme);
  const isDone = todayLog?.status === 'done';
  const isSkipped = todayLog?.status === 'skipped';

  const streak = useMemo(() => computeHabitStreak(habit, logs, todayIso), [habit, logs, todayIso]);
  const rate = useMemo(
    () => computeCompletionRate(habit, logs, todayIso, 30),
    [habit, logs, todayIso],
  );

  return (
    <div
      data-testid={`habit-row-${habit.id}`}
      className="group px-2 py-2.5 transition-colors duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)]"
    >
      <div className="flex items-center justify-between gap-3">
        <HabitRowStatusSummary
          habit={habit}
          todayLog={todayLog}
          accentColor={accentColor}
          isDone={isDone}
          isSkipped={isSkipped}
          onToggleDone={() => void toggleHabitStatus(habit.id, todayIso, 'done', todayLog)}
        />
        <HabitRowActions
          habit={habit}
          streak={streak}
          rate={rate}
          isSkipped={isSkipped}
          hasNote={Boolean(todayLog?.note)}
          onToggleSkip={() => void toggleHabitStatus(habit.id, todayIso, 'skipped', todayLog)}
          onToggleNote={() => setNoteOpen((prev) => !prev)}
          onEdit={() => onEdit(habit)}
        />
      </div>

      <AnimatePresence>
        {noteOpen && (
          <m.div
            key={`habit-note-${habit.id}`}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SPRING_SNAPPY}
          >
            <HabitDailyNoteEditor
              habitId={habit.id}
              initialNote={todayLog?.note ?? ''}
              onCancel={() => setNoteOpen(false)}
              onSave={(note) => {
                void saveHabitDailyNote(habit.id, todayIso, todayLog, note).then(() =>
                  setNoteOpen(false),
                );
              }}
            />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
