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
import {
  findNextSolarForLunar,
  formatLunarMonth,
  getLunarLeapMonth,
  getLunarMonthDays,
  solarToLunar,
} from '../../core/lunar';
import type { RepeatCalendar, RepeatRule } from '../../core/types';
import { buildLunarDayOptions, LunarSelectColumn } from './LunarDatePicker';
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

const FREQ_OPTIONS: ReadonlyArray<{ value: RepeatRule['freq']; label: string }> = [
  { value: 'DAILY', label: '每天' },
  { value: 'WEEKLY', label: '每周' },
  { value: 'MONTHLY', label: '每月' },
  { value: 'YEARLY', label: '每年' },
];

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const;
const LUNAR_MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: formatLunarMonth(i + 1, false),
}));
const LUNAR_DAY_OPTIONS = buildLunarDayOptions(30);

function toggleWeekday(current: number[] | undefined, day: number): number[] {
  const set = new Set(current ?? []);
  if (set.has(day)) set.delete(day);
  else set.add(day);
  return [...set].sort((a, b) => a - b);
}

function computeNextSolarPreview(rule: RepeatRule, todayIso: string): string | null {
  if (rule.calendar !== 'LUNAR') return null;
  if (rule.freq === 'YEARLY') {
    return findNextSolarForLunar({
      fromSolarIso: todayIso,
      lunarMonth: rule.lunarMonth ?? 1,
      lunarDay: rule.lunarDay ?? 1,
      isLeapMonth: Boolean(rule.lunarIsLeapMonth),
      inclusive: true,
    });
  }
  if (rule.freq === 'MONTHLY') {
    return findNextSolarForLunar({
      fromSolarIso: todayIso,
      lunarDay: rule.lunarDay ?? 1,
      inclusive: true,
    });
  }
  return null;
}

function doesSolarMatchLunarRule(
  solarIso: string | null | undefined,
  todayIso: string,
  rule: RepeatRule,
): boolean {
  if (!solarIso || solarIso < todayIso || rule.calendar !== 'LUNAR') return false;
  const lunar = solarToLunar(solarIso);
  if (!lunar) return false;
  const targetDay = rule.lunarDay ?? 1;
  const monthDays = getLunarMonthDays(lunar.year, lunar.month, lunar.isLeapMonth);
  const expectedDay = targetDay === -1 ? monthDays : Math.min(targetDay, monthDays);
  if (lunar.day !== expectedDay) return false;
  if (rule.freq === 'YEARLY') {
    const targetMonth = rule.lunarMonth ?? 1;
    const expectLeap =
      Boolean(rule.lunarIsLeapMonth) && getLunarLeapMonth(lunar.year) === targetMonth;
    return lunar.month === targetMonth && lunar.isLeapMonth === expectLeap;
  }
  return true;
}

function buildSwitchedCalendarRule(
  value: RepeatRule,
  nextCalendar: RepeatCalendar,
  dueDate: string | null | undefined,
  todayIso: string,
): RepeatRule {
  if (nextCalendar === 'SOLAR') {
    const fallbackDay = Number(todayIso.slice(8, 10)) || 1;
    return {
      ...value,
      calendar: 'SOLAR',
      lunarMonth: undefined,
      lunarDay: undefined,
      lunarIsLeapMonth: undefined,
      byMonthDay: value.freq === 'MONTHLY' ? (value.byMonthDay ?? fallbackDay) : undefined,
    };
  }
  const baseLunar = solarToLunar(dueDate ?? todayIso) ?? {
    year: 2025,
    month: 1,
    day: 1,
    isLeapMonth: false,
  };
  return {
    ...value,
    calendar: 'LUNAR',
    byMonthDay: undefined,
    lunarDay: value.lunarDay ?? baseLunar.day,
    lunarMonth: value.freq === 'YEARLY' ? (value.lunarMonth ?? baseLunar.month) : undefined,
    lunarIsLeapMonth:
      value.freq === 'YEARLY' ? (value.lunarIsLeapMonth ?? baseLunar.isLeapMonth) : undefined,
  };
}

