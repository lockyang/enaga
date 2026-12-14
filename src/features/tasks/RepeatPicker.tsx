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
import type { RepeatRule } from '../../core/types';
import { formatRepeatSummary } from './taskDateUtils';

interface RepeatPickerProps {
  value: RepeatRule | null;
  onChange: (rule: RepeatRule | null) => void;
}

const FREQ_OPTIONS: ReadonlyArray<{ value: RepeatRule['freq']; label: string }> = [
  { value: 'DAILY', label: '每天' },
  { value: 'WEEKLY', label: '每周' },
  { value: 'MONTHLY', label: '每月' },
  { value: 'YEARLY', label: '每年' },
];

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const;

function toggleWeekday(current: number[] | undefined, day: number): number[] {
  const set = new Set(current ?? []);
  if (set.has(day)) set.delete(day);
  else set.add(day);
  return [...set].sort((a, b) => a - b);
}

function RepeatMonthlyAndAnchor({
  value,
  onChange,
}: {
  value: RepeatRule;
  onChange: (rule: RepeatRule) => void;
}) {
  return (
    <>
      {value.freq === 'MONTHLY' && (
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-[var(--text-secondary)]">每月日号</span>
          <div className="flex items-center gap-1.5">
            <Button
              variant={value.byMonthDay === -1 ? 'default' : 'ghost'}
              size="sm"
              onClick={() => onChange({ ...value, byMonthDay: -1 })}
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
                onChange({
                  ...value,
                  byMonthDay: Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                })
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
            onChange({ ...value, anchor: nextAnchor as RepeatRule['anchor'] })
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
  onChange,
}: {
  value: RepeatRule;
  onChange: (rule: RepeatRule) => void;
}) {
  return (
    <div className="mt-3 space-y-2.5">
      <Separator />

      <div className="flex items-center justify-between text-[12px]">
        <span className="text-[var(--text-secondary)]">间隔</span>
        <Input
          type="number"
          aria-label="重复间隔"
          min={1}
          max={99}
          value={value.interval}
          onChange={(e) =>
            onChange({
              ...value,
              interval: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
            })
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
                  onChange({ ...value, byWeekday: toggleWeekday(value.byWeekday, day) })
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

      <RepeatMonthlyAndAnchor value={value} onChange={onChange} />
    </div>
  );
}

export function RepeatPicker({ value, onChange }: RepeatPickerProps) {
  const [open, setOpen] = useState(false);

  const selectPreset = (freq: RepeatRule['freq']) => {
    onChange({
      freq,
      interval: value?.interval ?? 1,
      anchor: value?.anchor ?? 'SCHEDULE',
      byWeekday: freq === 'WEEKLY' ? (value?.byWeekday ?? [new Date().getDay()]) : undefined,
      byMonthDay: freq === 'MONTHLY' ? (value?.byMonthDay ?? new Date().getDate()) : undefined,
    });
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
                onChange(null);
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
                onClick={() => selectPreset(opt.value)}
                className={`h-7 px-1 text-[11px] ${
                  active ? '' : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </Button>
            );
          })}
        </div>

        {value && <RepeatRuleDetails value={value} onChange={onChange} />}
      </PopoverContent>
    </Popover>
  );
}
