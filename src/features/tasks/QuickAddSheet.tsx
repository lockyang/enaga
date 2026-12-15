import { Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '../../components/ui/input';
import { DEFAULT_PM_THRESHOLD_HOUR, type ListEntity, type TagEntity } from '../../core/types';
import { useI18n } from '../../i18n';
import { isImeComposing } from '../../lib/ime';
import { useAppStore } from '../../state/appStore';
import { BottomSheet } from '../../ui/gestures/BottomSheet';
import { QuickAddSyntaxPopover } from '../onboarding/QuickAddSyntaxPopover';
import { QuickAddBatchSection, useBatchScheduleControls } from './QuickAddBatchPreview';
import { QuickAddChips, QuickAddSuggestionsList } from './QuickAddChips';
import {
  applyQuickAddSuggestion,
  executeQuickAddSubmission,
  getQuickAddSuggestions,
} from './quickAddHelpers';
import { getTodayIso } from './taskDateUtils';

interface QuickAddSheetProps {
  defaultListId: string;
  pmThresholdHour?: number | undefined;
  lists: readonly ListEntity[];
  tags: readonly TagEntity[];
  firstSortOrder: string | null;
}

function useMobileSheetDraft(setValue: (v: string) => void, resetBatchState: () => void): void {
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
  }, [quickAddDraft, setQuickAddDraft]);
}

function QuickAddSheetInputRow({
  inputRef,
  value,
  onChangeValue,
  onSubmit,
  onSelectExample,
  onBeforeOpenGuide,
}: {
  readonly inputRef: React.RefObject<HTMLInputElement | null>;
  readonly value: string;
  readonly onChangeValue: (next: string) => void;
  readonly onSubmit: () => void;
  readonly onSelectExample: (text: string) => void;
  readonly onBeforeOpenGuide: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 py-2.5 transition-[border-color,box-shadow] duration-[var(--dur-instant)] focus-within:border-[var(--accent-cobalt)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]">
      <Input
        ref={inputRef}
        variant="bare"
        type="text"
        aria-label={t('quickAdd.inputAria')}
        enterKeyHint="done"
        data-testid="mobile-quick-add-input"
        value={value}
        onChange={(e) => onChangeValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isImeComposing(e)) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={t('quickAdd.mobilePlaceholder')}
        className="text-[15px]"
      />
      <QuickAddSyntaxPopover
        testId="mobile-quick-add-syntax-btn"
        align="end"
        onBeforeOpenGuide={onBeforeOpenGuide}
        onSelectExample={onSelectExample}
      />
      <button
        type="button"
        data-testid="mobile-quick-add-submit"
        onClick={onSubmit}
        disabled={!value.trim()}
        aria-label={t('quickAdd.sendAria')}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)] disabled:opacity-40"
      >
        <Send className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function QuickAddSheetBody({
  defaultListId,
  pmThresholdHour = DEFAULT_PM_THRESHOLD_HOUR,
  lists,
  tags,
  firstSortOrder,
  onSubmitted,
}: QuickAddSheetProps & { onSubmitted: () => void }) {
  const activeView = useAppStore((s) => s.activeView);
  const activeListId = useAppStore((s) => s.activeListId);
  const activeTagId = useAppStore((s) => s.activeTagId);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);
  const showToast = useAppStore((s) => s.showToast);
  const [value, setValue] = useState('');
  const batch = useBatchScheduleControls(value, pmThresholdHour);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useMobileSheetDraft(setValue, batch.resetAll);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, []);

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
        onSubmitted();
      },
    });

  return (
    <div className="space-y-3 pt-1">
      <QuickAddSheetInputRow
        inputRef={inputRef}
        value={value}
        onChangeValue={(next) => {
          setValue(next);
          if (!next) batch.resetAll();
        }}
        onSubmit={() => void handleSubmit()}
        onBeforeOpenGuide={() => setQuickAddOpen(false)}
        onSelectExample={(text) => {
          setValue(text);
          batch.resetAll();
          inputRef.current?.focus();
        }}
      />

      <QuickAddBatchSection batch={batch} onSubmitTitleEnter={() => void handleSubmit()} />

      <QuickAddChips chips={batch.visibleChips} onDismissChip={batch.dismissChip} />

      <QuickAddSuggestionsList
        suggestions={suggestions}
        variant="inline"
        onSelect={(mode, name) => {
          setValue((prev) => applyQuickAddSuggestion(prev, mode, name));
          inputRef.current?.focus();
        }}
      />
    </div>
  );
}

export function QuickAddSheet(props: QuickAddSheetProps) {
  const { t } = useI18n();
  const quickAddOpen = useAppStore((s) => s.quickAddOpen);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);

  return (
    <BottomSheet
      open={quickAddOpen}
      onOpenChange={setQuickAddOpen}
      title={t('quickAdd.sheetTitle')}
      dockToKeyboard
      testId="quick-add-sheet"
    >
      {quickAddOpen && <QuickAddSheetBody {...props} onSubmitted={() => setQuickAddOpen(false)} />}
    </BottomSheet>
  );
}
