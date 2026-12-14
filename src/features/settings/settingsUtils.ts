import type { SyncStatus } from '../../sync/syncTypes';

export function formatSyncTimestamp(ts: number | null): string {
  if (ts === null) return '从未同步';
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

export function getSyncStatusLabel(status: SyncStatus, pendingCount: number): string {
  switch (status) {
    case 'unauthenticated':
      return '未连接';
    case 'idle':
      return pendingCount > 0 ? `待同步 ${pendingCount} 条` : '就绪';
    case 'syncing':
      return '同步中';
    case 'synced':
      return pendingCount > 0 ? `待同步 ${pendingCount} 条` : '已同步';
    case 'offline':
      return pendingCount > 0 ? `离线待传 ${pendingCount} 条` : '离线模式';
    case 'auth_required':
      return '需要重新授权';
    case 'error':
      return '同步异常';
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
