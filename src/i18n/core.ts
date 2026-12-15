import type { LanguagePreference, ResolvedLocale } from './types';

export const LANGUAGE_STORAGE_KEY = 'enaga:language';

function isLanguagePreference(value: string | null): value is LanguagePreference {
  return value === 'system' || value === 'en' || value === 'zh-CN';
}

export function detectSystemLocale(languages?: readonly string[] | string): ResolvedLocale {
  let candidates: readonly string[];
  if (languages !== undefined) {
    candidates = typeof languages === 'string' ? [languages] : languages;
  } else if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      candidates = navigator.languages;
    } else if (typeof navigator.language === 'string' && navigator.language.length > 0) {
      candidates = [navigator.language];
    } else {
      candidates = [];
    }
  } else {
    candidates = [];
  }

  const primary = candidates.find((tag) => typeof tag === 'string' && tag.trim().length > 0);
  if (!primary) return 'en';
  return primary.trim().toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function resolveLanguagePreference(
  pref: LanguagePreference,
  systemLanguages?: readonly string[] | string,
): ResolvedLocale {
  return pref === 'system' ? detectSystemLocale(systemLanguages) : pref;
}

export function loadStoredLanguagePreference(): LanguagePreference {
  if (typeof localStorage === 'undefined') return 'system';
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguagePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function saveStoredLanguagePreference(pref: LanguagePreference): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, pref);
  } catch {
    // Ignore storage errors (e.g., private mode or quota exceeded)
  }
}

let runtimeLocale: ResolvedLocale = resolveLanguagePreference(loadStoredLanguagePreference());

export function getLocale(): ResolvedLocale {
  return runtimeLocale;
}

export function setRuntimeLocale(locale: ResolvedLocale): void {
  runtimeLocale = locale;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

export function formatTemplate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    if (Object.hasOwn(params, key)) {
      return String(params[key]);
    }
    return match;
  });
}
