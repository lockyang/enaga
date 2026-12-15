import { RefreshCw } from 'lucide-react';
import { useI18n } from '../../i18n';
import { PULL_TRIGGER_PX } from './pullToSyncLogic';

interface PullToSyncIndicatorProps {
  readonly pullDistance: number;
  readonly isPulling: boolean;
  readonly isReady: boolean;
  readonly isSyncing: boolean;
}

/** Collapsible pull-to-sync header strip rendered at the top of mobile task scroll views. */
export function PullToSyncIndicator({
  pullDistance,
  isPulling,
  isReady,
  isSyncing,
}: PullToSyncIndicatorProps) {
  const { t } = useI18n();
  const visible = isSyncing || pullDistance > 4;
  const height = isSyncing ? 40 : Math.min(56, Math.round(pullDistance));
  const rotationDeg = Math.min(240, Math.round((pullDistance / PULL_TRIGGER_PX) * 180));
  const label = isSyncing
    ? t('gesture.pullSyncing')
    : isReady
      ? t('gesture.pullReady')
      : t('gesture.pullIdle');

  return (
    <div
      data-testid="pull-to-sync-indicator"
      aria-hidden={!visible}
      style={{
        height: visible ? `${height}px` : '0px',
        transition: isPulling ? 'none' : 'height 180ms var(--ease-standard), opacity 160ms ease',
      }}
      className={`flex items-center justify-center gap-2 overflow-hidden text-[12px] font-medium text-[var(--text-secondary)] ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <RefreshCw
        aria-hidden="true"
        style={
          isSyncing
            ? { animation: 'spin 900ms linear infinite' }
            : { transform: `rotate(${rotationDeg}deg)` }
        }
        className={`h-3.5 w-3.5 ${
          isReady || isSyncing ? 'text-[var(--accent-cobalt)]' : 'text-[var(--text-muted)]'
        }`}
      />
      <span>{label}</span>
    </div>
  );
}
