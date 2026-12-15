import { Repeat } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { Separator } from '../../components/ui/separator';
import type { RepeatCalendar, RepeatRule } from '../../core/types';
import { useI18n } from '../../i18n';
import { buildLunarDayOptions, LunarSelectColumn } from './LunarDatePicker';
import {
  FREQ_OPTIONS,
  LUNAR_MONTH_OPTIONS,
  WEEKDAY_MINI_KEYS,
  buildPresetRule,
  buildSwitchedCalendarRule,
  computeNextSolarPreview,
  doesSolarMatchLunarRule,
  toggleWeekday,
} from './repeatPickerUtils';
import { formatRepeatSummary } from './taskDateUtils';
import { useTodayIso } from './useTodayIso';

interface RepeatPickerProps {
  value: RepeatRule | null;
  dueDate?: string | null | undefined;
  onChange: (rule: RepeatRule | null) => void;
  onApplyRepeat?:
    | ((patch: { repeatRule: RepeatRule | null; dueDate?: string }) => void)
    | undefined;
}

function RepeatCalendarSwitcher({
  calendar,
  onSelect,
}: {
  calendar: RepeatCalendar;
  onSelect: (next: RepeatCalendar) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('repeat.calendarTypeAria')}
      className="grid grid-cols-2 gap-1 rounded-[var(--radius-sm)] bg-[var(--bg-hover)] p-0.5"
    >
      {(['SOLAR', 'LUNAR'] as const).map((mode) => {
        const active = calendar === mode;
        return (
          <Button
            key={mode}
            variant="ghost"
            size="sm"
            data-testid={mode === 'SOLAR' ? 'repeat-calendar-solar' : 'repeat-calendar-lunar'}
            aria-pressed={active}
            onClick={() => onSelect(mode)}
            className={`h-6 px-2 text-[11px] ${
              active
                ? `bg-[var(--bg-elevated)] font-semibold shadow-xs ${
                    mode === 'LUNAR' ? 'text-[var(--accent-cobalt)]' : 'text-[var(--text-primary)]'
                  }`
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {mode === 'SOLAR' ? t('due.solar') : t('due.lunar')}
          </Button>
        );
      })}
    </div>
  );
}

function RepeatLunarControls({
  value,
  todayIso,
  onUpdateRule,
}: {
  value: RepeatRule;
  todayIso: string;
  onUpdateRule: (next: RepeatRule, syncDueDate: boolean) => void;
}) {
  const { locale, t } = useI18n();
  const isLeap = Boolean(value.lunarIsLeapMonth);
  const nextSolarPreview = computeNextSolarPreview(value, todayIso);
  const lunarDayOptions = buildLunarDayOptions(30, locale);

  return (
    <div className="space-y-2">
      {value.freq === 'YEARLY' && (
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="shrink-0 text-[var(--text-secondary)]">
            {t('repeat.lunarMonthLabel')}
          </span>
          <div className="flex items-center gap-1.5">
            <LunarSelectColumn
              ariaLabel={t('repeat.lunarMonthAria')}
              testId="repeat-lunar-month-select"
              value={String(value.lunarMonth ?? 1)}
              options={LUNAR_MONTH_OPTIONS}
              triggerClassName="h-7 w-[92px] px-2 text-[12px]"
              onValueChange={(raw) => onUpdateRule({ ...value, lunarMonth: Number(raw) }, true)}
            />
            <Button
              variant={isLeap ? 'default' : 'ghost'}
              size="sm"
              data-testid="repeat-lunar-leap-toggle"
              aria-pressed={isLeap}
              onClick={() => onUpdateRule({ ...value, lunarIsLeapMonth: !isLeap }, true)}
              className={`h-7 px-2 text-[11px] ${
                isLeap ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
              }`}
            >
              {t('repeat.leapMonth')}
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="shrink-0 text-[var(--text-secondary)]">{t('repeat.lunarDayLabel')}</span>
        <LunarSelectColumn
          ariaLabel={t('repeat.lunarDayAria')}
          testId="repeat-lunar-day-select"
          value={String(value.lunarDay ?? 1)}
          options={lunarDayOptions}
          triggerClassName="h-7 w-[124px] px-2 text-[12px]"
          onValueChange={(raw) => onUpdateRule({ ...value, lunarDay: Number(raw) }, true)}
        />
      </div>

      <div
        data-testid="repeat-lunar-preview"
        className="tabular-readout rounded-[var(--radius-sm)] bg-[var(--bg-hover)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
      >
        {t('repeat.nextSolarPreview', { date: nextSolarPreview ?? '—' })}
      </div>
    </div>
  );
}

function RepeatMonthlyAndAnchor({
  value,
  onUpdateRule,
}: {
  value: RepeatRule;
  onUpdateRule: (next: RepeatRule, syncDueDate: boolean) => void;
}) {
  const { t } = useI18n();
  const isSolarMonthly = value.freq === 'MONTHLY' && value.calendar !== 'LUNAR';
  return (
    <>
      {isSolarMonthly && (
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--text-secondary)]">{t('repeat.monthDayLabel')}</span>
          <div className="flex items-center gap-1.5">
            <Button
              variant={value.byMonthDay === -1 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => onUpdateRule({ ...value, byMonthDay: -1 }, false)}
              className={`h-7 px-2 text-[11px] ${
                value.byMonthDay === -1 ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
              }`}
            >
              {t('lunar.monthEnd')}
            </Button>
            <Input
              type="number"
              aria-label={t('repeat.monthDayAria')}
              min={1}
              max={31}
              value={value.byMonthDay && value.byMonthDay > 0 ? value.byMonthDay : 1}
              onChange={(e) =>
                onUpdateRule(
                  { ...value, byMonthDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)) },
                  false,
                )
              }
              className="tabular-readout h-7 w-14 px-1.5 text-center text-[12px]"
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="text-[var(--text-secondary)]">{t('repeat.anchorLabel')}</span>
        <Select
          value={value.anchor}
          onValueChange={(nextAnchor) =>
            onUpdateRule({ ...value, anchor: nextAnchor as RepeatRule['anchor'] }, false)
          }
        >
          <SelectTrigger
            aria-label={t('repeat.anchorAria')}
            className="h-7 w-[124px] px-2 text-[12px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="SCHEDULE" className="text-[12px]">
              {t('repeat.anchorSchedule')}
            </SelectItem>
            <SelectItem value="COMPLETION" className="text-[12px]">
              {t('repeat.anchorCompletion')}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
    </>
  );
}

function RepeatRuleDetails({
  value,
  dueDate,
  todayIso,
  onUpdateRule,
}: {
  value: RepeatRule;
  dueDate?: string | null | undefined;
  todayIso: string;
  onUpdateRule: (next: RepeatRule, syncDueDate: boolean) => void;
}) {
  const { t } = useI18n();
  const supportsLunar = value.freq === 'YEARLY' || value.freq === 'MONTHLY';
  const activeCalendar: RepeatCalendar =
    supportsLunar && value.calendar === 'LUNAR' ? 'LUNAR' : 'SOLAR';

  return (
    <div className="mt-3 space-y-2.5">
      <Separator />
      {supportsLunar && (
        <RepeatCalendarSwitcher
          calendar={activeCalendar}
          onSelect={(nextCal) => {
            const nextRule = buildSwitchedCalendarRule(value, nextCal, dueDate, todayIso);
            onUpdateRule(
              nextRule,
              nextCal === 'LUNAR' && !doesSolarMatchLunarRule(dueDate, todayIso, nextRule),
            );
          }}
        />
      )}
      {activeCalendar === 'LUNAR' && (
        <RepeatLunarControls value={value} todayIso={todayIso} onUpdateRule={onUpdateRule} />
      )}
      <div className="flex items-center justify-between text-[12px]">
        <span className="text-[var(--text-secondary)]">{t('repeat.intervalLabel')}</span>
        <Input
          type="number"
          aria-label={t('repeat.intervalAria')}
          min={1}
          max={99}
          value={value.interval}
          onChange={(e) =>
            onUpdateRule(
              { ...value, interval: Math.max(1, Number.parseInt(e.target.value, 10) || 1) },
              false,
            )
          }
          className="tabular-readout h-7 w-16 px-2 text-center text-[12px]"
        />
      </div>
      {value.freq === 'WEEKLY' && (
        <div className="flex items-center justify-between gap-1">
          {WEEKDAY_MINI_KEYS.map((labelKey, day) => {
            const active = value.byWeekday?.includes(day) ?? false;
            return (
              <Button
                key={day}
                variant={active ? 'default' : 'ghost'}
                size="sm"
                onClick={() =>
                  onUpdateRule({ ...value, byWeekday: toggleWeekday(value.byWeekday, day) }, false)
                }
                className={`h-6 w-7 px-0 text-[11px] ${
                  active ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {t(labelKey)}
              </Button>
            );
          })}
        </div>
      )}
      <RepeatMonthlyAndAnchor value={value} onUpdateRule={onUpdateRule} />
    </div>
  );
}

