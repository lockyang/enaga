import { useCallback } from 'react';
import { useAppStore } from '../state/appStore';
import type { TranslationKey } from './messages';
import { t } from './translate';

export {
  LANGUAGE_STORAGE_KEY,
  detectSystemLocale,
  formatTemplate,
  getLocale,
  loadStoredLanguagePreference,
  resolveLanguagePreference,
  saveStoredLanguagePreference,
  setRuntimeLocale,
} from './core';
export { MESSAGES, enMessages, zhCNMessages, type TranslationKey } from './messages';
export { t } from './translate';
export type { LanguagePreference, ResolvedLocale } from './types';

export function useI18n() {
  const locale = useAppStore((s) => s.resolvedLocale);
  const preference = useAppStore((s) => s.languagePreference);
  const setLanguage = useAppStore((s) => s.setLanguagePreference);

  const boundT = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => t(key, params, locale),
    [locale],
  );

  return {
    locale,
    preference,
    setLanguage,
    t: boundT,
  };
}
