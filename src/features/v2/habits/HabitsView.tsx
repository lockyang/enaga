import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ChevronRight, PanelLeft, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HabitEntity, HabitLogEntity } from '../../../core/types';
import { repos } from '../../../db/singleton';
import { useI18n } from '../../../i18n';
import { RollingNumber } from '../../../ui/motion/RollingNumber';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { ContextualTipBar } from '../../onboarding/ContextualTipBar';
import { useTodayIso } from '../../tasks/useTodayIso';
import { HabitDialog } from './HabitDialog';
import { HabitHeatmap } from './HabitHeatmap';
import { HabitRow } from './HabitRow';

export interface HabitsViewProps {
  readonly showSidebarToggle?: boolean | undefined;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly isMobile?: boolean | undefined;
}

function HabitsHeader({
  doneTodayCount,
  activeCount,
  showSidebarToggle,
  onToggleSidebar,
  isMobile,
  onCreateHabit,
}: {
  readonly doneTodayCount: number;
  readonly activeCount: number;
  readonly showSidebarToggle: boolean;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly isMobile: boolean;
  readonly onCreateHabit: () => void;
}) {
  const { t } = useI18n();
  const actions = (
    <div className="flex shrink-0 items-center gap-2">
      <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-1">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ice)]" />
        <span className="tabular-readout text-[12px] font-medium text-[var(--text-primary)]">
          <RollingNumber value={doneTodayCount} />/{activeCount}
        </span>
      </div>

      <button
        type="button"
        data-testid="create-habit-btn"
        onClick={onCreateHabit}
        className="group inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-cobalt)] px-3 text-[12px] font-medium text-[var(--accent-on-primary)] transition-[background-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:bg-[var(--accent-cobalt-hover)] active:scale-95"
      >
        <Plus className="h-3.5 w-3.5 transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-hover:rotate-90" />
        <span>{t('habits.create')}</span>
      </button>
    </div>
  );

  if (isMobile) {
    return (
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-2">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">
          {t('habits.todayCompleted')}
        </span>
        {actions}
      </div>
    );
  }

  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {showSidebarToggle && onToggleSidebar && (
          <button
            type="button"
            data-testid="sidebar-toggle"
            onClick={onToggleSidebar}
            aria-label={t('habits.toggleSidebar')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}
        <h1 className="truncate text-[18px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-[20px] md:leading-7">
          {t('habits.title')}
        </h1>
      </div>

      {actions}
    </header>
  );
}

function ArchivedHabitsSection({
  archivedHabits,
  onEdit,
}: {
  readonly archivedHabits: readonly HabitEntity[];
  readonly onEdit: (habit: HabitEntity) => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  if (archivedHabits.length === 0) return null;

  return (
    <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
      >
        <ChevronRight
          style={{
            transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
            transition: 'transform 160ms var(--ease-standard)',
          }}
          className="h-3.5 w-3.5"
        />
        <Archive className="h-3.5 w-3.5" />
        <span>{t('habits.archived')}</span>
        <span className="tabular-readout">({archivedHabits.length})</span>
      </button>

      <div
        style={{
          display: 'grid',
          gridTemplateRows: expanded ? '1fr' : '0fr',
          transition: 'grid-template-rows 200ms var(--ease-standard)',
        }}
      >
        <div className="overflow-hidden">
          <div className="mt-2 divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
            {archivedHabits.map((habit) => (
              <div key={habit.id} className="flex items-center justify-between px-3 py-2">
                <span className="text-[13px] text-[var(--text-secondary)]">{habit.name}</span>
                <button
                  type="button"
                  onClick={() => onEdit(habit)}
                  className="rounded-[var(--radius-xs)] px-2 py-1 text-[11px] font-medium text-[var(--accent-cobalt)] transition-transform active:scale-95 hover:bg-[var(--accent-subtle)]"
                >
                  {t('habits.manage')}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function HabitsListBody({
  activeHabits,
  logs,
  todayIso,
  todayLogByHabitId,
  onEdit,
}: {
  readonly activeHabits: readonly HabitEntity[];
  readonly logs: readonly HabitLogEntity[];
  readonly todayIso: string;
  readonly todayLogByHabitId: ReadonlyMap<string, HabitLogEntity>;
  readonly onEdit: (habit: HabitEntity) => void;
}) {
  const { t } = useI18n();
  if (activeHabits.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-4 py-10 text-center">
        <p className="text-[14px] font-medium text-[var(--text-primary)]">
          {t('habits.emptyTitle')}
        </p>
        <p className="text-[12px] text-[var(--text-muted)]">{t('habits.emptyHint')}</p>
      </div>
    );
  }
  return (
    <div className="divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
      {activeHabits.map((habit) => (
        <HabitRow
          key={habit.id}
          habit={habit}
          logs={logs}
          todayIso={todayIso}
          todayLog={todayLogByHabitId.get(habit.id)}
          onEdit={onEdit}
        />
      ))}
    </div>
  );
}

export function HabitsView({
  showSidebarToggle = false,
  onToggleSidebar,
  isMobile = false,
}: HabitsViewProps) {
  const { t } = useI18n();
  const allHabits = useLiveQuery(() => repos.listHabits(true), [], []);
  const logs = useLiveQuery(() => repos.listHabitLogs(), [], []);
  const todayIso = useTodayIso();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitEntity | null>(null);
  const [heatmapHabitId, setHeatmapHabitId] = useState<string | null>(null);

  const activeHabits = useMemo(() => allHabits.filter((h) => !h.archived), [allHabits]);
  const archivedHabits = useMemo(() => allHabits.filter((h) => h.archived), [allHabits]);

  const todayLogByHabitId = useMemo(() => {
    const map = new Map<string, HabitLogEntity>();
    for (const log of logs) {
      if (log.deletedAt === null && log.date === todayIso) {
        map.set(log.habitId, log);
      }
    }
    return map;
  }, [logs, todayIso]);

  const doneTodayCount = useMemo(
    () => activeHabits.filter((h) => todayLogByHabitId.get(h.id)?.status === 'done').length,
    [activeHabits, todayLogByHabitId],
  );

  const openEditDialog = (habit: HabitEntity) => {
    setEditingHabit(habit);
    setDialogOpen(true);
  };

  return (
    <section
      data-testid="v2-habits-view"
      aria-label={t('habits.viewAria')}
      className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      <HabitsHeader
        doneTodayCount={doneTodayCount}
        activeCount={activeHabits.length}
        showSidebarToggle={showSidebarToggle}
        onToggleSidebar={onToggleSidebar}
        isMobile={isMobile}
        onCreateHabit={() => {
          setEditingHabit(null);
          setDialogOpen(true);
        }}
      />

      <ContextualTipBar tipId="habits" />

      <ScrollShadowContainer shadowSize="md" scrollClassName="px-4 py-4 md:px-6">
        <div className="mx-auto flex max-w-4xl flex-col gap-5">
          <HabitsListBody
            activeHabits={activeHabits}
            logs={logs}
            todayIso={todayIso}
            todayLogByHabitId={todayLogByHabitId}
            onEdit={openEditDialog}
          />

          <HabitHeatmap
            logs={logs}
            habits={activeHabits}
            anchorIso={todayIso}
            selectedHabitId={heatmapHabitId}
            onSelectHabitId={setHeatmapHabitId}
          />

          <ArchivedHabitsSection archivedHabits={archivedHabits} onEdit={openEditDialog} />
        </div>
      </ScrollShadowContainer>

      <HabitDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        habit={editingHabit}
        existingHabits={allHabits}
      />
    </section>
  );
}
