import { useState } from 'react';
import { Button } from '../../components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  formatLunarDay,
  formatLunarMonth,
  getLunarLeapMonth,
  getLunarMonthDays,
  LUNAR_MAX_YEAR,
  LUNAR_MIN_YEAR,
  resolveLunarDateInYear,
  solarToLunar,
} from '../../core/lunar';
import { t, useI18n, type ResolvedLocale } from '../../i18n';

interface LunarDatePickerProps {
  value: string | null;
  todayIso: string;
  onSelect: (solarIso: string) => void;
}

interface LunarSelection {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
}

export interface LunarOption {
  value: string;
  label: string;
}

export function buildLunarDayOptions(maxDays = 30, locale?: ResolvedLocale): LunarOption[] {
  const options: LunarOption[] = [];
  for (let d = 1; d <= maxDays; d += 1) {
    options.push({ value: String(d), label: formatLunarDay(d) });
  }
  options.push({ value: '-1', label: t('lunar.monthEnd', undefined, locale) });
  return options;
}

export function LunarSelectColumn({
  ariaLabel,
  testId,
  value,
  options,
  triggerClassName = 'h-7 px-2 text-[12px]',
  onValueChange,
}: {
  ariaLabel: string;
  testId: string;
  value: string;
  options: readonly LunarOption[];
  triggerClassName?: string | undefined;
  onValueChange: (next: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger aria-label={ariaLabel} data-testid={testId} className={triggerClassName}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="text-[12px]">
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function buildInitialSelection(value: string | null, todayIso: string): LunarSelection {
  const parsed = solarToLunar(value ?? todayIso) ?? solarToLunar(todayIso);
  return parsed ? { ...parsed } : { year: 2025, month: 1, day: 1, isLeapMonth: false };
}

function buildYearOptions(
  todayIso: string,
  selectedYear: number,
  locale: ResolvedLocale,
): LunarOption[] {
  const fallbackYear = Number(todayIso.slice(0, 4)) || 2025;
  const baseYear = solarToLunar(todayIso)?.year ?? fallbackYear;
  const minYear = Math.max(LUNAR_MIN_YEAR, Math.min(baseYear - 1, selectedYear));
  const maxYear = Math.min(LUNAR_MAX_YEAR, Math.max(baseYear + 5, selectedYear));
  const list: LunarOption[] = [];
  for (let y = minYear; y <= maxYear; y += 1) {
    list.push({ value: String(y), label: t('lunar.yearOption', { year: y }, locale) });
  }
  return list;
}

function buildMonthOptions(lunarYear: number): LunarOption[] {
  const leapMonth = getLunarLeapMonth(lunarYear);
  const options: LunarOption[] = [];
  for (let month = 1; month <= 12; month += 1) {
    options.push({ value: String(month), label: formatLunarMonth(month, false) });
    if (leapMonth === month) {
      options.push({ value: `${month}-leap`, label: formatLunarMonth(month, true) });
    }
  }
  return options;
}

function normalizeSelection(next: LunarSelection): LunarSelection {
  const leapMonth = getLunarLeapMonth(next.year);
  const isLeapMonth = next.isLeapMonth && leapMonth === next.month;
  const maxDays = getLunarMonthDays(next.year, next.month, isLeapMonth) || 30;
  const day = next.day === -1 ? -1 : Math.min(Math.max(1, next.day), maxDays);
  return { year: next.year, month: next.month, day, isLeapMonth };
}

function resolveSelection(sel: LunarSelection): string | null {
  return resolveLunarDateInYear({
    lunarYear: sel.year,
    lunarMonth: sel.month,
    lunarDay: sel.day,
    isLeapMonth: sel.isLeapMonth,
  });
}

export function LunarDatePicker({ value, todayIso, onSelect }: LunarDatePickerProps) {
  const { locale, t: translate } = useI18n();
  const [trackedValue, setTrackedValue] = useState(value);
  const [selection, setSelection] = useState<LunarSelection>(() =>
    buildInitialSelection(value, todayIso),
  );

  if (value !== trackedValue) {
    setTrackedValue(value);
    if (value && resolveSelection(selection) !== value) {
      const nextLunar = solarToLunar(value);
      if (nextLunar) setSelection({ ...nextLunar });
    }
  }

  const normalized = normalizeSelection(selection);
  const maxDays =
    getLunarMonthDays(normalized.year, normalized.month, normalized.isLeapMonth) || 30;
  const solarPreview = resolveSelection(normalized);

  const commitSelection = (next: LunarSelection) => {
    const clean = normalizeSelection(next);
    setSelection(clean);
    const resolved = resolveSelection(clean);
    if (resolved) {
      setTrackedValue(resolved);
      onSelect(resolved);
    }
  };

  return (
    <div data-testid="lunar-date-picker" className="space-y-2.5">
      <div className="grid grid-cols-3 gap-1.5">
        <LunarSelectColumn
          ariaLabel={translate('lunar.yearAria')}
          testId="lunar-year-select"
          value={String(normalized.year)}
          options={buildYearOptions(todayIso, normalized.year, locale)}
          onValueChange={(raw) => commitSelection({ ...normalized, year: Number(raw) })}
        />
        <LunarSelectColumn
          ariaLabel={translate('lunar.monthAria')}
          testId="lunar-month-select"
          value={normalized.isLeapMonth ? `${normalized.month}-leap` : String(normalized.month)}
          options={buildMonthOptions(normalized.year)}
          onValueChange={(raw) =>
            commitSelection({
              ...normalized,
              month: Number.parseInt(raw, 10) || 1,
              isLeapMonth: raw.endsWith('-leap'),
            })
          }
        />
        <LunarSelectColumn
          ariaLabel={translate('lunar.dayAria')}
          testId="lunar-day-select"
          value={String(normalized.day)}
          options={buildLunarDayOptions(maxDays, locale)}
          onValueChange={(raw) => commitSelection({ ...normalized, day: Number(raw) })}
        />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--bg-hover)] px-2.5 py-1.5">
        <span
          data-testid="lunar-picker-solar-preview"
          className="tabular-readout text-[11px] text-[var(--text-secondary)]"
        >
          {translate('lunar.solarPreview', { date: solarPreview ?? '—' })}
        </span>
        {solarPreview && (
          <Button
            variant="ghost"
            size="sm"
            data-testid="lunar-picker-apply"
            onClick={() => onSelect(solarPreview)}
            className="h-6 px-2 text-[11px] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]"
          >
            {translate('lunar.apply')}
          </Button>
        )}
      </div>
    </div>
  );
}
