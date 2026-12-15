import { afterEach, describe, expect, it } from 'vitest';
import {
  detectSystemLocale,
  enMessages,
  formatTemplate,
  getLocale,
  resolveLanguagePreference,
  setRuntimeLocale,
  t,
  zhCNMessages,
} from '../../src/i18n';

describe('i18n core', () => {
  afterEach(() => {
    setRuntimeLocale('en');
  });

  it('detects system locale with Chinese matching and English default', () => {
    expect(detectSystemLocale(['en-US'])).toBe('en');
    expect(detectSystemLocale(['fr-FR'])).toBe('en');
    expect(detectSystemLocale(['ja-JP'])).toBe('en');
    expect(detectSystemLocale(['zh-CN'])).toBe('zh-CN');
    expect(detectSystemLocale(['zh-TW'])).toBe('zh-CN');
    expect(detectSystemLocale(['zh-Hans-SG'])).toBe('zh-CN');
    expect(detectSystemLocale(['zh'])).toBe('zh-CN');
    expect(detectSystemLocale('ZH-hk')).toBe('zh-CN');
    expect(detectSystemLocale([])).toBe('en');
    expect(detectSystemLocale(['   ', ''])).toBe('en');
    expect(detectSystemLocale(['en-US', 'zh-CN'])).toBe('en');
  });

  it('resolves explicit and system language preferences', () => {
    expect(resolveLanguagePreference('en', ['zh-CN'])).toBe('en');
    expect(resolveLanguagePreference('zh-CN', ['en-US'])).toBe('zh-CN');
    expect(resolveLanguagePreference('system', ['zh-CN'])).toBe('zh-CN');
    expect(resolveLanguagePreference('system', ['fr-FR'])).toBe('en');
    expect(resolveLanguagePreference('system', [])).toBe('en');
  });

  it('formats template placeholders safely', () => {
    expect(formatTemplate('Hello, {name}!')).toBe('Hello, {name}!');
    expect(formatTemplate('Sync now ({count})', { count: 3 })).toBe('Sync now (3)');
    expect(formatTemplate('{a} -> {b} ({missing})', { a: 'en', b: 'zh-CN' })).toBe(
      'en -> zh-CN ({missing})',
    );
  });

  it('translates keys according to runtime or explicit locale', () => {
    setRuntimeLocale('en');
    expect(getLocale()).toBe('en');
    expect(t('nav.today')).toBe('Today');
    expect(t('nav.today', undefined, 'zh-CN')).toBe('今天');

    setRuntimeLocale('zh-CN');
    expect(getLocale()).toBe('zh-CN');
    expect(t('nav.today')).toBe('今天');
    expect(t('app.syncNowCount', { count: 2 })).toBe('立即同步 (2)');
  });

  it('maintains strict key parity between enMessages and zhCNMessages', () => {
    const enKeys = Object.keys(enMessages).sort();
    const zhKeys = Object.keys(zhCNMessages).sort();
    expect(zhKeys).toEqual(enKeys);

    for (const key of enKeys) {
      expect(enMessages[key as keyof typeof enMessages].length).toBeGreaterThan(0);
      expect(zhCNMessages[key as keyof typeof zhCNMessages].length).toBeGreaterThan(0);
    }
  });
});
