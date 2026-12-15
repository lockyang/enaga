import type { LanguagePreference } from '../i18n/types';

export type DeviceId = string;

export const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const ARCHIVE_AFTER_MS = 90 * 24 * 60 * 60 * 1000;
export const INBOX_LIST_ID = 'inbox';
export const DEFAULT_SETTINGS_ID = 'singleton';
export const DEFAULT_PM_THRESHOLD_HOUR = 7;

export interface FieldStamp {
  /** Monotonic logical timestamp: max(Date.now(), lastLogicalClock + 1) */
  ts: number;
  /** Deterministic tie-breaker on same-millisecond concurrent edits */
  deviceId: DeviceId;
}

export type FieldClock<K extends string = string> = Partial<Record<K, FieldStamp | undefined>>;

export interface BaseEntity<K extends string = string> {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Soft-delete timestamp (Tombstone); null means active; GC after 30 days */
  deletedAt: number | null;
  /** Timestamp when restored from Trash to resolve delete vs restore */
  restoredAt: number | null;
  fieldClock: FieldClock<K>;
}

export type Priority = 0 | 1 | 2 | 3; // 0: none, 1: low, 2: medium, 3: high
export type TaskStatus = 'active' | 'completed';

export type SubtaskSyncField = 'title' | 'completed' | 'sortOrder';

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
  sortOrder: string;
  updatedAt: number;
  deletedAt: number | null;
  restoredAt?: number | null | undefined;
  fieldClock: FieldClock<SubtaskSyncField>;
}

export type RepeatCalendar = 'SOLAR' | 'LUNAR';

export interface RepeatRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  /** Calendar system; defaults to 'SOLAR' when omitted */
  calendar?: RepeatCalendar | undefined;
  /** 0 (Sunday) - 6 (Saturday) */
  byWeekday?: number[] | undefined;
  /** 1-31 or -1 for last day of month */
  byMonthDay?: number | undefined;
  /** 1-12 for lunar yearly repeat rules */
  lunarMonth?: number | undefined;
  /** 1-30 or -1 for last day of lunar month */
  lunarDay?: number | undefined;
  /** Whether the anchored lunar month is a leap month */
  lunarIsLeapMonth?: boolean | undefined;
  anchor: 'SCHEDULE' | 'COMPLETION';
  endDate?: string | null | undefined;
  maxCount?: number | null | undefined;
  completedCount?: number | undefined;
}

export type TaskSyncField =
  | 'listId'
  | 'title'
  | 'content'
  | 'status'
  | 'completedAt'
  | 'priority'
  | 'startDate'
  | 'dueDate'
  | 'dueTime'
  | 'isAllDay'
  | 'timeZone'
  | 'repeatRule'
  | 'tags'
  | 'reminders'
  | 'sortOrder'
  | 'isPinned';

export interface TaskEntity extends BaseEntity<TaskSyncField> {
  listId: string;
  title: string;
  content: string;
  status: TaskStatus;
  completedAt: number | null;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  dueTime: string | null;
  isAllDay: boolean;
  timeZone: string;
  repeatRule: RepeatRule | null;
  tags: string[];
  reminders?: number[] | undefined;
  subtasks: SubtaskItem[];
  sortOrder: string;
  isPinned: boolean;
}

export type ListSyncField =
  | 'name'
  | 'folderId'
  | 'color'
  | 'icon'
  | 'sortOrder'
  | 'sortBy'
  | 'archived';

export interface ListEntity extends BaseEntity<ListSyncField> {
  name: string;
  folderId: string | null;
  color: string;
  icon: string;
  sortOrder: string;
  sortBy: 'manual' | 'dueDate' | 'priority' | 'title';
  archived: boolean;
}

export type FolderSyncField = 'name' | 'sortOrder' | 'collapsed';

export interface FolderEntity extends BaseEntity<FolderSyncField> {
  name: string;
  sortOrder: string;
  collapsed: boolean;
}

export type TagSyncField = 'name' | 'color' | 'sortOrder';

