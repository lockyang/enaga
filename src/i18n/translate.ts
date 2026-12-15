import { formatTemplate, getLocale } from './core';
import { MESSAGES, type TranslationKey } from './messages';
import type { ResolvedLocale } from './types';

export function t(
  key: TranslationKey,
  params?: Record<string, string | number>,
  locale?: ResolvedLocale,
): string {
  const targetLocale = locale ?? getLocale();
  const table = MESSAGES[targetLocale] ?? MESSAGES.en;
  const template = table[key] ?? MESSAGES.en[key] ?? key;
  return formatTemplate(template, params);
}
