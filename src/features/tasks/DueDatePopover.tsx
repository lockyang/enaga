import { useLiveQuery } from 'dexie-react-hooks';
import { Calendar, Clock } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { CalendarMini } from '../../components/ui/calendar-mini';
import { Input } from '../../components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { Separator } from '../../components/ui/separator';
import { formatLunarShort, solarToLunar } from '../../core/lunar';
import { DEFAULT_SETTINGS_ID } from '../../core/types';
import { db } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { VernierScrubber } from '../../ui/primitives/VernierScrubber';
import { LunarDatePicker } from './LunarDatePicker';
import { addDaysIso, applyVernierOffset, formatRelativeDue } from './taskDateUtils';
import { useTodayIso } from './useTodayIso';

export interface DueDateValue {
  dueDate: string | null;
  dueTime: string | null;
  isAllDay: boolean;
}

interface DueDatePopoverProps {
  value: DueDateValue;
  onChange: (next: DueDateValue) => void;
}

function getNextMondayIso(todayIso: string): string {
  const [y = 1970, m = 1, d = 1] = todayIso.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const delta = (8 - weekday) % 7 || 7;
  return addDaysIso(todayIso, delta);
}

function DueDatePresets({
  selectedDate,
  todayIso,
  onSelectDate,
  onClear,
}: {
  selectedDate: string | null;
  todayIso: string;
  onSelectDate: (date: string) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  const tomorrowIso = addDaysIso(todayIso, 1);
  const nextMondayIso = getNextMondayIso(todayIso);
  const presets = [
    { label: t('due.today'), iso: todayIso },
    { label: t('due.tomorrow'), iso: tomorrowIso },
    { label: t('due.nextMonday'), iso: nextMondayIso },
  ] as const;

  return (
    <div className="grid grid-cols-4 gap-1">
      {presets.map((preset) => {
        const active = selectedDate === preset.iso;
        return (
          <Button
            key={preset.label}
            variant="ghost"
            size="sm"
            onClick={() => onSelectDate(preset.iso)}
            className={`h-7 px-1.5 text-[11px] ${
              active
                ? 'bg-[var(--accent-subtle)] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]'
                : 'bg-[var(--bg-hover)] text-[var(--text-primary)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]'
            }`}
          >
            {preset.label}
          </Button>
        );
      })}
      <Button
        variant="ghost"
        size="sm"
        onClick={onClear}
        className="h-7 bg-[var(--bg-hover)] px-1.5 text-[11px] text-[var(--status-danger)] hover:text-[var(--status-danger)]"
      >
        {t('due.clear')}
      </Button>
    </div>
  );
}

function DueCalendarSwitcher({
  mode,
  onChange,
}: {
  mode: 'SOLAR' | 'LUNAR';
  onChange: (mode: 'SOLAR' | 'LUNAR') => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('due.calendarTypeAria')}
      className="grid grid-cols-2 gap-1 rounded-[var(--radius-sm)] bg-[var(--bg-hover)] p-0.5"
    >
      <Button
        variant="ghost"
        size="sm"
        data-testid="due-calendar-solar"
        aria-pressed={mode === 'SOLAR'}
        onClick={() => onChange('SOLAR')}
        className={`h-6 px-2 text-[11px] ${
          mode === 'SOLAR'
            ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)] shadow-xs'
            : 'text-[var(--text-secondary)]'
        }`}
      >
        {t('due.solar')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        data-testid="due-calendar-lunar"
        aria-pressed={mode === 'LUNAR'}
        onClick={() => onChange('LUNAR')}
        className={`h-6 px-2 text-[11px] ${
          mode === 'LUNAR'
            ? 'bg-[var(--bg-elevated)] font-semibold text-[var(--accent-cobalt)] shadow-xs'
            : 'text-[var(--text-secondary)]'
        }`}
      >
        {t('due.lunar')}
      </Button>
    </div>
  );
}

function DueTimeRow({
  dueTime,
  onChangeTime,
}: {
  dueTime: string | null;
  onChangeTime: (nextTime: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
        {t('due.timeLabel')}
      </span>
      <Input
        type="time"
        aria-label={t('due.timeAria')}
        data-testid="due-time-input"
        value={dueTime ?? ''}
        onChange={(e) => onChangeTime(e.target.value || null)}
        className="tabular-readout h-7 w-32 px-2 text-[12px]"
      />
    </label>
  );
}

function DueDatePopoverBody({
  value,
  onChange,
  onClose,
}: {
  value: DueDateValue;
  onChange: (next: DueDateValue) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const todayIso = useTodayIso();
  const [offsetMin, setOffsetMin] = useState(0);
  const [baseSnapshot, setBaseSnapshot] = useState<DueDateValue>(value);
  const [calendarMode, setCalendarMode] = useState<'SOLAR' | 'LUNAR'>('SOLAR');
  const settings = useLiveQuery(() => db.settings.get(DEFAULT_SETTINGS_ID), [], undefined);
  const weekStart: 0 | 1 = settings?.weekStart ?? 1;
  const showLunarCalendar = settings?.showLunarCalendar ?? true;
  const lunarEquivalent = showLunarCalendar && value.dueDate ? solarToLunar(value.dueDate) : null;

  const commitSnapshot = (next: DueDateValue) => {
    setBaseSnapshot(next);
    setOffsetMin(0);
    onChange(next);
  };

  const handleSelectDate = (dueDate: string) =>
    commitSnapshot({ dueDate, dueTime: value.dueTime, isAllDay: value.dueTime === null });

  return (
    <div className="space-y-3">
      <DueDatePresets
        selectedDate={value.dueDate}
        todayIso={todayIso}
        onSelectDate={handleSelectDate}
        onClear={() => {
          onChange({ dueDate: null, dueTime: null, isAllDay: true });
          onClose();
        }}
      />

      <DueCalendarSwitcher mode={calendarMode} onChange={setCalendarMode} />

      {calendarMode === 'SOLAR' ? (
        <CalendarMini
          value={value.dueDate}
          weekStart={weekStart}
          todayIso={todayIso}
          showLunar={showLunarCalendar}
          onSelect={handleSelectDate}
          className="mx-auto"
        />
      ) : (
        <LunarDatePicker value={value.dueDate} todayIso={todayIso} onSelect={handleSelectDate} />
      )}

      {lunarEquivalent && (
        <p
          data-testid="due-lunar-equivalent"
          className="text-center text-[11px] text-[var(--text-muted)]"
        >
          {t('due.lunarEquivalent', { date: formatLunarShort(lunarEquivalent) })}
        </p>
      )}

      <DueTimeRow
        dueTime={value.dueTime}
        onChangeTime={(nextTime) =>
          commitSnapshot({
            dueDate: value.dueDate ?? todayIso,
            dueTime: nextTime,
            isAllDay: nextTime === null,
          })
        }
      />

      <Separator />

      <VernierScrubber
        label={t('due.vernierLabel')}
        value={offsetMin}
        min={-60}
        max={240}
        step={5}
        majorInterval={5}
        unit="m"
        variant="compact"
        formatValue={(v) => (v > 0 ? `+${v}m` : `${v}m`)}
        onChange={(minutes) => {
          setOffsetMin(minutes);
          onChange(
            applyVernierOffset(baseSnapshot.dueDate, baseSnapshot.dueTime, minutes, todayIso),
          );
        }}
        testId="due-vernier-scrubber"
      />
    </div>
  );
}

export function DueDatePopover({ value, onChange }: DueDatePopoverProps) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const todayIso = useTodayIso();
  const display = formatRelativeDue(value.dueDate, value.dueTime, todayIso, locale);

  const toneClass =
    display.tone === 'overdue'
      ? 'border-[var(--date-overdue)] text-[var(--date-overdue)] hover:text-[var(--date-overdue)]'
      : display.tone === 'today'
        ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--date-today)] hover:bg-[var(--accent-subtle)] hover:text-[var(--date-today)]'
        : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid="due-date-trigger"
          className={`tabular-readout h-7 gap-1.5 px-2 text-[12px] ${toneClass}`}
        >
          {value.dueTime ? <Clock className="h-3.5 w-3.5" /> : <Calendar className="h-3.5 w-3.5" />}
          <span>{display.text || t('due.setDate')}</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[276px]">
        {open && (
          <DueDatePopoverBody value={value} onChange={onChange} onClose={() => setOpen(false)} />
        )}
      </PopoverContent>
    </Popover>
  );
}
