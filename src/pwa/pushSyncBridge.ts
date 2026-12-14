import { buildUpcomingReminders } from '../core/reminders';
import { db, repos } from '../db/singleton';
import { useAppStore } from '../state/appStore';
import { syncController } from '../sync/syncRuntime';
import { hasActivePushSetup, syncUpcomingRemindersToServer } from './pushClient';

const SYNC_DEBOUNCE_MS = 1200;
const HORIZON_DAYS = 14;

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastSyncedFingerprint: string | null = null;

async function runPushReminderSync(): Promise<void> {
  if (typeof window === 'undefined' || !hasActivePushSetup()) {
    lastSyncedFingerprint = null;
    return;
  }
  try {
    const [tasks, settings] = await Promise.all([db.tasks.toArray(), repos.getSettings()]);
    const reminders = buildUpcomingReminders(tasks, Date.now(), HORIZON_DAYS);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const quietHours = {
      enabled: settings.quietHoursEnabled ?? false,
      start: settings.quietHoursStart ?? '23:00',
      end: settings.quietHoursEnd ?? '08:00',
    };
    const { syncState } = useAppStore.getState();
    const authenticated = syncState.status !== 'unauthenticated' && syncState.user !== null;
    const fingerprint = JSON.stringify({ reminders, timeZone, quietHours, authenticated });
    if (fingerprint === lastSyncedFingerprint) {
      return;
    }
    await syncUpcomingRemindersToServer({ reminders, timeZone, quietHours }, authenticated);
    lastSyncedFingerprint = fingerprint;
  } catch {
    lastSyncedFingerprint = null;
    // Background reminder sync is best-effort; ignore offline or transient failures.
  }
}

/**
 * Schedules a debounced upload of the next 14 days of task reminders to the push scheduler.
 */
export function triggerPushReminderSync(): void {
  if (typeof window === 'undefined' || !hasActivePushSetup()) {
    return;
  }
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runPushReminderSync();
  }, SYNC_DEBOUNCE_MS);
}

/**
 * Starts the background bridge listening to cloud sync completions and local task mutations.
 */
export function startPushReminderBridge(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let prevStatus = syncController.getState().status;
  let prevLastSyncAt = syncController.getState().lastSyncAt;

  const unsubscribeSync = syncController.subscribe((snapshot) => {
    const syncCompleted =
      snapshot.status === 'synced' &&
      (prevStatus !== 'synced' || snapshot.lastSyncAt !== prevLastSyncAt);
    prevStatus = snapshot.status;
    prevLastSyncAt = snapshot.lastSyncAt;
    if (syncCompleted) {
      triggerPushReminderSync();
    }
  });

  const onTaskMutated = (): void => {
    triggerPushReminderSync();
  };

  db.tasks.hook('creating', onTaskMutated);
  db.tasks.hook('updating', onTaskMutated);
  db.tasks.hook('deleting', onTaskMutated);

  triggerPushReminderSync();

  return () => {
    unsubscribeSync();
    db.tasks.hook('creating').unsubscribe(onTaskMutated);
    db.tasks.hook('updating').unsubscribe(onTaskMutated);
    db.tasks.hook('deleting').unsubscribe(onTaskMutated);
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };
}