function buildPresetRule(
  freq: RepeatRule['freq'],
  current: RepeatRule | null,
  dueDate: string | null | undefined,
  todayIso: string,
): RepeatRule {
  if ((freq === 'MONTHLY' || freq === 'YEARLY') && current?.calendar === 'LUNAR') {
    const baseLunar = solarToLunar(dueDate ?? todayIso);
    return {
      freq,
      interval: current.interval,
      anchor: current.anchor,
      calendar: 'LUNAR',
      lunarDay: current.lunarDay ?? baseLunar?.day ?? 1,
      lunarMonth: freq === 'YEARLY' ? (current.lunarMonth ?? baseLunar?.month ?? 1) : undefined,
      lunarIsLeapMonth:
        freq === 'YEARLY'
          ? (current.lunarIsLeapMonth ?? baseLunar?.isLeapMonth ?? false)
          : undefined,
    };
  }
  const todayDate = new Date(`${todayIso}T00:00:00Z`);
  return {
    freq,
    interval: current?.interval ?? 1,
    anchor: current?.anchor ?? 'SCHEDULE',
    byWeekday: freq === 'WEEKLY' ? (current?.byWeekday ?? [todayDate.getUTCDay()]) : undefined,
    byMonthDay: freq === 'MONTHLY' ? (current?.byMonthDay ?? todayDate.getUTCDate()) : undefined,
  };
}

function RepeatCalendarSwitcher({
  calendar,
  onSelect,
}: {
  calendar: RepeatCalendar;
  onSelect: (next: RepeatCalendar) => void;
}) {
  return (
    <div
      role="group"
      aria-label="重复日历类型"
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
            {mode === 'SOLAR' ? '公历' : '农历'}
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
  const isLeap = Boolean(value.lunarIsLeapMonth);
  const nextSolarPreview = computeNextSolarPreview(value, todayIso);

  return (
    <div className="space-y-2">
      {value.freq === 'YEARLY' && (
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="shrink-0 text-[var(--text-secondary)]">农历月</span>
          <div className="flex items-center gap-1.5">
            <LunarSelectColumn
              ariaLabel="重复农历月份"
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
              闰月
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="shrink-0 text-[var(--text-secondary)]">农历日</span>
        <LunarSelectColumn
          ariaLabel="重复农历日期"
          testId="repeat-lunar-day-select"
          value={String(value.lunarDay ?? 1)}
          options={LUNAR_DAY_OPTIONS}
          triggerClassName="h-7 w-[124px] px-2 text-[12px]"
          onValueChange={(raw) => onUpdateRule({ ...value, lunarDay: Number(raw) }, true)}
        />
      </div>

      <div
        data-testid="repeat-lunar-preview"
        className="tabular-readout rounded-[var(--radius-sm)] bg-[var(--bg-hover)] px-2 py-1 text-[11px] text-[var(--text-secondary)]"
      >
        下次公历：{nextSolarPreview ?? '—'}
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
  const isSolarMonthly = value.freq === 'MONTHLY' && value.calendar !== 'LUNAR';
  return (
    <>
      {isSolarMonthly && (
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--text-secondary)]">每月日号</span>
          <div className="flex items-center gap-1.5">
            <Button
              variant={value.byMonthDay === -1 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => onUpdateRule({ ...value, byMonthDay: -1 }, false)}
              className={`h-7 px-2 text-[11px] ${
                value.byMonthDay === -1 ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
              }`}
            >
              月末
            </Button>
            <Input
              type="number"
              aria-label="每月几号"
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
        <span className="text-[var(--text-secondary)]">计算基准</span>
        <Select
          value={value.anchor}
          onValueChange={(nextAnchor) =>
            onUpdateRule({ ...value, anchor: nextAnchor as RepeatRule['anchor'] }, false)
          }
        >
          <SelectTrigger aria-label="重复计算基准" className="h-7 w-[124px] px-2 text-[12px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="SCHEDULE" className="text-[12px]">
              按截止时间
            </SelectItem>
            <SelectItem value="COMPLETION" className="text-[12px]">
              按完成时间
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
        <span className="text-[var(--text-secondary)]">间隔</span>
        <Input
          type="number"
          aria-label="重复间隔"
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
          {WEEKDAY_LABELS.map((label, day) => {
            const active = value.byWeekday?.includes(day) ?? false;
            return (
              <Button
                key={label}
                variant={active ? 'default' : 'ghost'}
                size="sm"
                onClick={() =>
                  onUpdateRule({ ...value, byWeekday: toggleWeekday(value.byWeekday, day) }, false)
                }
                className={`h-6 w-7 px-0 text-[11px] ${
                  active ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {label}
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
          <span className="truncate">{formatRepeatSummary(value)}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-68">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-medium text-[var(--text-primary)]">重复规则</span>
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
              清除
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
                {opt.label}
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
