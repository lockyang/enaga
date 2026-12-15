import { ClipboardPaste, Plus } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '../../components/ui/input';
import { DEFAULT_PM_THRESHOLD_HOUR, type ListEntity, type TagEntity } from '../../core/types';
import type { SmartViewType } from '../../db/repositories';
import { useI18n } from '../../i18n';
import { isImeComposing } from '../../lib/ime';
import { useAppStore } from '../../state/appStore';
import { SPRING_SNAPPY } from '../../ui/motion/presets';
import { QuickAddSyntaxPopover } from '../onboarding/QuickAddSyntaxPopover';
import { QuickAddBatchSection, useBatchScheduleControls } from './QuickAddBatchPreview';
import { QuickAddChips, QuickAddSuggestionsList } from './QuickAddChips';
import { triggerInteractiveClipboardScan } from './clipboardActions';
import {
  applyQuickAddSuggestion,
  executeQuickAddSubmission,
  getQuickAddSuggestions,
} from './quickAddHelpers';
import { getTodayIso } from './taskDateUtils';

interface QuickAddBarProps {
  activeView: SmartViewType;
  activeListId: string | null;
  activeTagId: string | null;
  defaultListId: string;
  pmThresholdHour?: number | undefined;
  lists: readonly ListEntity[];
  tags: readonly TagEntity[];
  firstSortOrder: string | null;
  inputRef?: React.RefObject<HTMLInputElement | null> | undefined;
}

function QuickAddSubmitButton({
  visible,
  label,
  onSubmit,
}: {
  visible: boolean;
  label: string;
  onSubmit: () => void;
}) {
  return (
    <AnimatePresence>
      {visible ? (
        <m.button
          key="quick-add-submit"
          type="button"
          data-testid="quick-add-submit"
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.85 }}
          whileTap={{ scale: 0.94 }}
          transition={SPRING_SNAPPY}
          onClick={onSubmit}
          className="shrink-0 rounded-[var(--radius-xs)] bg-[var(--accent-cobalt)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent-on-primary)] transition-colors hover:bg-[var(--accent-cobalt-hover)]"
        >
          {label}
        </m.button>
      ) : null}
    </AnimatePresence>
  );
}

function useSyncedQuickAddDraft(
  setValue: (v: string) => void,
  resetBatchState: () => void,
  inputRef: React.RefObject<HTMLInputElement | null>,
): void {
  const quickAddDraft = useAppStore((s) => s.quickAddDraft);
  const setQuickAddDraft = useAppStore((s) => s.setQuickAddDraft);
  const [appliedDraft, setAppliedDraft] = useState<string | null>(null);

  if (quickAddDraft !== null && quickAddDraft !== appliedDraft) {
    setAppliedDraft(quickAddDraft);
    setValue(quickAddDraft);
    resetBatchState();
  } else if (quickAddDraft === null && appliedDraft !== null) {
    setAppliedDraft(null);
  }

  useEffect(() => {
    if (quickAddDraft === null) return;
    setQuickAddDraft(null);
    inputRef.current?.focus();
  }, [inputRef, quickAddDraft, setQuickAddDraft]);
}

function ClipboardScanButton() {
  const { t } = useI18n();
  const label = t('quickAdd.scanClipboard');
  return (
    <button
      type="button"
      data-testid="desktop-clipboard-btn"
      aria-label={label}
      title={label}
      onClick={() => void triggerInteractiveClipboardScan(false)}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
    >
      <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

function QuickAddInputRow({
  resolvedRef,
  value,
  isBatch,
  batchCount,
  onChangeValue,
  onSubmit,
  onSelectExample,
}: {
  readonly resolvedRef: React.RefObject<HTMLInputElement | null>;
  readonly value: string;
  readonly isBatch: boolean;
  readonly batchCount: number;
  readonly onChangeValue: (next: string) => void;
  readonly onSubmit: () => void;
  readonly onSelectExample: (text: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="group flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2 transition-[border-color,box-shadow] duration-[var(--dur-instant)] focus-within:border-[var(--accent-cobalt)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]">
      <Plus className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)] transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-focus-within:scale-110 group-focus-within:rotate-90" />
      <Input
        ref={resolvedRef}
        variant="bare"
        type="text"
        aria-label={t('quickAdd.inputAria')}
        enterKeyHint="done"
        data-testid="quick-add-input"
        value={value}
        onChange={(e) => onChangeValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isImeComposing(e)) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={t('quickAdd.desktopPlaceholder')}
        className="text-[14px]"
      />
      <QuickAddSyntaxPopover onSelectExample={onSelectExample} />
      <ClipboardScanButton />
      <QuickAddSubmitButton
        visible={Boolean(value.trim())}
        label={isBatch ? t('quickAdd.submitBatch', { count: batchCount }) : t('quickAdd.submit')}
        onSubmit={onSubmit}
      />
    </div>
  );
}

export function QuickAddBar({
  activeView,
  activeListId,
  activeTagId,
  defaultListId,
  pmThresholdHour = DEFAULT_PM_THRESHOLD_HOUR,
  lists,
  tags,
  firstSortOrder,
  inputRef,
}: QuickAddBarProps) {
  const localRef = useRef<HTMLInputElement | null>(null);
  const resolvedRef = inputRef ?? localRef;
  const showToast = useAppStore((s) => s.showToast);
  const [value, setValue] = useState('');
  const batch = useBatchScheduleControls(value, pmThresholdHour);

  useSyncedQuickAddDraft(setValue, batch.resetAll, resolvedRef);

  const suggestions = useMemo(
    () => getQuickAddSuggestions(value, lists, tags),
    [lists, tags, value],
  );

  const handleSubmit = () =>
    executeQuickAddSubmission({
      rawInput: value,
      batch,
      defaultListId,
      activeView,
      activeListId,
      activeTagId,
      todayIso: getTodayIso(),
      existingLists: lists,
      existingTags: tags,
      firstSortOrder,
      pmThresholdHour,
      showToast,
      onBeforeCreate: () => {
        setValue('');
        batch.resetAll();
      },
    });

  return (
    <div className="relative border-b border-[var(--border-subtle)] px-4 py-2.5 md:px-6">
      <QuickAddInputRow
        resolvedRef={resolvedRef}
        value={value}
        isBatch={batch.isBatch}
        batchCount={batch.parsed.schedules.length}
        onChangeValue={(next) => {
          setValue(next);
          if (!next) batch.resetAll();
        }}
        onSubmit={() => void handleSubmit()}
        onSelectExample={(text) => {
          setValue(text);
          batch.resetAll();
          resolvedRef.current?.focus();
        }}
      />

      <QuickAddBatchSection batch={batch} onSubmitTitleEnter={() => void handleSubmit()} />

      {batch.visibleChips.length > 0 && (
        <div className="mt-2">
          <QuickAddChips chips={batch.visibleChips} onDismissChip={batch.dismissChip} />
        </div>
      )}

      <QuickAddSuggestionsList
        suggestions={suggestions}
        variant="dropdown"
        onSelect={(mode, name) => {
          setValue((prev) => applyQuickAddSuggestion(prev, mode, name));
          resolvedRef.current?.focus();
        }}
      />
    </div>
  );
}
