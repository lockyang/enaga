import { ChevronLeft, ChevronRight, PanelLeft, PanelRight } from 'lucide-react';
import { m } from 'motion/react';
import { SPRING_TACTILE } from '../../../ui/motion/presets';
import type { CalendarViewMode } from './calendarLogic';

const MODE_OPTIONS: ReadonlyArray<{ id: CalendarViewMode; label: string }> = [
  { id: 'month', label: '月' },
  { id: 'week', label: '周' },
  { id: 'day', label: '日' },
];

function CalendarNavControls({
  onPrev,
  onToday,
  onNext,
}: {
  onPrev: () => void;
  onToday: () => void;
  onNext: () => void;
}) {
  return (
    <div className="ml-1 flex items-center gap-1">
      <button
        type="button"
        data-testid="calendar-prev-btn"
        onClick={onPrev}
        aria-label="上一周期"
        className="group inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
      >
        <ChevronLeft className="h-3.5 w-3.5 transition-transform duration-[var(--dur-instant)] group-hover:-translate-x-0.5" />
      </button>
      <button
        type="button"
        data-testid="calendar-today-btn"
        onClick={onToday}
        className="h-7 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] active:scale-95"
      >
        今天
      </button>
      <button
        type="button"
        data-testid="calendar-next-btn"
        onClick={onNext}
        aria-label="下一周期"
        className="group inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
      >
        <ChevronRight className="h-3.5 w-3.5 transition-transform duration-[var(--dur-instant)] group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}

function CalendarModeControls({
  mode,
  drawerOpen,
  onChangeMode,
  onToggleDrawer,
}: {
  mode: CalendarViewMode;
  drawerOpen: boolean;
  onChangeMode: (mode: CalendarViewMode) => void;
  onToggleDrawer: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <div
        role="group"
        aria-label="日历视图切换"
        className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-0.5"
      >
        {MODE_OPTIONS.map((option) => {
          const active = mode === option.id;
          return (
            <button
              key={option.id}
              type="button"
              data-testid={`calendar-mode-${option.id}`}
              aria-pressed={active}
              onClick={() => onChangeMode(option.id)}
              className={`relative h-7 rounded-[var(--radius-xs)] px-2.5 text-[12px] font-medium transition-colors duration-[var(--dur-fast)] ${
                active
                  ? 'text-[var(--accent-on-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active ? (
                <m.span
                  layoutId="calendar-mode-pill"
                  transition={SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[var(--radius-xs)] bg-[var(--accent-cobalt)]"
                />
              ) : null}
              <span className="relative z-10">{option.label}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        data-testid="calendar-drawer-toggle"
        aria-pressed={drawerOpen}
        aria-label={drawerOpen ? '收起未排期栏' : '展开未排期栏'}
        onClick={onToggleDrawer}
        className={`inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 text-[12px] font-medium transition-[background-color,border-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] active:scale-95 ${
          drawerOpen
            ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]'
            : 'border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <PanelRight className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">未排期</span>
      </button>
    </div>
  );
}

export function CalendarHeader({
  title,
  mode,
  drawerOpen,
  isMobile,
  showSidebarToggle,
  onToggleSidebar,
  onChangeMode,
  onPrev,
  onToday,
  onNext,
  onToggleDrawer,
}: {
  title: string;
  mode: CalendarViewMode;
  drawerOpen: boolean;
  isMobile: boolean;
  showSidebarToggle: boolean;
  onToggleSidebar?: (() => void) | undefined;
  onChangeMode: (mode: CalendarViewMode) => void;
  onPrev: () => void;
  onToday: () => void;
  onNext: () => void;
  onToggleDrawer: () => void;
}) {
  if (isMobile) {
    return (
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="tabular-readout truncate text-[13px] font-semibold text-[var(--text-primary)]">
            {title}
          </span>
          <CalendarNavControls onPrev={onPrev} onToday={onToday} onNext={onNext} />
        </div>

        <CalendarModeControls
          mode={mode}
          drawerOpen={drawerOpen}
          onChangeMode={onChangeMode}
          onToggleDrawer={onToggleDrawer}
        />
      </div>
    );
  }

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {showSidebarToggle && onToggleSidebar && (
          <button
            type="button"
            data-testid="sidebar-toggle"
            onClick={onToggleSidebar}
            aria-label="切换导航栏"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <h1 className="tabular-readout truncate text-[17px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-[19px]">
          {title}
        </h1>

        <CalendarNavControls onPrev={onPrev} onToday={onToday} onNext={onNext} />
      </div>

      <CalendarModeControls
        mode={mode}
        drawerOpen={drawerOpen}
        onChangeMode={onChangeMode}
        onToggleDrawer={onToggleDrawer}
      />
    </header>
  );
}
