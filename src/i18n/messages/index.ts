import type { ResolvedLocale } from '../types';
import { commonEn, commonZh } from './common';
import { onboardingEn, onboardingZh } from './onboarding';
import { settingsEn, settingsZh } from './settings';
import { tasksEn, tasksZh } from './tasks';
import { v2En, v2Zh } from './v2';

export const enMessages = {
  ...commonEn,
  ...tasksEn,
  ...settingsEn,
  ...v2En,
  ...onboardingEn,
} as const;

export type TranslationKey = keyof typeof enMessages;

export const zhCNMessages: Record<TranslationKey, string> = {
  ...commonZh,
  ...tasksZh,
  ...settingsZh,
  ...v2Zh,
  ...onboardingZh,
};

export const MESSAGES: Record<ResolvedLocale, Record<TranslationKey, string>> = {
  en: enMessages,
  'zh-CN': zhCNMessages,
};
