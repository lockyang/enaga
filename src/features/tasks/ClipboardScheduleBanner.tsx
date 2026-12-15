import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, ClipboardCheck, Repeat, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import {
  rememberHandledClipboard,
  type ClipboardScheduleDetection,
} from '../../core/clipboardSchedule';
import type { MeridiemMode, NlpParseResult } from '../../core/nlp';
import { DEFAULT_PM_THRESHOLD_HOUR, DEFAULT_SETTINGS_ID } from '../../core/types';
import { db, repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { SPRING_SNAPPY } from '../../ui/motion/presets';
import { QuickAddBatchSection, useBatchScheduleControls } from './QuickAddBatchPreview';
import { createTasksFromQuickAdd, showBatchCreatedToast } from './quickAddHelpers';
import { getTodayIso } from './taskDateUtils';

interface ClipboardCreateOptions {
  readonly dismissedChipIds: ReadonlySet<string>;
  readonly meridiemOverride: MeridiemMode;
  readonly slotOverrides: Readonly<Record<string, 'am' | 'pm'>>;
  readonly batchTitle: string;
}

function ClipboardPreviewChips({ parsed }: { readonly parsed: NlpParseResult }) {
  const repeatChip = parsed.chips.find((c) => c.kind === 'repeat');
  const isBatch = parsed.schedules.length >= 2;

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {!isBatch && (parsed.dueDate || parsed.dueTime) && (
        <span className="tabular-readout inline-flex items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-cobalt)]">
          <CalendarClock className="h-3 w-3" aria-hidden="true" />
          <span>{[parsed.dueDate, parsed.dueTime].filter(Boolean).join(' ')}</span>
        </span>
      )}
      {repeatChip && (
        <span className="inline-flex items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
          <Repeat className="h-3 w-3" aria-hidden="true" />
          <span>{repeatChip.label}</span>
        </span>
      )}
      {parsed.tagNames.map((tag) => (
        <span
          key={tag}
          className="rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
        >
          #{tag}
        </span>
      ))}
      {parsed.listName && (
        <span className="rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
          ~{parsed.listName}
        </span>
      )}
    </div>
  );
}

function ClipboardBannerCard({
  candidate,
  pmThresholdHour,
  onDismiss,
  onEdit,
  onCreate,
}: {
  readonly candidate: ClipboardScheduleDetection;
  readonly pmThresholdHour: number;
  readonly onDismiss: () => void;
  readonly onEdit: () => void;
  readonly onCreate: (opts: ClipboardCreateOptions) => void;
}) {
  const { t } = useI18n();
  const showToast = useAppStore((s) => s.showToast);
  const batch = useBatchScheduleControls(candidate.normalizedText, pmThresholdHour);

  const submitCreate = () => {
    if (batch.needsTitle && !batch.batchTitle.trim()) {
      batch.batchTitleRef.current?.focus();
      showToast({ message: t('quickAdd.toast.needTitle') });
      return;
    }
    onCreate({
      dismissedChipIds: batch.dismissedIds,
      meridiemOverride: batch.meridiemOverride,
      slotOverrides: batch.slotOverrides,
      batchTitle: batch.batchTitle,
    });
  };

  return (
    <m.aside
      key={candidate.fingerprint}
      role="region"
      aria-label={t('clipboard.bannerAria')}
      data-testid="clipboard-schedule-banner"
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.97 }}
      transition={SPRING_SNAPPY}
      style={{ boxShadow: 'var(--shadow-elevated)' }}
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[65] rounded-[var(--radius-md)] border border-[var(--accent-cobalt)]/35 bg-[var(--bg-elevated)] p-3.5 md:right-5 md:bottom-5 md:left-auto md:w-[380px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent-cobalt)]">
          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t(batch.isBatch ? 'clipboard.detectedBatch' : 'clipboard.detectedSingle')}</span>
        </div>
        <button
          type="button"
          data-testid="clipboard-banner-dismiss"
          aria-label={t('clipboard.dismissAria')}
          onClick={onDismiss}
          className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {batch.parsed.cleanTitle.trim() && (
        <p className="mt-1.5 line-clamp-2 text-[14px] leading-5 font-medium text-[var(--text-primary)]">
          {batch.parsed.cleanTitle}
        </p>
      )}

      <QuickAddBatchSection batch={batch} onSubmitTitleEnter={submitCreate} />

      <ClipboardPreviewChips parsed={batch.parsed} />

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          data-testid="clipboard-banner-edit"
          onClick={onEdit}
          className="rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          {t('clipboard.edit')}
        </button>
        <button
          type="button"
          data-testid="clipboard-banner-create"
          onClick={submitCreate}
          className="rounded-[var(--radius-xs)] bg-[var(--accent-cobalt)] px-3 py-1.5 text-[12px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-cobalt-hover)]"
        >
          {batch.isBatch
            ? t('clipboard.createBatch', { count: batch.parsed.schedules.length })
            : t('clipboard.createSingle')}
        </button>
      </div>
    </m.aside>
  );
}

/** Floating non-blocking confirmation card for detected clipboard schedules. */
export function ClipboardScheduleBanner({ isMobile }: { readonly isMobile: boolean }) {
  const candidate = useAppStore((s) => s.clipboardCandidate);
  const setClipboardCandidate = useAppStore((s) => s.setClipboardCandidate);
  const setQuickAddDraft = useAppStore((s) => s.setQuickAddDraft);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);
  const showToast = useAppStore((s) => s.showToast);

  const lists = useLiveQuery(() => repos.listLists(), [], []);
  const tags = useLiveQuery(() => repos.listTags(), [], []);
  const settings = useLiveQuery(() => db.settings.get(DEFAULT_SETTINGS_ID), [], undefined);
  const pmThresholdHour = settings?.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR;

  const handleDismiss = () => {
    if (candidate) rememberHandledClipboard(candidate.fingerprint);
    setClipboardCandidate(null);
  };

  const handleEdit = () => {
    if (!candidate) return;
    rememberHandledClipboard(candidate.fingerprint);
    setQuickAddDraft(candidate.normalizedText);
    setClipboardCandidate(null);
    if (isMobile) setQuickAddOpen(true);
  };

  const handleCreate = async (opts: ClipboardCreateOptions) => {
    if (!candidate) return;
    const state = useAppStore.getState();
    rememberHandledClipboard(candidate.fingerprint);
    setClipboardCandidate(null);

    const created = await createTasksFromQuickAdd({
      rawInput: candidate.normalizedText,
      dismissedChipIds: opts.dismissedChipIds,
      defaultListId: settings?.defaultListId ?? 'inbox',
      activeView: state.activeView,
      activeListId: state.activeListId,
      activeTagId: state.activeTagId,
      todayIso: getTodayIso(),
      existingLists: lists,
      existingTags: tags,
      firstSortOrder: null,
      pmThresholdHour,
      meridiemOverride: opts.meridiemOverride,
      slotMeridiemOverrides: opts.slotOverrides,
      fallbackTitle: opts.batchTitle,
    });
    showBatchCreatedToast(created, showToast, true);
  };

  return (
    <AnimatePresence>
      {candidate ? (
        <ClipboardBannerCard
          key={candidate.fingerprint}
          candidate={candidate}
          pmThresholdHour={pmThresholdHour}
          onDismiss={handleDismiss}
          onEdit={handleEdit}
          onCreate={(opts) => void handleCreate(opts)}
        />
      ) : null}
    </AnimatePresence>
  );
}
