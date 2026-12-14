import type { PomodoroSessionEntity } from '../../../core/types';
import { formatTimestampCompact } from '../../tasks/taskDateUtils';
import { computeFocusStats } from './pomodoroLogic';

export interface PomodoroStatsProps {
  sessions: readonly PomodoroSessionEntity[];
  taskTitleMap: ReadonlyMap<string, string>;
  todayIso: string;
  weekStart: 0 | 1;
}

function formatSessionDuration(durationSec: number): string {
  const safe = Math.max(0, Math.round(durationSec));
  if (safe < 60) return `${safe} 秒`;
  const mins = Math.floor(safe / 60);
  const remSec = safe % 60;
  return remSec > 0 ? `${mins} 分 ${remSec} 秒` : `${mins} 分钟`;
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
  return (
    <div className="flex flex-col gap-1 py-3">
      <span className="text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>
      <div className="flex items-baseline gap-3">
        <span
          data-testid={`${testIdPrefix}-minutes`}
          className="tabular-readout text-[22px] leading-7 font-semibold text-[var(--text-primary)]"
        >
          {minutes}
          <span className="ml-1 text-[12px] font-normal text-[var(--text-muted)]">分钟</span>
        </span>
        <span
          data-testid={`${testIdPrefix}-sessions`}
          className="tabular-readout text-[12px] text-[var(--text-secondary)]"
        >
          {sessions} 次
        </span>
      </div>
    </div>
  );
}

export function PomodoroStats({ sessions, taskTitleMap, todayIso, weekStart }: PomodoroStatsProps) {
  const stats = computeFocusStats(sessions, todayIso, weekStart);
  const recentSessions = sessions.filter((s) => s.deletedAt === null).slice(0, 12);

  return (
    <section aria-label="专注统计与记录" className="border-t border-[var(--border-subtle)] pt-4">
      <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)]">
        <div className="pr-4">
          <StatMetricCell
            label="今日专注"
            minutes={stats.todayMinutes}
            sessions={stats.todaySessions}
            testIdPrefix="pomodoro-today"
          />
        </div>
        <div className="pl-4">
          <StatMetricCell
            label="本周专注"
            minutes={stats.weekMinutes}
            sessions={stats.weekSessions}
            testIdPrefix="pomodoro-week"
          />
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[12px] font-medium text-[var(--text-secondary)]">最近专注记录</h2>
          <span className="tabular-readout text-[11px] text-[var(--text-muted)]">
            {recentSessions.length} 条
          </span>
        </div>

        {recentSessions.length === 0 ? (
          <p className="border-t border-[var(--border-subtle)] py-6 text-center text-[12px] text-[var(--text-muted)]">
            暂无专注记录，开始一次番茄钟以累积专注数据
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
                        {boundTitle ?? '自由专注'}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                        {session.mode === 'countdown' ? '倒计时' : '正计时'}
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
                      {formatSessionDuration(session.durationSec)}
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