export interface TagEntity extends BaseEntity<TagSyncField> {
  name: string;
  color: string;
  sortOrder: string;
}

export type UserSettingsSyncField =
  | 'theme'
  | 'language'
  | 'weekStart'
  | 'defaultListId'
  | 'showOverdueInToday'
  | 'enableSwipeGestures'
  | 'enableClipboardDetection'
  | 'pmThresholdHour'
  | 'pomodoroWorkMinutes'
  | 'pomodoroBreakMinutes'
  | 'defaultReminderOffsets'
  | 'quietHoursEnabled'
  | 'quietHoursStart'
  | 'quietHoursEnd'
  | 'showLunarCalendar';

export interface UserSettingsEntity extends BaseEntity<UserSettingsSyncField> {
  id: 'singleton';
  theme: 'system' | 'light' | 'dark';
  language?: LanguagePreference | undefined;
  weekStart: 0 | 1;
  defaultListId: string;
  showOverdueInToday: boolean;
  enableSwipeGestures: boolean;
  enableClipboardDetection?: boolean | undefined;
  pmThresholdHour?: number | undefined;
  pomodoroWorkMinutes: number;
  pomodoroBreakMinutes: number;
  defaultReminderOffsets?: number[] | undefined;
  quietHoursEnabled?: boolean | undefined;
  quietHoursStart?: string | undefined;
  quietHoursEnd?: string | undefined;
  showLunarCalendar?: boolean | undefined;
}

export type PomodoroSessionSyncField =
  | 'taskId'
  | 'startedAt'
  | 'endedAt'
  | 'durationSec'
  | 'mode'
  | 'completed'
  | 'note';

export interface PomodoroSessionEntity extends BaseEntity<PomodoroSessionSyncField> {
  taskId: string | null;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  mode: 'countdown' | 'stopwatch';
  completed: boolean;
  note: string;
}

export type HabitSyncField =
  | 'name'
  | 'icon'
  | 'color'
  | 'frequency'
  | 'targetDays'
  | 'targetCountPerWeek'
  | 'sortOrder'
  | 'archived';

export interface HabitEntity extends BaseEntity<HabitSyncField> {
  name: string;
  icon: string;
  color: string;
  frequency: 'daily' | 'weekly_days' | 'weekly_count';
  targetDays: number[];
  targetCountPerWeek: number;
  sortOrder: string;
  archived: boolean;
}

export type HabitLogSyncField = 'habitId' | 'date' | 'status' | 'note';

export interface HabitLogEntity extends BaseEntity<HabitLogSyncField> {
  habitId: string;
  date: string;
  status: 'done' | 'skipped';
  note: string;
}

export interface ConflictRecordEntity {
  id: string;
  taskId: string;
  taskTitle: string;
  field: 'content';
  discardedValue: string;
  keptValue: string;
  discardedAt: number;
  sourceDeviceId: DeviceId;
  detectedAt: number;
  resolved: boolean;
}

export interface SyncMetaEntity {
  key: 'primary';
  deviceId: DeviceId;
  driveFolderId: string | null;
  activeFileId: string | null;
  lastHeadRevisionId: string | null;
  lastSyncedModifiedTime: string | null;
  lastSyncAt: number | null;
  lastLogicalClock: number;
  hasPendingLocalChanges: boolean;
  lastBackupDate: string | null;
}

export interface DriveActiveSnapshot {
  schemaVersion: 1;
  exportedAt: number;
  lastModifiedByDevice: DeviceId;
  tasks: TaskEntity[];
  lists: ListEntity[];
  folders: FolderEntity[];
  tags: TagEntity[];
  settings: UserSettingsEntity;
  pomodoroSessions: PomodoroSessionEntity[];
  habits: HabitEntity[];
  habitLogs: HabitLogEntity[];
}

export interface DriveArchiveFile {
  schemaVersion: 1;
  year: number;
  exportedAt: number;
  tasks: TaskEntity[];
}
