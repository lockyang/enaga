import { Cloud, CloudOff, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import type { SyncStateSnapshot } from '../../sync/syncTypes';
import { formatSyncTimestamp, getSyncStatusLabel } from './settingsUtils';

function SyncStatusCard({ syncState }: { readonly syncState: SyncStateSnapshot }) {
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
              {user ? user.email : '尚未连接 Google Drive'}
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              数据仅保存在您个人 Google Drive 专属文件夹{' '}
              <code className="tabular-readout">Enaga/</code>
            </div>
          </div>
        </div>

        <span
          data-testid="sync-status-badge"
          className="tabular-readout shrink-0 rounded-[var(--radius-pill)] bg-[var(--accent-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-cobalt)]"
        >
          {getSyncStatusLabel(status, pendingCount)}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-3 text-[12px]">
        <div>
          <span className="text-[var(--text-muted)]">最近同步时间</span>
          <div
            data-testid="sync-last-timestamp"
            className="tabular-readout mt-0.5 font-medium text-[var(--text-primary)]"
          >
            {formatSyncTimestamp(lastSyncAt)}
          </div>
        </div>
        <div>
          <span className="text-[var(--text-muted)]">待同步本地变更</span>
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
  return (
    <div className="flex items-center gap-3 text-[12px] text-[var(--text-muted)]">
      <a
        href="/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-[var(--text-primary)] hover:underline"
      >
        隐私权政策
      </a>
      <span aria-hidden="true">·</span>
      <a
        href="/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-[var(--text-primary)] hover:underline"
      >
        服务条款
      </a>
    </div>
  );
}

export function SyncSettingsPanel() {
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
      if (result.status === 'synced') showToast({ message: 'Google Drive 同步完成' });
      else if (result.errorMessage) showToast({ message: result.errorMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await syncController.logout();
      showToast({ message: '已断开 Google Drive 连接（本地数据已保留）' });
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
              {status === 'auth_required' ? '重新授权 Google Drive' : '连接 Google Drive'}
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
              <span>{status === 'syncing' ? '同步中…' : '立即同步'}</span>
            </button>

            <button
              type="button"
              data-testid="sync-disconnect-btn"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] px-3.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--status-danger)] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <span>断开连接</span>
            </button>
          </>
        ) : null}
      </div>

      <SyncLegalLinks />
    </div>
  );
}
