import { t, type ResolvedLocale } from '../../i18n';
import type { SyncStatus } from '../../sync/syncTypes';

export function formatSyncTimestamp(ts: number | null, locale?: ResolvedLocale): string {
  if (ts === null) return t('sync.neverSynced', undefined, locale);
  const date = new Date(ts);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

export function formatConflictTimestamp(ts: number): string {
  const date = new Date(ts);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}`;
}

export function getSyncStatusLabel(
  status: SyncStatus,
  pendingCount: number,
  locale?: ResolvedLocale,
): string {
  switch (status) {
    case 'unauthenticated':
      return t('sync.status.unauthenticated', undefined, locale);
    case 'idle':
      return pendingCount > 0
        ? t('sync.status.pending', { count: pendingCount }, locale)
        : t('sync.status.ready', undefined, locale);
    case 'syncing':
      return t('sync.status.syncing', undefined, locale);
    case 'synced':
      return pendingCount > 0
        ? t('sync.status.pending', { count: pendingCount }, locale)
        : t('sync.status.synced', undefined, locale);
    case 'offline':
      return pendingCount > 0
        ? t('sync.status.offlinePending', { count: pendingCount }, locale)
        : t('sync.status.offline', undefined, locale);
    case 'auth_required':
      return t('sync.status.authRequired', undefined, locale);
    case 'error':
      return t('sync.status.error', undefined, locale);
  }
}

export function downloadJsonFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
