import { getLocale, t, type ResolvedLocale } from '../../i18n';
import type { GuideTabId } from '../../state/appStore';
import type { OnboardingTipId } from './onboardingStorage';

export interface QuickTryExample {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly input: string;
}

export interface NlpSyntaxItem {
  readonly token: string;
  readonly hint: string;
  readonly example: string;
}

export interface NlpSyntaxGroup {
  readonly id: string;
  readonly title: string;
  readonly items: readonly NlpSyntaxItem[];
}

export interface ShortcutItem {
  readonly keys: readonly string[];
  readonly action: string;
  readonly scope: string;
}

export interface GestureItem {
  readonly title: string;
  readonly detail: string;
}

export interface V2TipMeta {
  readonly text: string;
  readonly guideTab: GuideTabId;
}

export type ContextualTipId = Exclude<OnboardingTipId, 'welcomeCard'>;

export function getQuickTryExamples(
  locale: ResolvedLocale = getLocale(),
): readonly QuickTryExample[] {
  return [
    {
      id: 'nlp-basic',
      label: t('onboarding.quickTry.basic.label', undefined, locale),
      description: t('onboarding.quickTry.basic.description', undefined, locale),
      input: t('onboarding.quickTry.basic.input', undefined, locale),
    },
    {
      id: 'nlp-repeat',
      label: t('onboarding.quickTry.repeat.label', undefined, locale),
      description: t('onboarding.quickTry.repeat.description', undefined, locale),
      input: t('onboarding.quickTry.repeat.input', undefined, locale),
    },
    {
      id: 'nlp-batch',
      label: t('onboarding.quickTry.batch.label', undefined, locale),
      description: t('onboarding.quickTry.batch.description', undefined, locale),
      input: t('onboarding.quickTry.batch.input', undefined, locale),
    },
    {
      id: 'nlp-en',
      label: t('onboarding.quickTry.en.label', undefined, locale),
      description: t('onboarding.quickTry.en.description', undefined, locale),
      input: t('onboarding.quickTry.en.input', undefined, locale),
    },
  ];
}

export function getNlpSyntaxGroups(
  locale: ResolvedLocale = getLocale(),
): readonly NlpSyntaxGroup[] {
  return [
    {
      id: 'dates',
      title: t('onboarding.syntaxGroup.dates.title', undefined, locale),
      items: [
        {
          token: t('onboarding.syntaxGroup.dates.item1.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.dates.item1.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.dates.item1.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.dates.item2.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.dates.item2.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.dates.item2.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.dates.item3.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.dates.item3.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.dates.item3.example', undefined, locale),
        },
      ],
    },
    {
      id: 'times-batch',
      title: t('onboarding.syntaxGroup.times.title', undefined, locale),
      items: [
        {
          token: t('onboarding.syntaxGroup.times.item1.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.times.item1.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.times.item1.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.times.item2.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.times.item2.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.times.item2.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.times.item3.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.times.item3.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.times.item3.example', undefined, locale),
        },
      ],
    },
    {
      id: 'metadata',
      title: t('onboarding.syntaxGroup.meta.title', undefined, locale),
      items: [
        {
          token: t('onboarding.syntaxGroup.meta.item1.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.meta.item1.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.meta.item1.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.meta.item2.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.meta.item2.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.meta.item2.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.meta.item3.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.meta.item3.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.meta.item3.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.meta.item4.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.meta.item4.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.meta.item4.example', undefined, locale),
        },
        {
          token: t('onboarding.syntaxGroup.meta.item5.token', undefined, locale),
          hint: t('onboarding.syntaxGroup.meta.item5.hint', undefined, locale),
          example: t('onboarding.syntaxGroup.meta.item5.example', undefined, locale),
        },
      ],
    },
  ];
}

