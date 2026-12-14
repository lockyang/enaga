import { Bell, BellOff, Check } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { Separator } from '../../components/ui/separator';
import { formatReminderOffset, normalizeReminders, REMINDER_PRESETS } from '../../core/reminders';

interface ReminderPickerProps {
  value: readonly number[];
  hasDueTime: boolean;
  onChange: (nextReminders: number[]) => void;
}

function getReminderTriggerLabel(normalized: readonly number[], hasDueTime: boolean): string {
  if (!hasDueTime || normalized.length === 0) return '提醒';
  if (normalized.length === 1) {
    const minutes = normalized[0];
    if (minutes !== undefined) {
      const preset = REMINDER_PRESETS.find((item) => item.minutes === minutes);
      return preset ? preset.shortLabel : formatReminderOffset(minutes);
    }
  }
  return `${normalized.length} 个提醒`;
}

/** Multi-select reminder offset picker bound to a task's timed due date. */
export function ReminderPicker({ value, hasDueTime, onChange }: ReminderPickerProps) {
  const [open, setOpen] = useState(false);
  const normalized = normalizeReminders(value);
  const hasActiveReminders = hasDueTime && normalized.length > 0;
  const label = getReminderTriggerLabel(normalized, hasDueTime);

  const toggleOffset = (minutes: number) => {
    const next = normalized.includes(minutes)
      ? normalized.filter((item) => item !== minutes)
      : normalizeReminders([...normalized, minutes]);
    onChange(next);
  };

  const triggerToneClass = hasActiveReminders
    ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]'
    : hasDueTime
      ? 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-muted)]';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          data-testid="reminder-picker-trigger"
          className={`h-7 gap-1.5 px-2 text-[12px] ${triggerToneClass}`}
        >
          {hasDueTime ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          <span className="truncate">{label}</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className={hasDueTime ? 'w-52 p-2' : 'w-auto max-w-72 px-3 py-2'}
      >
        {!hasDueTime ? (
          <p className="text-[12px] leading-snug text-[var(--text-secondary)]">
            请先在左侧设置具体时间，再选择提前提醒
          </p>
        ) : (
          <div>
            <div className="space-y-0.5">
              {REMINDER_PRESETS.map((preset) => {
                const selected = normalized.includes(preset.minutes);
                return (
                  <Button
                    key={preset.minutes}
                    variant="ghost"
                    size="sm"
                    data-testid={`reminder-option-${preset.minutes}`}
                    aria-pressed={selected}
                    onClick={() => toggleOffset(preset.minutes)}
                    className={`h-7 w-full justify-between px-2 text-[12px] ${
                      selected
                        ? 'bg-[var(--accent-subtle)] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <span>{preset.label}</span>
                    {selected ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  </Button>
                );
              })}
            </div>

            <Separator className="my-1.5" />

            <Button
              variant="ghost"
              size="sm"
              data-testid="reminder-clear-btn"
              disabled={normalized.length === 0}
              onClick={() => onChange([])}
              className="h-7 w-full justify-center px-2 text-[11px] text-[var(--status-danger)] hover:text-[var(--status-danger)]"
            >
              清除全部提醒
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