export function RepeatPicker({ value, dueDate, onChange, onApplyRepeat }: RepeatPickerProps) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const todayIso = useTodayIso();

  const applyRule = (rule: RepeatRule | null, syncDueDate: boolean) => {
    if (rule && syncDueDate && rule.calendar === 'LUNAR') {
      const nextSolar = computeNextSolarPreview(rule, todayIso);
      if (nextSolar && onApplyRepeat) {
        onApplyRepeat({ repeatRule: rule, dueDate: nextSolar });
        return;
      }
    }
    if (onApplyRepeat) {
      onApplyRepeat({ repeatRule: rule });
      return;
    }
    onChange(rule);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid="repeat-picker-trigger"
          className={`h-7 gap-1.5 px-2 text-[12px] ${
            value
              ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]'
              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
          }`}
        >
          <Repeat className="h-3.5 w-3.5" />
          <span className="truncate">{formatRepeatSummary(value, locale)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-68">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-medium text-[var(--text-primary)]">
            {t('repeat.title')}
          </span>
          {value && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                applyRule(null, false);
                setOpen(false);
              }}
              className="h-6 px-1.5 text-[11px] text-[var(--status-danger)] hover:text-[var(--status-danger)]"
            >
              {t('due.clear')}
            </Button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {FREQ_OPTIONS.map((opt) => {
            const active = value?.freq === opt.value;
            return (
              <Button
                key={opt.value}
                variant={active ? 'default' : 'ghost'}
                size="sm"
                onClick={() => {
                  const nextRule = buildPresetRule(opt.value, value, dueDate, todayIso);
                  applyRule(
                    nextRule,
                    nextRule.calendar === 'LUNAR' &&
                      !doesSolarMatchLunarRule(dueDate, todayIso, nextRule),
                  );
                }}
                className={`h-7 px-1 text-[11px] ${
                  active ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {t(opt.labelKey)}
              </Button>
            );
          })}
        </div>
        {value && (
          <RepeatRuleDetails
            value={value}
            dueDate={dueDate}
            todayIso={todayIso}
            onUpdateRule={applyRule}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
