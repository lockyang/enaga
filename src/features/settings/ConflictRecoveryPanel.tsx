import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Check, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { ConflictRecordEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { formatConflictTimestamp } from './settingsUtils';

function ConflictCard({
  record,
  busy,
  onRestoreDiscarded,
  onKeepCurrent,
}: {
  readonly record: ConflictRecordEntity;
  readonly busy: boolean;
  readonly onRestoreDiscarded: (record: ConflictRecordEntity) => void;
  readonly onKeepCurrent: (record: ConflictRecordEntity) => void;
}) {
  const { t } = useI18n();

  return (
    <article
      data-testid={`conflict-record-${record.id}`}
      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
            {record.taskTitle || t('conflicts.untitledTask')}
          </h4>
          <p className="tabular-readout mt-0.5 text-[11px] text-[var(--text-muted)]">
            {t('conflicts.detectedMeta', {
              time: formatConflictTimestamp(record.detectedAt),
              deviceId: record.sourceDeviceId.slice(0, 8),
            })}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-[var(--radius-pill)] px-2 py-0.5 text-[10px] font-medium ${
            record.resolved
              ? 'bg-[var(--bg-hover)] text-[var(--text-muted)]'
              : 'bg-[var(--priority-high-bg)] text-[var(--status-danger)]'
          }`}
        >
          {record.resolved ? t('conflicts.resolved') : t('conflicts.pending')}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5">
          <div className="mb-1 text-[11px] font-medium text-[var(--status-success)]">
            {t('conflicts.keptLabel')}
          </div>
          <pre className="enaga-scrollbar max-h-32 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[12px] text-[var(--text-primary)]">
            {record.keptValue || t('conflicts.emptyNotes')}
          </pre>
        </div>

        <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5">
          <div className="mb-1 text-[11px] font-medium text-[var(--status-warning)]">
            {t('conflicts.discardedLabel')}
          </div>
          <pre className="enaga-scrollbar max-h-32 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[12px] text-[var(--text-primary)]">
            {record.discardedValue || t('conflicts.emptyNotes')}
          </pre>
        </div>
      </div>

      {!record.resolved ? (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            data-testid={`conflict-ignore-${record.id}`}
            disabled={busy}
            onClick={() => onKeepCurrent(record)}
            className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{t('conflicts.keepCurrentBtn')}</span>
          </button>
          <button
            type="button"
            data-testid={`conflict-restore-${record.id}`}
            disabled={busy}
            onClick={() => onRestoreDiscarded(record)}
            className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-cobalt)] px-2.5 text-[12px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-cobalt-hover)] disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('conflicts.restoreOldBtn')}</span>
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function ConflictRecoveryPanel() {
  const { t } = useI18n();
  const showToast = useAppStore((state) => state.showToast);
  const records = useLiveQuery(() => repos.listConflicts(false), [], []);
  const [busyId, setBusyId] = useState<string | null>(null);

  const unresolved = records.filter((item) => !item.resolved);
  const resolved = records.filter((item) => item.resolved);

  const handleRestoreDiscarded = async (record: ConflictRecordEntity) => {
    setBusyId(record.id);
    try {
      const existingTask = await repos.getTask(record.taskId);
      if (existingTask) {
        await repos.updateTask(record.taskId, { content: record.discardedValue });
      }
      await repos.resolveConflict(record.id);
      syncController.notifyLocalChange();
      showToast({ message: t('conflicts.restoredToast', { title: record.taskTitle }) });
    } finally {
      setBusyId(null);
    }
  };

  const handleKeepCurrent = async (record: ConflictRecordEntity) => {
    setBusyId(record.id);
    try {
      await repos.resolveConflict(record.id);
      showToast({ message: t('conflicts.keptToast') });
    } finally {
      setBusyId(null);
    }
  };

  if (records.length === 0) {
    return (
      <div
        data-testid="conflict-recovery-panel"
        className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-10 text-center"
      >
        <Check className="h-6 w-6 text-[var(--status-success)]" />
        <p className="mt-2 text-[13px] font-medium text-[var(--text-primary)]">
          {t('conflicts.emptyTitle')}
        </p>
        <p className="mt-1 text-[12px] text-[var(--text-muted)]">{t('conflicts.emptyDesc')}</p>
      </div>
    );
  }

  return (
    <div data-testid="conflict-recovery-panel" className="flex flex-col gap-3">
      {unresolved.length > 0 ? (
        <div className="flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--priority-medium-bg)] px-3 py-2 text-[12px] text-[var(--status-warning)]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {t('conflicts.bannerPrefix')}
            <span className="tabular-readout font-semibold">{unresolved.length}</span>
            {t('conflicts.bannerSuffix')}
          </span>
        </div>
      ) : null}

      {unresolved.map((record) => (
        <ConflictCard
          key={record.id}
          record={record}
          busy={busyId === record.id}
          onRestoreDiscarded={(r) => void handleRestoreDiscarded(r)}
          onKeepCurrent={(r) => void handleKeepCurrent(r)}
        />
      ))}

      {resolved.map((record) => (
        <ConflictCard
          key={record.id}
          record={record}
          busy={busyId === record.id}
          onRestoreDiscarded={(r) => void handleRestoreDiscarded(r)}
          onKeepCurrent={(r) => void handleKeepCurrent(r)}
        />
      ))}
    </div>
  );
}
