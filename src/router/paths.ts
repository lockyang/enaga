import type { SmartViewType } from '../db/taskRepository';
import { t, type ResolvedLocale, type TranslationKey } from '../i18n';
import type { AppSection, MobileTab } from '../state/appStore';

export const ROUTES = {
  ROOT: '/',
  TASKS_TODAY: '/tasks/today',
  TASKS_VIEW: '/tasks/:view',
  LIST: '/lists/:listId',
  TAG: '/tags/:tagId',
  CALENDAR: '/calendar',
  EISENHOWER: '/eisenhower',
  POMODORO: '/pomodoro',
  HABITS: '/habits',
} as const;

export const VALID_SMART_VIEWS: readonly SmartViewType[] = [
  'inbox',
  'today',
  'next7',
  'all',
  'completed',
  'trash',
];

const SMART_VIEW_SET: ReadonlySet<string> = new Set(VALID_SMART_VIEWS);

const SMART_VIEW_TITLE_KEYS: Record<SmartViewType, TranslationKey> = {
  inbox: 'nav.inbox',
  today: 'nav.today',
  next7: 'nav.next7',
  all: 'nav.all',
  completed: 'nav.completed',
  trash: 'nav.trash',
};

const SECTION_TITLE_KEYS: Record<Exclude<AppSection, 'tasks'>, TranslationKey> = {
  calendar: 'nav.calendar',
  eisenhower: 'nav.eisenhower',
  pomodoro: 'nav.pomodoro',
  habits: 'nav.habits',
};

export interface ParsedAppRoute {
  readonly section: AppSection;
  readonly activeView: SmartViewType;
  readonly activeListId: string | null;
  readonly activeTagId: string | null;
  readonly mobileTab: MobileTab;
}

export function isSmartView(value: string | undefined): value is SmartViewType {
  return value !== undefined && SMART_VIEW_SET.has(value);
}

export function smartViewPath(view: SmartViewType): string {
  return `/tasks/${view}`;
}

export function listPath(listId: string): string {
  return `/lists/${encodeURIComponent(listId)}`;
}

export function tagPath(tagId: string): string {
  return `/tags/${encodeURIComponent(tagId)}`;
}

export function sectionPath(
  section: AppSection,
  lastTaskPath: string = ROUTES.TASKS_TODAY,
): string {
  switch (section) {
    case 'calendar':
      return ROUTES.CALENDAR;
    case 'eisenhower':
      return ROUTES.EISENHOWER;
    case 'pomodoro':
      return ROUTES.POMODORO;
    case 'habits':
      return ROUTES.HABITS;
    default:
      return isTaskModulePath(lastTaskPath) ? lastTaskPath : ROUTES.TASKS_TODAY;
  }
}

export function isTaskModulePath(pathname: string): boolean {
  return (
    pathname.startsWith('/tasks/') ||
    pathname.startsWith('/lists/') ||
    pathname.startsWith('/tags/')
  );
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseAppRoute(pathname: string): ParsedAppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';

  if (normalized === ROUTES.CALENDAR) {
    return {
      section: 'calendar',
      activeView: 'today',
      activeListId: null,
      activeTagId: null,
      mobileTab: 'calendar',
    };
  }
  if (normalized === ROUTES.EISENHOWER) {
    return {
      section: 'eisenhower',
      activeView: 'today',
      activeListId: null,
      activeTagId: null,
      mobileTab: 'today',
    };
  }
  if (normalized === ROUTES.POMODORO) {
    return {
      section: 'pomodoro',
      activeView: 'today',
      activeListId: null,
      activeTagId: null,
      mobileTab: 'pomodoro',
    };
  }
  if (normalized === ROUTES.HABITS) {
    return {
      section: 'habits',
      activeView: 'today',
      activeListId: null,
      activeTagId: null,
      mobileTab: 'habits',
    };
  }

  const listMatch = /^\/lists\/([^/]+)$/.exec(normalized);
  if (listMatch?.[1]) {
    return {
      section: 'tasks',
      activeView: 'all',
      activeListId: safeDecode(listMatch[1]),
      activeTagId: null,
      mobileTab: 'today',
    };
  }

  const tagMatch = /^\/tags\/([^/]+)$/.exec(normalized);
  if (tagMatch?.[1]) {
    return {
      section: 'tasks',
      activeView: 'all',
      activeListId: null,
      activeTagId: safeDecode(tagMatch[1]),
      mobileTab: 'today',
    };
  }

  const viewMatch = /^\/tasks\/([^/]+)$/.exec(normalized);
  const activeView: SmartViewType = isSmartView(viewMatch?.[1]) ? viewMatch[1] : 'today';

  return {
    section: 'tasks',
    activeView,
    activeListId: null,
    activeTagId: null,
    mobileTab: 'today',
  };
}

export function getRouteDocumentTitle(route: ParsedAppRoute, locale?: ResolvedLocale): string {
  if (route.section !== 'tasks') {
    const title = t(SECTION_TITLE_KEYS[route.section], undefined, locale);
    return t('route.withTitle', { title }, locale);
  }
  if (route.activeListId) return t('route.listTitle', undefined, locale);
  if (route.activeTagId) return t('route.tagTitle', undefined, locale);
  const title = t(SMART_VIEW_TITLE_KEYS[route.activeView], undefined, locale);
  return t('route.withTitle', { title }, locale);
}
