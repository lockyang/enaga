import { t } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';

export const PULL_TRIGGER_PX = 56;
export const PULL_MAX_PX = 84;
export const PULL_EDGE_GUARD_PX = 24;

/** Computes rubber-banded pull distance capped asymptotically below PULL_MAX_PX. */
export function computePullDistance(rawDy: number): number {
  if (!Number.isFinite(rawDy) || rawDy <= 0) return 0;
  return PULL_MAX_PX * (1 - Math.exp(-rawDy / 140));
}

/** Triggers manual sync when connected or prompts the user to configure Drive sync. */
export async function triggerPullToSync(): Promise<void> {
  const { status, user } = syncController.getState();
  if ((status === 'unauthenticated' || status === 'auth_required') && !user) {
    useAppStore.getState().showToast({
      message: t('gesture.pullNoDriveToast'),
    });
    return;
  }
  await syncController.syncNow('manual');
}
