import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import type { HabitEntity } from '../../../core/types';
import { repos } from '../../../db/singleton';
import { useAppStore } from '../../../state/appStore';
import { syncController } from '../../../sync/syncRuntime';
import { DEFAULT_PRESET_COLOR, resolvePaletteColor } from '../../../ui/palette';
import {
  HabitColorPicker,
  HabitFrequencyEditor,
  HabitIconPicker,
  saveHabitFormValues,
} from './habitDialogPickers';

interface HabitDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly habit: HabitEntity | null;
  readonly existingHabits: readonly HabitEntity[];
}

function HabitDialogActions({
  habit,
  saving,
  canSubmit,
  onToggleArchive,
  onDelete,
}: {
  readonly habit: HabitEntity | null;
  readonly saving: boolean;
  readonly canSubmit: boolean;
  readonly onToggleArchive: () => void;
  readonly onDelete: () => void;
}) {
  return (
    <div className="mt-1 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
      {habit ? (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="archive-habit-btn"
            onClick={onToggleArchive}
            disabled={saving}
            className="h-8 gap-1.5 text-[12px] text-[var(--text-secondary)]"
          >
            {habit.archived ? (
              <>
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                <span>取消归档</span>
              </>
            ) : (
              <>
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>归档</span>
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="delete-habit-btn"
            onClick={onDelete}
            disabled={saving}
            className="h-8 gap-1.5 text-[12px] text-[var(--status-danger)] hover:bg-[var(--priority-high-bg)] hover:text-[var(--status-danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>删除</span>
          </Button>
        </div>
      ) : (
        <span />
      )}

      <div className="flex items-center gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost" className="text-[13px]">
            取消
          </Button>
        </DialogClose>
        <Button
          type="submit"
          data-testid="save-habit-btn"
          disabled={!canSubmit}
          className="px-3.5 text-[13px]"
        >
          {habit ? '保存' : '创建'}
        </Button>
      </div>
    </div>
  );
}

function HabitDialogFields({
  name,
  icon,
  color,
  frequency,
  targetDays,
  targetCountPerWeek,
  onNameChange,
  onIconChange,
  onColorChange,
  onFrequencyChange,
  onToggleDay,
  onTargetCountChange,
}: {
  readonly name: string;
  readonly icon: string;
  readonly color: string;
  readonly frequency: HabitEntity['frequency'];
  readonly targetDays: readonly number[];
  readonly targetCountPerWeek: number;
  readonly onNameChange: (name: string) => void;
  readonly onIconChange: (icon: string) => void;
  readonly onColorChange: (color: string) => void;
  readonly onFrequencyChange: (freq: HabitEntity['frequency']) => void;
  readonly onToggleDay: (day: number) => void;
  readonly onTargetCountChange: (count: number) => void;
}) {
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);

  return (
    <>
      <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
        <span>习惯名称</span>
        <Input
          type="text"
          autoFocus
          required
          maxLength={60}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="例如：晨间阅读、每日饮水"
          className="h-9 text-[14px]"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">图标</span>
        <HabitIconPicker
          value={icon}
          accentColor={resolvePaletteColor(color, resolvedTheme)}
          onChange={onIconChange}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">标识色</span>
        <HabitColorPicker value={color} onChange={onColorChange} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">打卡频率</span>
        <HabitFrequencyEditor
          frequency={frequency}
          targetDays={targetDays}
          targetCountPerWeek={targetCountPerWeek}
          onFrequencyChange={onFrequencyChange}
          onToggleDay={onToggleDay}
          onTargetCountChange={onTargetCountChange}
        />
      </div>
    </>
  );
}

async function archiveHabitToggle(
  habit: HabitEntity,
  showToast: (input: { message: string }) => void,
): Promise<void> {
  const nextArchived = !habit.archived;
  await repos.updateHabit(habit.id, { archived: nextArchived });
  syncController.notifyLocalChange();
  showToast({
    message: nextArchived ? `已归档习惯「${habit.name}」` : `已恢复习惯「${habit.name}」`,
  });
}

async function softDeleteHabitEntity(
  habit: HabitEntity,
  showToast: (input: { message: string }) => void,
): Promise<void> {
  await repos.softDeleteHabit(habit.id);
  syncController.notifyLocalChange();
  showToast({ message: `已删除习惯「${habit.name}」` });
}

function HabitDialogForm({
  habit,
  existingHabits,
  onClose,
}: {
  readonly habit: HabitEntity | null;
  readonly existingHabits: readonly HabitEntity[];
  readonly onClose: () => void;
}) {
  const showToast = useAppStore((s) => s.showToast);

  const [name, setName] = useState(habit?.name ?? '');
  const [icon, setIcon] = useState(habit?.icon ?? 'Sparkles');
  const [color, setColor] = useState(habit?.color ?? DEFAULT_PRESET_COLOR.light);
  const [frequency, setFrequency] = useState<HabitEntity['frequency']>(habit?.frequency ?? 'daily');
  const [targetDays, setTargetDays] = useState<number[]>(
    habit?.targetDays.length ? [...habit.targetDays] : [1, 2, 3, 4, 5],
  );
  const [targetCountPerWeek, setTargetCountPerWeek] = useState(habit?.targetCountPerWeek ?? 3);
  const [saving, setSaving] = useState(false);

  const handleToggleDay = (day: number) => {
    setTargetDays((prev) =>
      prev.includes(day)
        ? prev.length > 1
          ? prev.filter((d) => d !== day)
          : prev
        : [...prev, day].sort((a, b) => a - b),
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await saveHabitFormValues(habit, existingHabits, {
        name: trimmed,
        icon,
        color,
        frequency,
        targetDays,
        targetCountPerWeek,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (fn: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    try {
      await fn();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <HabitDialogFields
        name={name}
        icon={icon}
        color={color}
        frequency={frequency}
        targetDays={targetDays}
        targetCountPerWeek={targetCountPerWeek}
        onNameChange={setName}
        onIconChange={setIcon}
        onColorChange={setColor}
        onFrequencyChange={setFrequency}
        onToggleDay={handleToggleDay}
        onTargetCountChange={setTargetCountPerWeek}
      />
      <HabitDialogActions
        habit={habit}
        saving={saving}
        canSubmit={!saving && name.trim().length > 0}
        onToggleArchive={() => {
          if (habit) void runAction(() => archiveHabitToggle(habit, showToast));
        }}
        onDelete={() => {
          if (habit) void runAction(() => softDeleteHabitEntity(habit, showToast));
        }}
      />
    </form>
  );
}

export function HabitDialog({ open, onOpenChange, habit, existingHabits }: HabitDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-md">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-[16px]">{habit ? '编辑习惯' : '新建习惯'}</DialogTitle>
        </DialogHeader>

        {open ? (
          <HabitDialogForm
            key={habit?.id ?? 'new'}
            habit={habit}
            existingHabits={existingHabits}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
