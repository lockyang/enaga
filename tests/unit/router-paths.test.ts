import { afterEach, describe, expect, it } from 'vitest';
import { setRuntimeLocale } from '../../src/i18n';
import {
  ROUTES,
  getRouteDocumentTitle,
  isSmartView,
  isTaskModulePath,
  listPath,
  parseAppRoute,
  sectionPath,
  smartViewPath,
  tagPath,
} from '../../src/router/paths';

describe('H5 router paths', () => {
  afterEach(() => {
    setRuntimeLocale('en');
  });
  it('builds canonical H5 paths without hash fragments', () => {
    expect(smartViewPath('today')).toBe('/tasks/today');
    expect(smartViewPath('inbox')).toBe('/tasks/inbox');
    expect(listPath('work/sprint 1')).toBe('/lists/work%2Fsprint%201');
    expect(tagPath('tag#urgent')).toBe('/tags/tag%23urgent');
    expect(sectionPath('pomodoro')).toBe('/pomodoro');
    expect(sectionPath('tasks', '/lists/abc')).toBe('/lists/abc');
    expect(sectionPath('tasks', '/pomodoro')).toBe(ROUTES.TASKS_TODAY);
  });

  it('parses module routes, smart views, lists, tags, and unknown fallbacks', () => {
    expect(parseAppRoute('/tasks/next7')).toEqual({
      section: 'tasks',
      activeView: 'next7',
      activeListId: null,
      activeTagId: null,
      mobileTab: 'today',
    });

    expect(parseAppRoute('/lists/work%2Fsprint%201')).toEqual({
      section: 'tasks',
      activeView: 'all',
      activeListId: 'work/sprint 1',
      activeTagId: null,
      mobileTab: 'today',
    });

    expect(parseAppRoute('/tags/focus')).toEqual({
      section: 'tasks',
      activeView: 'all',
      activeListId: null,
      activeTagId: 'focus',
      mobileTab: 'today',
    });

    expect(parseAppRoute('/calendar').section).toBe('calendar');
    expect(parseAppRoute('/eisenhower').mobileTab).toBe('today');
    expect(parseAppRoute('/pomodoro').mobileTab).toBe('pomodoro');
    expect(parseAppRoute('/habits').mobileTab).toBe('habits');
    expect(parseAppRoute('/tasks/nonexistent').activeView).toBe('today');
    expect(isSmartView('completed')).toBe(true);
    expect(isSmartView('nope')).toBe(false);
    expect(isTaskModulePath('/lists/123')).toBe(true);
    expect(isTaskModulePath('/habits')).toBe(false);
  });

  it('produces readable document titles for routes in both en and zh-CN', () => {
    setRuntimeLocale('en');
    expect(getRouteDocumentTitle(parseAppRoute('/tasks/today'))).toBe('Today · Enaga');
    expect(getRouteDocumentTitle(parseAppRoute('/pomodoro'))).toBe('Pomodoro · Enaga');
    expect(getRouteDocumentTitle(parseAppRoute('/lists/work'))).toBe('List · Enaga');
    expect(getRouteDocumentTitle(parseAppRoute('/tags/focus'))).toBe('Tag · Enaga');

    setRuntimeLocale('zh-CN');
    expect(getRouteDocumentTitle(parseAppRoute('/tasks/today'))).toBe('今天 · Enaga');
    expect(getRouteDocumentTitle(parseAppRoute('/pomodoro'))).toBe('番茄专注 · Enaga');
    expect(getRouteDocumentTitle(parseAppRoute('/lists/work'))).toBe('清单 · Enaga');
    expect(getRouteDocumentTitle(parseAppRoute('/tags/focus'))).toBe('标签 · Enaga');
  });
});
