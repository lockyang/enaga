import { Check } from 'lucide-react';
import { generateKeyBetween } from '../../../core/fractionalIndex';
import type { HabitEntity } from '../../../core/types';
import { repos } from '../../../db/singleton';
import { useI18n, type TranslationKey } from '../../../i18n';
import { useAppStore } from '../../../state/appStore';
import { syncController } from '../../../sync/syncRuntime';
import { PRESET_COLORS, resolvePaletteColor } from '../../../ui/palette';
import { HABIT_ICON_OPTIONS, HabitIconGlyph } from './habitIcons';

const WEEKDAY_OPTIONS: ReadonlyArray<{ readonly day: number; readonly labelKey: TranslationKey }> =
  [
    { day: 1, labelKey: 'habits.weekday.mon' },
    { day: 2, labelKey: 'habits.weekday.tue' },
    { day: 3, labelKey: 'habits.weekday.wed' },
    { day: 4, labelKey: 'habits.weekday.thu' },
    { day: 5, labelKey: 'habits.weekday.fri' },
    { day: 6, labelKey: 'habits.weekday.sat' },
    { day: 0, labelKey: 'habits.weekday.sun' },
  ];

const FREQUENCY_OPTIONS: ReadonlyArray<{
  readonly value: HabitEntity['frequency'];
  readonly labelKey: TranslationKey;
}> = [
  { value: 'daily', labelKey: 'habits.freq.daily' },
  { value: 'weekly_days', labelKey: 'habits.freq.weeklyDays' },
  { value: 'weekly_count', labelKey: 'habits.freq.weeklyCount' },
];

export interface HabitFormValues {
  readonly name: string;
  readonly icon: string;
  readonly color: string;
  readonly frequency: HabitEntity['frequency'];
  readonly targetDays: number[];
  readonly targetCountPerWeek: number;
}

export async function saveHabitFormValues(
  habit: HabitEntity | null,
  existingHabits: readonly HabitEntity[],
  values: HabitFormValues,
): Promise<void> {
  const normalizedDays =
    values.frequency === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : [...values.targetDays];
  const normalizedCount =
    values.frequency === 'daily'
      ? 7
      : values.frequency === 'weekly_days'
        ? normalizedDays.length
        : values.targetCountPerWeek;

  if (habit) {
    await repos.updateHabit(habit.id, {
      name: values.name,
      icon: values.icon,
      color: values.color,
      frequency: values.frequency,
      targetDays: normalizedDays,
      targetCountPerWeek: normalizedCount,
    });
  } else {
    const lastOrder = existingHabits.at(-1)?.sortOrder ?? null;
    await repos.createHabit({
      name: values.name,
      icon: values.icon,
      color: values.color,
      frequency: values.frequency,
      targetDays: normalizedDays,
      targetCountPerWeek: normalizedCount,
      sortOrder: generateKeyBetween(lastOrder, null),
    });
  }
  syncController.notifyLocalChange();
}

export function HabitIconPicker({
  value,
  accentColor,
  onChange,
}: {
  readonly value: string;
  readonly accentColor: string;
  readonly onChange: (icon: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className="flex flex-wrap gap-1.5"
      role="radiogroup"
      aria-label={t('habits.picker.iconAria')}
    >
      {HABIT_ICON_OPTIONS.map((item) => {
        const selected = item.name === value;
        const label = t(item.labelKey);
        return (
          <button
            key={item.name}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            onClick={() => onChange(item.name)}
            style={
              selected
                ? {
                    borderColor: accentColor,
                    color: accentColor,
                    backgroundColor: 'var(--accent-subtle)',
                  }
                : undefined
            }
            className={`flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border transition-colors duration-[var(--dur-instant)] ${
              selected
                ? 'font-medium'
                : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <HabitIconGlyph name={item.name} className="h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}

export function HabitColorPicker({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (color: string) => void;
}) {
  const { locale, t } = useI18n();
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const selectedResolved = resolvePaletteColor(value, resolvedTheme).toLowerCase();

  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label={t('habits.picker.colorAria')}
    >
      {PRESET_COLORS.map((preset) => {
        const swatchColor = resolvePaletteColor(preset.id, resolvedTheme);
        const isSelected = swatchColor.toLowerCase() === selectedResolved;
        const label = locale === 'zh-CN' ? preset.label : preset.name;
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={label}
            title={label}
            onClick={() => onChange(preset.light)}
            style={{
              backgroundColor: swatchColor,
              boxShadow: isSelected
                ? '0 0 0 2px var(--bg-elevated), 0 0 0 4px var(--accent-cobalt)'
                : undefined,
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--accent-on-primary)] transition-transform duration-[var(--dur-instant)] hover:scale-110"
          >
            {isSelected ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function HabitFrequencyEditor({
  frequency,
  targetDays,
  targetCountPerWeek,
  onFrequencyChange,
  onToggleDay,
  onTargetCountChange,
}: {
  readonly frequency: HabitEntity['frequency'];
  readonly targetDays: readonly number[];
  readonly targetCountPerWeek: number;
  readonly onFrequencyChange: (freq: HabitEntity['frequency']) => void;
  readonly onToggleDay: (day: number) => void;
  readonly onTargetCountChange: (count: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-3 gap-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-input)] p-1">
        {FREQUENCY_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            data-testid={`habit-freq-${opt.value}`}
            onClick={() => onFrequencyChange(opt.value)}
            className={`h-7 rounded-[var(--radius-xs)] text-[12px] font-medium transition-colors duration-[var(--dur-instant)] ${
              frequency === opt.value
                ? 'bg-[var(--bg-elevated)] text-[var(--accent-cobalt)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t(opt.labelKey)}
          </button>
        ))}
      </div>

      {frequency === 'weekly_days' && (
        <div
          className="flex items-center justify-between gap-1.5"
          aria-label={t('habits.picker.targetDaysAria')}
        >
          {WEEKDAY_OPTIONS.map((item) => {
            const selected = targetDays.includes(item.day);
            return (
              <button
                key={item.day}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleDay(item.day)}
                className={`flex h-8 flex-1 items-center justify-center rounded-[var(--radius-sm)] border text-[12px] font-medium transition-colors duration-[var(--dur-instant)] ${
                  selected
                    ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {t(item.labelKey)}
              </button>
            );
          })}
        </div>
      )}

      {frequency === 'weekly_count' && (
        <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2">
          <span className="text-[12px] text-[var(--text-secondary)]">
            {t('habits.picker.weeklyTarget')}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={t('habits.picker.decreaseTarget')}
              onClick={() => onTargetCountChange(Math.max(1, targetCountPerWeek - 1))}
              className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              -
            </button>
            <span className="tabular-readout min-w-[2.5rem] text-center text-[13px] font-semibold text-[var(--text-primary)]">
              {t('habits.picker.times', { count: targetCountPerWeek })}
            </span>
            <button
              type="button"
              aria-label={t('habits.picker.increaseTarget')}
              onClick={() => onTargetCountChange(Math.min(7, targetCountPerWeek + 1))}
              className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
