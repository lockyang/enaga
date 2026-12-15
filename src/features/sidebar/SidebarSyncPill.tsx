import { AlertCircle, CheckCircle2, Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { useI18n, type TranslationKey } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import type { SyncStatus } from '../../sync/syncTypes';

interface SidebarSyncPillProps {
  readonly onOpenSettings: () => void;
}

function getStatusText(
  status: SyncStatus,
  email: string | undefined,
  t: (key: TranslationKey) => string,
): string {
  if (email) return email;
  if (status === 'auth_required') return t('app.reconnectDrive');
  return t('app.connectDrive');
}

function renderStatusIcon(status: SyncStatus) {
  switch (status) {
    case 'syncing':
      return (
        <RefreshCw
          data-testid="sync-spinner"
          style={{ animation: 'spin 1200ms linear infinite' }}
          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]"
        />
      );
    case 'synced':
      return (
        <CheckCircle2 className="enaga-sync-check-pop h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
      );
    case 'offline':
      return <CloudOff className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />;
    case 'auth_required':
    case 'error':
      return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />;
    default:
      return <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />;
  }
}

export function SidebarSyncPill({ onOpenSettings }: SidebarSyncPillProps) {
  const { t } = useI18n();
  const syncState = useAppStore((state) => state.syncState);
  const { status, user, pendingCount } = syncState;
  const isUnauth = status === 'unauthenticated' || status === 'auth_required';

  const handlePillClick = () => {
    if (isUnauth && !user) {
      syncController.beginLogin();
      return;
    }
    onOpenSettings();
  };

  const handleManualSync = () => {
    if (isUnauth) {
      syncController.beginLogin();
      return;
    }
    void syncController.syncNow('manual');
  };

  return (
    <div
      data-testid="sidebar-sync-pill"
      data-sync-status={status}
      className="mb-3 flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
    >
      <button
        type="button"
        onClick={handlePillClick}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
        title={user?.email ?? t('app.connectDriveSync')}
      >
        {renderStatusIcon(status)}
        <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--text-primary)]">
          {getStatusText(status, user?.email, t)}
        </span>
      </button>

      {pendingCount > 0 ? (
        <span
          title={t('app.pendingChangesTitle', { count: pendingCount })}
          className="tabular-readout rounded-[var(--radius-pill)] bg-[var(--accent-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-cobalt)]"
        >
          {pendingCount}
        </span>
      ) : null}

      <button
        type="button"
        data-testid="sidebar-sync-btn"
        aria-label={t('app.syncNow')}
        title={t('app.syncNow')}
        disabled={status === 'syncing'}
        onClick={handleManualSync}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
      >
        <RefreshCw
          style={status === 'syncing' ? { animation: 'spin 1200ms linear infinite' } : undefined}
          className="h-3.5 w-3.5"
        />
      </button>
    </div>
  );
}
