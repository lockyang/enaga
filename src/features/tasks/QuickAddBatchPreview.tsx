import { CalendarClock, X } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Input } from '../../components/ui/input';
import { parseQuickAddInput, type MeridiemMode, type ParsedScheduleSlot } from '../../core/nlp';
import { isImeComposing } from '../../lib/ime';

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

const MERIDEM_OPTIONS: ReadonlyArray<{ readonly value: MeridiemMode; readonly label: string }> = [
  { value: 'auto', label: '自动' },
  { value: 'pm', label: '全下午' },
  { value: 'am', label: '全上午' },
];

function formatSlotDateLabel(dueDate: string): string {
  const [y, m, d] = dueDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  const wd = WEEKDAY_LABELS[dt.getUTCDay()] ?? '';
  return `${String(m ?? 1).padStart(2, '0')}/${String(d ?? 1).padStart(2, '0')} ${wd}`;
}

export function useBatchScheduleControls(rawText: string, pmThresholdHour: number) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const [meridiemOverride, setMeridiemOverride] = useState<MeridiemMode>('auto');
  const [slotOverrides, setSlotOverrides] = useState<Record<string, 'am' | 'pm'>>({});
  const [batchTitle, setBatchTitle] = useState('');
  const batchTitleRef = useRef<HTMLInputElement | null>(null);

  const resetAll = useCallback(() => {
    setDismissedIds(new Set());
    setMeridiemOverride('auto');
    setSlotOverrides({});
    setBatchTitle('');
  }, []);

  const dismissChip = useCallback((chipId: string) => {
    setDismissedIds((prev) => new Set(prev).add(chipId));
  }, []);

  const changeGroupMeridiem = useCallback((mode: MeridiemMode) => {
    setMeridiemOverride(mode);
    setSlotOverrides({});
  }, []);

  const toggleSlotMeridiem = useCallback((slot: ParsedScheduleSlot) => {
    if (!slot.canToggleMeridiem || !slot.dueTime) return;
    const hour = Number.parseInt(slot.dueTime.slice(0, 2), 10);
    setSlotOverrides((prev) => ({ ...prev, [slot.id]: hour >= 12 ? 'am' : 'pm' }));
  }, []);

  const removeSlot = useCallback((slot: ParsedScheduleSlot) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      if (slot.dateChipId) next.add(slot.dateChipId);
      if (slot.timeChipId) next.add(slot.timeChipId);
      return next;
    });
  }, []);

  const parsed = useMemo(
    () =>
      parseQuickAddInput(rawText, {
        dismissedChipIds: dismissedIds,
        pmThresholdHour,
        meridiemOverride,
        slotMeridiemOverrides: slotOverrides,
      }),
    [dismissedIds, meridiemOverride, pmThresholdHour, rawText, slotOverrides],
  );

  const isBatch = parsed.schedules.length >= 2;
  const needsTitle = isBatch && parsed.cleanTitle.trim().length === 0;
  const visibleChips = useMemo(
    () =>
      isBatch ? parsed.chips.filter((c) => c.kind !== 'date' && c.kind !== 'time') : parsed.chips,
    [isBatch, parsed.chips],
  );

  return {
    dismissedIds,
    meridiemOverride,
    slotOverrides,
    batchTitle,
    setBatchTitle,
    batchTitleRef,
    parsed,
    isBatch,
    needsTitle,
    visibleChips,
    resetAll,
    dismissChip,
    changeGroupMeridiem,
    toggleSlotMeridiem,
    removeSlot,
  };
}

interface QuickAddBatchPreviewProps {
  readonly schedules: readonly ParsedScheduleSlot[];
  readonly effectiveMeridiem: MeridiemMode;
  readonly needsTitle: boolean;
  readonly batchTitle: string;
  readonly batchTitleInputRef?: React.RefObject<HTMLInputElement | null> | undefined;
  readonly onChangeBatchTitle: (value: string) => void;
  readonly onChangeMeridiem: (mode: MeridiemMode) => void;
  readonly onToggleSlotMeridiem: (slot: ParsedScheduleSlot) => void;
  readonly onRemoveSlot: (slot: ParsedScheduleSlot) => void;
  readonly onSubmitTitleEnter?: (() => void) | undefined;
}

