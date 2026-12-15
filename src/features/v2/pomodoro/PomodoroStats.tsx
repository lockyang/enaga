import type { PomodoroSessionEntity } from '../../../core/types';
import { useI18n, type TranslationKey } from '../../../i18n';
import { formatTimestampCompact } from '../../tasks/taskDateUtils';
import { computeFocusStats } from './pomodoroLogic';

export interface PomodoroStatsProps {
  sessions: readonly PomodoroSessionEntity[];
  taskTitleMap: ReadonlyMap<string, string>;
  todayIso: string;
  weekStart: 0 | 1;
}

function formatSessionDuration(
  durationSec: number,
  t: (key: TranslationKey, params?: Record<string, string | number>) => string,
): string {
  const safe = Math.max(0, Math.round(durationSec));
  if (safe < 60) return t('pomodoro.stats.durationSec', { sec: safe });
  const mins = Math.floor(safe / 60);
  const remSec = safe % 60;
  return remSec > 0
    ? t('pomodoro.stats.durationMinSec', { mins, sec: remSec })
    : t('pomodoro.stats.durationMin', { mins });
}

function StatMetricCell({
  label,
  minutes,
  sessions,
  testIdPrefix,
}: {
  label: string;
  minutes: number;
  sessions: number;
  testIdPrefix: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1 py-3">
      <span className="text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>
      <div className="flex items-baseline gap-3">
        <span
          data-testid={`${testIdPrefix}-minutes`}
          className="tabular-readout text-[22px] leading-7 font-semibold text-[var(--text-primary)]"
        >
          {minutes}
          <span className="ml-1 text-[12px] font-normal text-[var(--text-muted)]">
            {t('pomodoro.stats.minutesUnit')}
          </span>
        </span>
        <span
          data-testid={`${testIdPrefix}-sessions`}
          className="tabular-readout text-[12px] text-[var(--text-secondary)]"
        >
          {sessions === 1
            ? t('pomodoro.stats.sessionsSingular')
            : t('pomodoro.stats.sessionsPlural', { count: sessions })}
        </span>
      </div>
    </div>
  );
}

export function PomodoroStats({ sessions, taskTitleMap, todayIso, weekStart }: PomodoroStatsProps) {
  const { t } = useI18n();
  const stats = computeFocusStats(sessions, todayIso, weekStart);
  const recentSessions = sessions.filter((s) => s.deletedAt === null).slice(0, 12);

  return (
    <section
      aria-label={t('pomodoro.stats.ariaLabel')}
      className="border-t border-[var(--border-subtle)] pt-4"
    >
      <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)]">
        <div className="pr-4">
          <StatMetricCell
            label={t('pomodoro.stats.todayFocus')}
            minutes={stats.todayMinutes}
            sessions={stats.todaySessions}
            testIdPrefix="pomodoro-today"
          />
        </div>
        <div className="pl-4">
          <StatMetricCell
            label={t('pomodoro.stats.weekFocus')}
            minutes={stats.weekMinutes}
            sessions={stats.weekSessions}
            testIdPrefix="pomodoro-week"
          />
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[12px] font-medium text-[var(--text-secondary)]">
            {t('pomodoro.stats.recentTitle')}
          </h2>
          <span className="tabular-readout text-[11px] text-[var(--text-muted)]">
            {recentSessions.length === 1
              ? t('pomodoro.stats.recentCountSingular')
              : t('pomodoro.stats.recentCountPlural', { count: recentSessions.length })}
          </span>
        </div>

        {recentSessions.length === 0 ? (
          <p className="border-t border-[var(--border-subtle)] py-6 text-center text-[12px] text-[var(--text-muted)]">
            {t('pomodoro.stats.empty')}
          </p>
        ) : (
          <ul className="m-0 list-none divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] p-0">
            {recentSessions.map((session) => {
              const boundTitle = session.taskId ? taskTitleMap.get(session.taskId) : undefined;
              return (
                <li
                  key={session.id}
                  data-testid="pomodoro-session-row"
                  className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cobalt)]" />
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {boundTitle ?? t('pomodoro.stats.freeFocus')}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                        {session.mode === 'countdown'
                          ? t('pomodoro.mode.countdown')
                          : t('pomodoro.mode.stopwatch')}
                      </span>
                    </div>
                    {session.note && (
                      <p className="mt-0.5 truncate pl-3.5 text-[12px] text-[var(--text-secondary)]">
                        {session.note}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 text-right">
                    <div className="tabular-readout text-[12px] font-medium text-[var(--text-primary)]">
                      {formatSessionDuration(session.durationSec, t)}
                    </div>
                    <div className="tabular-readout text-[11px] text-[var(--text-muted)]">
                      {formatTimestampCompact(session.startedAt)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
