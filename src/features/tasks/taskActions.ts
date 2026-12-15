import { advanceRepeatingTask } from '../../core/repeat';
import type { TaskEntity } from '../../core/types';
import { db } from '../../db/singleton';
import { repos } from '../../db/singleton';
import { allocateWriteStamp } from '../../db/taskRepository';
import { t } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';

async function undoRepeatCompletion(originalTask: TaskEntity, spawnedTaskId: string | null) {
  await db.transaction('rw', [db.tasks, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, () => Date.now());
    const current = await db.tasks.get(originalTask.id);
    if (current) {
      await db.tasks.put({
        ...current,
        status: 'active',
        completedAt: null,
        updatedAt: stamp.ts,
        fieldClock: { ...current.fieldClock, status: stamp, completedAt: stamp },
      });
    }
    if (spawnedTaskId) {
      await db.tasks.delete(spawnedTaskId);
    }
  });
  syncController.notifyLocalChange();
}

export async function completeTaskWithRepeatAndUndo(task: TaskEntity): Promise<void> {
  if (task.status === 'completed') {
    await repos.toggleTaskComplete(task.id, false);
    syncController.notifyLocalChange();
    return;
  }

  if (task.repeatRule) {
    let spawnedId: string | null = null;
    await db.transaction('rw', [db.tasks, db.syncMeta], async () => {
      const stamp = await allocateWriteStamp(db, () => Date.now());
      const { completedTask, nextTask } = advanceRepeatingTask(
        task,
        Date.now(),
        stamp.deviceId,
        stamp.ts,
      );
      await db.tasks.put(completedTask);
      if (nextTask) {
        spawnedId = nextTask.id;
        await db.tasks.put(nextTask);
      }
    });
    syncController.notifyLocalChange();
    useAppStore.getState().showToast({
      message: spawnedId
        ? t('tasks.toast.completedWithNext', { title: task.title })
        : t('tasks.toast.completed', { title: task.title }),
      undoLabel: t('tasks.toast.undo'),
      onUndo: () => {
        void undoRepeatCompletion(task, spawnedId);
      },
    });
    return;
  }

  await repos.toggleTaskComplete(task.id, true);
  syncController.notifyLocalChange();
  useAppStore.getState().showToast({
    message: t('tasks.toast.completed', { title: task.title }),
    undoLabel: t('tasks.toast.undo'),
    onUndo: () => {
      void repos.toggleTaskComplete(task.id, false).then(() => {
        syncController.notifyLocalChange();
      });
    },
  });
}

export async function softDeleteTaskWithUndo(task: TaskEntity): Promise<void> {
  await repos.softDeleteTask(task.id);
  const store = useAppStore.getState();
  if (store.selectedTaskId === task.id) {
    store.setSelectedTaskId(null);
  }
  syncController.notifyLocalChange();
  store.showToast({
    message: t('tasks.toast.movedToTrash', { title: task.title }),
    undoLabel: t('tasks.toast.undo'),
    onUndo: () => {
      void repos.restoreTask(task.id).then(() => {
        syncController.notifyLocalChange();
      });
    },
  });
}

export async function rescheduleTaskDate(taskId: string, dueDate: string | null): Promise<void> {
  await repos.updateTask(taskId, { dueDate });
  syncController.notifyLocalChange();
}

async function applyBatchDueDates(
  entries: ReadonlyArray<{ id: string; dueDate: string | null }>,
): Promise<void> {
  if (entries.length === 0) return;
  await db.transaction('rw', [db.tasks, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, () => Date.now());
    const ids = entries.map((e) => e.id);
    const existingList = await db.tasks.bulkGet(ids);
    const updates: TaskEntity[] = [];
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const current = existingList[i];
      if (!entry || !current) continue;
      updates.push({
        ...current,
        dueDate: entry.dueDate,
        updatedAt: stamp.ts,
        fieldClock: { ...current.fieldClock, dueDate: stamp },
      });
    }
    if (updates.length > 0) {
      await db.tasks.bulkPut(updates);
    }
  });
  syncController.notifyLocalChange();
}

export async function postponeOverdueToToday(
  overdueTasks: readonly TaskEntity[],
  todayIso: string,
): Promise<void> {
  if (overdueTasks.length === 0) return;
  const previousSnapshots = overdueTasks.map((t) => ({ id: t.id, dueDate: t.dueDate }));
  await applyBatchDueDates(overdueTasks.map((t) => ({ id: t.id, dueDate: todayIso })));
  useAppStore.getState().showToast({
    message: t('tasks.toast.postponedOverdue', { count: overdueTasks.length }),
    undoLabel: t('tasks.toast.undo'),
    onUndo: () => {
      void applyBatchDueDates(previousSnapshots);
    },
  });
}