export function getDesktopShortcuts(locale: ResolvedLocale = getLocale()): readonly ShortcutItem[] {
  return [
    {
      keys: ['N', 'Q'],
      action: t('guide.shortcuts.focusQuickAdd.action', undefined, locale),
      scope: t('guide.shortcuts.focusQuickAdd.scope', undefined, locale),
    },
    {
      keys: ['⌘K', 'Ctrl+K'],
      action: t('guide.shortcuts.openSearch.action', undefined, locale),
      scope: t('guide.shortcuts.openSearch.scope', undefined, locale),
    },
    {
      keys: ['↑ / ↓', 'J / K'],
      action: t('guide.shortcuts.navigateList.action', undefined, locale),
      scope: t('guide.shortcuts.navigateList.scope', undefined, locale),
    },
    {
      keys: ['Space', 'X'],
      action: t('guide.shortcuts.toggleComplete.action', undefined, locale),
      scope: t('guide.shortcuts.toggleComplete.scope', undefined, locale),
    },
    {
      keys: ['3 / 2 / 1 / 0'],
      action: t('guide.shortcuts.setPriority.action', undefined, locale),
      scope: t('guide.shortcuts.setPriority.scope', undefined, locale),
    },
    {
      keys: ['T / M'],
      action: t('guide.shortcuts.reschedule.action', undefined, locale),
      scope: t('guide.shortcuts.reschedule.scope', undefined, locale),
    },
    {
      keys: ['Backspace', 'Del'],
      action: t('guide.shortcuts.moveToTrash.action', undefined, locale),
      scope: t('guide.shortcuts.moveToTrash.scope', undefined, locale),
    },
    {
      keys: ['⌘,', 'Ctrl+,'],
      action: t('guide.shortcuts.openSettings.action', undefined, locale),
      scope: t('guide.shortcuts.openSettings.scope', undefined, locale),
    },
    {
      keys: ['?'],
      action: t('guide.shortcuts.openGuide.action', undefined, locale),
      scope: t('guide.shortcuts.openGuide.scope', undefined, locale),
    },
    {
      keys: ['Esc'],
      action: t('guide.shortcuts.closeOverlay.action', undefined, locale),
      scope: t('guide.shortcuts.closeOverlay.scope', undefined, locale),
    },
  ];
}

export function getMobileGestures(locale: ResolvedLocale = getLocale()): readonly GestureItem[] {
  return [
    {
      title: t('guide.gestures.fab.title', undefined, locale),
      detail: t('guide.gestures.fab.detail', undefined, locale),
    },
    {
      title: t('guide.gestures.swipe.title', undefined, locale),
      detail: t('guide.gestures.swipe.detail', undefined, locale),
    },
    {
      title: t('guide.gestures.pullSync.title', undefined, locale),
      detail: t('guide.gestures.pullSync.detail', undefined, locale),
    },
    {
      title: t('guide.gestures.drawer.title', undefined, locale),
      detail: t('guide.gestures.drawer.detail', undefined, locale),
    },
  ];
}

export function getContextualTip(
  tipId: ContextualTipId,
  locale: ResolvedLocale = getLocale(),
): V2TipMeta {
  const keyMap: Record<
    ContextualTipId,
    | 'onboarding.tip.calendar'
    | 'onboarding.tip.eisenhower'
    | 'onboarding.tip.pomodoro'
    | 'onboarding.tip.habits'
  > = {
    calendar: 'onboarding.tip.calendar',
    eisenhower: 'onboarding.tip.eisenhower',
    pomodoro: 'onboarding.tip.pomodoro',
    habits: 'onboarding.tip.habits',
  };
  return {
    text: t(keyMap[tipId], undefined, locale),
    guideTab: 'quickstart',
  };
}

export const QUICK_TRY_EXAMPLES: readonly QuickTryExample[] = getQuickTryExamples('zh-CN');
export const NLP_SYNTAX_GROUPS: readonly NlpSyntaxGroup[] = getNlpSyntaxGroups('zh-CN');
export const DESKTOP_SHORTCUTS: readonly ShortcutItem[] = getDesktopShortcuts('zh-CN');
export const MOBILE_GESTURES: readonly GestureItem[] = getMobileGestures('zh-CN');
export const V2_VIEW_TIPS: Record<ContextualTipId, V2TipMeta> = {
  calendar: getContextualTip('calendar', 'zh-CN'),
  eisenhower: getContextualTip('eisenhower', 'zh-CN'),
  pomodoro: getContextualTip('pomodoro', 'zh-CN'),
  habits: getContextualTip('habits', 'zh-CN'),
};
