import { Cloud, CloudOff, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import type { SyncStateSnapshot } from '../../sync/syncTypes';
import { formatSyncTimestamp, getSyncStatusLabel } from './settingsUtils';

function SyncStatusCard({ syncState }: { readonly syncState: SyncStateSnapshot }) {
  const { locale, t } = useI18n();
  const { status, user, lastSyncAt, pendingCount, lastError } = syncState;

  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status === 'offline' ? (
            <CloudOff className="h-5 w-5 text-[var(--status-warning)]" />
          ) : (
            <Cloud className="h-5 w-5 text-[var(--accent-cobalt)]" />
          )}
          <div>
            <div className="text-[14px] font-semibold text-[var(--text-primary)]">
              {user ? user.email : t('sync.notConnected')}
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              {t('sync.storageNotePrefix')}
              <code className="tabular-readout">Enaga/</code>
            </div>
          </div>
        </div>

        <span
          data-testid="sync-status-badge"
          className="tabular-readout shrink-0 rounded-[var(--radius-pill)] bg-[var(--accent-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-cobalt)]"
        >
          {getSyncStatusLabel(status, pendingCount, locale)}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3 text-[12px]">
        <div>
          <span className="text-[var(--text-muted)]">{t('sync.lastSyncAt')}</span>
          <div
            data-testid="sync-last-timestamp"
            className="tabular-readout mt-0.5 font-medium text-[var(--text-primary)]"
          >
            {formatSyncTimestamp(lastSyncAt, locale)}
          </div>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">{t('sync.pendingCount')}</span>
          <div
            data-testid="sync-pending-count"
            className="tabular-readout mt-0.5 font-medium text-[var(--text-primary)]"
          >
            {pendingCount}
          </div>
        </div>
      </div>

      {lastError ? (
        <div className="mt-3 rounded-[var(--radius-sm)] bg-[var(--priority-high-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]">
          {lastError}
        </div>
      ) : null}
    </div>
  );
}

function SyncLegalLinks() {
  const { t } = useI18n();

  return (
    <div className="flex items-center gap-3 text-[12px] text-[var(--text-muted)]">
      <a
        href="/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-[var(--text-primary)] hover:underline"
      >
        {t('sync.privacyPolicy')}
      </a>
      <span aria-hidden="true">·</span>
      <a
        href="/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-[var(--text-primary)] hover:underline"
      >
        {t('sync.termsOfService')}
      </a>
    </div>
  );
}

export function SyncSettingsPanel() {
  const { t } = useI18n();
  const syncState = useAppStore((state) => state.syncState);
  const showToast = useAppStore((state) => state.showToast);
  const [busy, setBusy] = useState(false);

  const { status, user } = syncState;
  const isAuthenticated = status !== 'unauthenticated' && user !== null;
  const needsAuth = status === 'unauthenticated' || status === 'auth_required';

  const handleSyncNow = async () => {
    setBusy(true);
    try {
      const result = await syncController.syncNow('manual');
      if (result.status === 'synced') showToast({ message: t('sync.toastCompleted') });
      else if (result.errorMessage) showToast({ message: result.errorMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await syncController.logout();
      showToast({ message: t('sync.toastDisconnected') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="sync-settings-panel" className="flex flex-col gap-4">
      <SyncStatusCard syncState={syncState} />

      <div className="flex flex-wrap items-center gap-2">
        {needsAuth ? (
          <button
            type="button"
            data-testid="sync-connect-btn"
            onClick={() => syncController.beginLogin()}
            className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-cobalt)] px-4 text-[13px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-cobalt-hover)]"
          >
            <LogIn className="h-4 w-4" />
            <span>
              {status === 'auth_required' ? t('sync.reconnectBtn') : t('sync.connectBtn')}
            </span>
          </button>
        ) : null}

        {isAuthenticated ? (
          <>
            <button
              type="button"
              data-testid="sync-now-btn"
              disabled={busy || status === 'syncing'}
              onClick={() => void handleSyncNow()}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-cobalt)] px-4 text-[13px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-cobalt-hover)] disabled:opacity-50"
            >
              <RefreshCw
                style={
                  status === 'syncing' ? { animation: 'spin 1200ms linear infinite' } : undefined
                }
                className="h-4 w-4"
              />
              <span>{status === 'syncing' ? t('sync.syncingBtn') : t('sync.syncNowBtn')}</span>
            </button>

            <button
              type="button"
              data-testid="sync-disconnect-btn"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] px-3.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--status-danger)] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <span>{t('sync.disconnectBtn')}</span>
            </button>
          </>
        ) : null}
      </div>

      <SyncLegalLinks />
    </div>
  );
}