function MeridiemModeToggle({
  effectiveMeridiem,
  onChangeMeridiem,
}: {
  readonly effectiveMeridiem: MeridiemMode;
  readonly onChangeMeridiem: (mode: MeridiemMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="批量上下午设置"
      className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
    >
      {MERIDEM_OPTIONS.map((opt) => {
        const active = effectiveMeridiem === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            data-testid={`batch-meridiem-${opt.value}`}
            aria-pressed={active}
            onClick={() => onChangeMeridiem(opt.value)}
            className={`rounded-[2px] px-2 py-0.5 text-[11px] font-medium transition-colors ${
              active
                ? 'bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function BatchSlotChips({
  schedules,
  onToggleSlotMeridiem,
  onRemoveSlot,
}: {
  readonly schedules: readonly ParsedScheduleSlot[];
  readonly onToggleSlotMeridiem: (slot: ParsedScheduleSlot) => void;
  readonly onRemoveSlot: (slot: ParsedScheduleSlot) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" data-testid="batch-schedule-slots">
      {schedules.map((slot) => (
        <span
          key={slot.id}
          data-testid={`batch-slot-${slot.dueDate}`}
          className="tabular-readout inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-cobalt)]"
        >
          <span>{formatSlotDateLabel(slot.dueDate)}</span>
          {slot.dueTime !== null &&
            (slot.canToggleMeridiem ? (
              <button
                type="button"
                title="点击切换上午/下午"
                onClick={() => onToggleSlotMeridiem(slot)}
                className="rounded-[2px] px-1 py-0 font-semibold underline decoration-dotted underline-offset-2 hover:bg-[var(--accent-cobalt)]/15"
              >
                {slot.dueTime}
              </button>
            ) : (
              <span className="font-semibold">{slot.dueTime}</span>
            ))}
          <button
            type="button"
            onClick={() => onRemoveSlot(slot)}
            aria-label={`移除 ${slot.dueDate}`}
            className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full opacity-70 hover:opacity-100"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ))}
    </div>
  );
}

export type BatchScheduleController = ReturnType<typeof useBatchScheduleControls>;

export function QuickAddBatchSection({
  batch,
  onSubmitTitleEnter,
}: {
  readonly batch: BatchScheduleController;
  readonly onSubmitTitleEnter?: (() => void) | undefined;
}) {
  if (!batch.isBatch) return null;
  return (
    <QuickAddBatchPreview
      schedules={batch.parsed.schedules}
      effectiveMeridiem={batch.parsed.effectiveMeridiem}
      needsTitle={batch.needsTitle}
      batchTitle={batch.batchTitle}
      batchTitleInputRef={batch.batchTitleRef}
      onChangeBatchTitle={batch.setBatchTitle}
      onChangeMeridiem={batch.changeGroupMeridiem}
      onToggleSlotMeridiem={batch.toggleSlotMeridiem}
      onRemoveSlot={batch.removeSlot}
      onSubmitTitleEnter={onSubmitTitleEnter}
    />
  );
}

export function QuickAddBatchPreview({
  schedules,
  effectiveMeridiem,
  needsTitle,
  batchTitle,
  batchTitleInputRef,
  onChangeBatchTitle,
  onChangeMeridiem,
  onToggleSlotMeridiem,
  onRemoveSlot,
  onSubmitTitleEnter,
}: QuickAddBatchPreviewProps) {
  return (
    <div
      data-testid="quick-add-batch-preview"
      className="mt-2 space-y-2 rounded-[var(--radius-sm)] border border-[var(--accent-cobalt)]/25 bg-[var(--bg-sidebar)] p-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-cobalt)]">
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>单排一周 · {schedules.length} 条</span>
        </span>
        <MeridiemModeToggle
          effectiveMeridiem={effectiveMeridiem}
          onChangeMeridiem={onChangeMeridiem}
        />
      </div>

      <BatchSlotChips
        schedules={schedules}
        onToggleSlotMeridiem={onToggleSlotMeridiem}
        onRemoveSlot={onRemoveSlot}
      />

      {needsTitle && (
        <Input
          ref={batchTitleInputRef}
          type="text"
          aria-label="批量任务名称"
          enterKeyHint="done"
          data-testid="batch-title-input"
          value={batchTitle}
          onChange={(e) => onChangeBatchTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isImeComposing(e) && onSubmitTitleEnter) {
              e.preventDefault();
              onSubmitTitleEnter();
            }
          }}
          placeholder="补充任务名称（如：私教课、钢琴课）"
          className="h-auto rounded-[var(--radius-xs)] px-2.5 py-1.5 text-[12px]"
        />
      )}
    </div>
  );
}
