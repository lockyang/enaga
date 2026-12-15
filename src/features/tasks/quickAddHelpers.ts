import type { RefObject } from 'react';
import { generateKeyBetween, generateNKeysBetween } from '../../core/fractionalIndex';
import { parseQuickAddInput, type MeridiemMode } from '../../core/nlp';
import { INBOX_LIST_ID, type ListEntity, type TagEntity, type TaskEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import type { SmartViewType } from '../../db/repositories';
import { t } from '../../i18n';
import { syncController } from '../../sync/syncRuntime';
import { DEFAULT_PRESET_COLOR } from '../../ui/palette';

export interface CreateQuickAddParams {
  rawInput: string;
  dismissedChipIds: ReadonlySet<string>;
  defaultListId: string;
  activeView: SmartViewType;
  activeListId: string | null;
  activeTagId: string | null;
  todayIso: string;
  existingLists: readonly ListEntity[];
  existingTags: readonly TagEntity[];
  firstSortOrder: string | null;
  pmThresholdHour?: number | undefined;
  meridiemOverride?: MeridiemMode | undefined;
  slotMeridiemOverrides?: Readonly<Record<string, 'am' | 'pm'>> | undefined;
  fallbackTitle?: string | undefined;
}

export interface QuickAddSuggestions {
  mode: 'tag' | 'list';
  items: ReadonlyArray<{ id: string; name: string; color: string }>;
}

async function resolveListId(
  listName: string | null,
  activeListId: string | null,
  activeView: SmartViewType,
  defaultListId: string,
  existingLists: readonly ListEntity[],
): Promise<string> {
  if (!listName) {
    if (activeListId) return activeListId;
    return activeView === 'inbox' ? INBOX_LIST_ID : defaultListId;
  }
  const normalized = listName.trim().toLowerCase();
  if (normalized === 'inbox' || normalized === '收集箱') {
    return INBOX_LIST_ID;
  }
  const found = existingLists.find(
    (l) => l.deletedAt === null && l.name.trim().toLowerCase() === normalized,
  );
  if (found) return found.id;
  const created = await repos.createList({
    name: listName.trim(),
    color: DEFAULT_PRESET_COLOR.light,
  });
  return created.id;
}

async function resolveTagIds(
  tagNames: readonly string[],
  activeTagId: string | null,
  existingTags: readonly TagEntity[],
): Promise<string[]> {
  const result = new Set<string>(activeTagId ? [activeTagId] : []);
  for (const rawName of tagNames) {
    const trimmed = rawName.trim();
    if (!trimmed) continue;
    const normalized = trimmed.toLowerCase();
    const found = existingTags.find(
      (t) => t.deletedAt === null && t.name.trim().toLowerCase() === normalized,
    );
    if (found) {
      result.add(found.id);
    } else {
      const created = await repos.createTag({
        name: trimmed,
        color: DEFAULT_PRESET_COLOR.light,
      });
      result.add(created.id);
    }
  }
  return [...result];
}

export async function createTasksFromQuickAdd(params: CreateQuickAddParams): Promise<TaskEntity[]> {
  const trimmedRaw = params.rawInput.trim();
  if (!trimmedRaw) return [];

  const parsed = parseQuickAddInput(trimmedRaw, {
    dismissedChipIds: params.dismissedChipIds,
    pmThresholdHour: params.pmThresholdHour,
    meridiemOverride: params.meridiemOverride,
    slotMeridiemOverrides: params.slotMeridiemOverrides,
  });

  const isBatch = parsed.schedules.length >= 2;
  const batchTitle = parsed.cleanTitle.trim() || params.fallbackTitle?.trim() || '';
  if (isBatch && !batchTitle) {
    return [];
  }

  const [listId, tags] = await Promise.all([
    resolveListId(
      parsed.listName,
      params.activeListId,
      params.activeView,
      params.defaultListId,
      params.existingLists,
    ),
    resolveTagIds(parsed.tagNames, params.activeTagId, params.existingTags),
  ]);

  if (isBatch) {
    const sortOrders = generateNKeysBetween(null, params.firstSortOrder, parsed.schedules.length);
    const createdTasks: TaskEntity[] = [];
    for (let i = 0; i < parsed.schedules.length; i += 1) {
      const slot = parsed.schedules[i];
      if (!slot) continue;
      const created = await repos.createTask({
        title: batchTitle,
        listId,
        priority: parsed.priority ?? 0,
        dueDate: slot.dueDate,
        dueTime: slot.dueTime,
        isAllDay: slot.isAllDay,
        repeatRule: null,
        tags,
        sortOrder: sortOrders[i] ?? generateKeyBetween(null, params.firstSortOrder),
      });
      createdTasks.push(created);
    }
    syncController.notifyLocalChange();
    return createdTasks;
  }

  const title = parsed.cleanTitle || trimmedRaw;
  const dueDate = parsed.dueDate ?? (params.activeView === 'today' ? params.todayIso : null);
  const created = await repos.createTask({
    title,
    listId,
    priority: parsed.priority ?? 0,
    dueDate,
    dueTime: parsed.dueTime,
    isAllDay: parsed.isAllDay,
    repeatRule: parsed.repeatRule,
    tags,
    sortOrder: generateKeyBetween(null, params.firstSortOrder),
  });
  syncController.notifyLocalChange();
  return [created];
}

export async function createTaskFromQuickAdd(
  params: CreateQuickAddParams,
): Promise<TaskEntity | null> {
  const created = await createTasksFromQuickAdd(params);
  return created[0] ?? null;
}

export async function softDeleteTasksWithSync(taskIds: readonly string[]): Promise<void> {
  if (taskIds.length === 0) return;
  await Promise.all(taskIds.map((id) => repos.softDeleteTask(id)));
  syncController.notifyLocalChange();
}

export function showBatchCreatedToast(
  created: readonly TaskEntity[],
  showToast: (toast: { message: string; undoLabel?: string; onUndo?: () => void }) => void,
  fromClipboard = false,
): void {
  if (created.length === 0) return;
  const ids = created.map((t) => t.id);
  const title = created[0]?.title ?? '';
  if (created.length >= 2) {
    showToast({
      message: t(
        fromClipboard ? 'quickAdd.toast.batchFromClipboard' : 'quickAdd.toast.batchCreated',
        { count: created.length, title },
      ),
      undoLabel: t('tasks.toast.undo'),
      onUndo: () => void softDeleteTasksWithSync(ids),
    });
    return;
  }
  if (fromClipboard) {
    showToast({
      message: t('quickAdd.toast.singleFromClipboard', { title }),
      undoLabel: t('tasks.toast.undo'),
      onUndo: () => void softDeleteTasksWithSync(ids),
    });
  }
}

export async function executeQuickAddSubmission(params: {
  rawInput: string;
  batch: {
    dismissedIds: ReadonlySet<string>;
    meridiemOverride: MeridiemMode;
    slotOverrides: Readonly<Record<string, 'am' | 'pm'>>;
    batchTitle: string;
    needsTitle: boolean;
    batchTitleRef: RefObject<HTMLInputElement | null>;
    resetAll: () => void;
  };
  defaultListId: string;
  activeView: SmartViewType;
  activeListId: string | null;
  activeTagId: string | null;
  todayIso: string;
  existingLists: readonly ListEntity[];
  existingTags: readonly TagEntity[];
  firstSortOrder: string | null;
  pmThresholdHour: number;
  showToast: (toast: { message: string; undoLabel?: string; onUndo?: () => void }) => void;
  onBeforeCreate: () => void;
}): Promise<void> {
  if (!params.rawInput.trim()) return;
  if (params.batch.needsTitle && !params.batch.batchTitle.trim()) {
    params.batch.batchTitleRef.current?.focus();
    params.showToast({ message: t('quickAdd.toast.needTitle') });
    return;
  }
  const opts = {
    dismissedChipIds: new Set(params.batch.dismissedIds),
    meridiemOverride: params.batch.meridiemOverride,
    slotMeridiemOverrides: { ...params.batch.slotOverrides },
    fallbackTitle: params.batch.batchTitle,
  };
  params.onBeforeCreate();
  const created = await createTasksFromQuickAdd({
    rawInput: params.rawInput,
    defaultListId: params.defaultListId,
    activeView: params.activeView,
    activeListId: params.activeListId,
    activeTagId: params.activeTagId,
    todayIso: params.todayIso,
    existingLists: params.existingLists,
    existingTags: params.existingTags,
    firstSortOrder: params.firstSortOrder,
    pmThresholdHour: params.pmThresholdHour,
    ...opts,
  });
  if (created.length >= 2) showBatchCreatedToast(created, params.showToast);
}

export function getQuickAddSuggestions(
  rawInput: string,
  lists: readonly ListEntity[],
  tags: readonly TagEntity[],
): QuickAddSuggestions | null {
  const tagMatch = /(?:^|\s)#([^\s#~!]*)$/.exec(rawInput);
  if (tagMatch) {
    const query = (tagMatch[1] ?? '').toLowerCase();
    const items = tags
      .filter((t) => t.deletedAt === null && t.name.toLowerCase().includes(query))
      .slice(0, 6);
    return items.length > 0 ? { mode: 'tag', items } : null;
  }

  const listMatch = /(?:^|\s)~([^\s#~!]*)$/.exec(rawInput);
  if (listMatch) {
    const query = (listMatch[1] ?? '').toLowerCase();
    const items = lists
      .filter((l) => l.deletedAt === null && !l.archived && l.name.toLowerCase().includes(query))
      .slice(0, 6);
    return items.length > 0 ? { mode: 'list', items } : null;
  }
  return null;
}

export function applyQuickAddSuggestion(
  rawInput: string,
  mode: 'tag' | 'list',
  name: string,
): string {
  const prefix = mode === 'tag' ? '#' : '~';
  const regex = mode === 'tag' ? /#[^\s#~!]*$/ : /~[^\s#~!]*$/;
  return `${rawInput.replace(regex, `${prefix}${name}`)} `;
}
