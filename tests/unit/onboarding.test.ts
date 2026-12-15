import { describe, expect, it } from 'vitest';
import { parseQuickAddInput } from '../../src/core/nlp';
import {
  getNlpSyntaxGroups,
  getQuickTryExamples,
  NLP_SYNTAX_GROUPS,
  QUICK_TRY_EXAMPLES,
} from '../../src/features/onboarding/onboardingContent';
import {
  DEFAULT_ONBOARDING_STATE,
  ONBOARDING_STORAGE_KEY,
  dismissTipInState,
  loadOnboardingState,
  resetOnboardingState,
  saveOnboardingState,
} from '../../src/features/onboarding/onboardingStorage';

const REF_DATE = new Date(2026, 11, 14, 10, 0, 0);

describe('onboardingStorage', () => {
  it('returns default state when storage is empty or missing', () => {
    expect(loadOnboardingState(null)).toEqual(DEFAULT_ONBOARDING_STATE);
    expect(loadOnboardingState({ getItem: () => null })).toEqual(DEFAULT_ONBOARDING_STATE);
  });

  it('handles malformed, partial, and throwing storage safely', () => {
    expect(loadOnboardingState({ getItem: () => '{bad json' })).toEqual(DEFAULT_ONBOARDING_STATE);
    expect(
      loadOnboardingState({
        getItem: () => JSON.stringify({ dismissed: { calendar: true, unknownKey: true } }),
      }),
    ).toEqual({
      dismissed: {
        welcomeCard: false,
        calendar: true,
        eisenhower: false,
        pomodoro: false,
        habits: false,
      },
    });
    expect(
      loadOnboardingState({
        getItem: () => {
          throw new Error('SecurityError');
        },
      }),
    ).toEqual(DEFAULT_ONBOARDING_STATE);
  });

  it('dismisses tips immutably, saves, and resets cleanly', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };

    const next = dismissTipInState(DEFAULT_ONBOARDING_STATE, 'welcomeCard');
    expect(next.dismissed.welcomeCard).toBe(true);
    expect(DEFAULT_ONBOARDING_STATE.dismissed.welcomeCard).toBe(false);
    expect(dismissTipInState(next, 'welcomeCard')).toBe(next);

    saveOnboardingState(next, storage);
    expect(store.get(ONBOARDING_STORAGE_KEY)).toBeDefined();
    expect(loadOnboardingState(storage)).toEqual(next);

    const reset = resetOnboardingState();
    saveOnboardingState(reset, storage);
    expect(loadOnboardingState(storage)).toEqual(DEFAULT_ONBOARDING_STATE);
  });
});

describe('onboardingContent NLP examples', () => {
  it.each(['en', 'zh-CN'] as const)(
    'verifies every %s quick-try example parses into structured NLP tokens',
    (locale) => {
      const examples = getQuickTryExamples(locale);
      expect(examples.length).toBe(4);
      for (const item of examples) {
        const parsed = parseQuickAddInput(item.input, { referenceDate: REF_DATE });
        expect(parsed.cleanTitle.length).toBeGreaterThan(0);
        expect(parsed.chips.length).toBeGreaterThan(0);
      }

      const batchItem = examples.find((e) => e.id === 'nlp-batch');
      expect(batchItem).toBeDefined();
      const batchParsed = parseQuickAddInput(batchItem!.input, { referenceDate: REF_DATE });
      expect(batchParsed.schedules.length).toBe(2);
      expect(batchParsed.schedules.every((s) => s.dueTime !== null)).toBe(true);

      const repeatItem = examples.find((e) => e.id === 'nlp-repeat');
      expect(repeatItem).toBeDefined();
      const repeatParsed = parseQuickAddInput(repeatItem!.input, { referenceDate: REF_DATE });
      expect(repeatParsed.repeatRule).not.toBeNull();
    },
  );

  it.each(['en', 'zh-CN'] as const)(
    'verifies every %s syntax popover example parses at least one NLP chip',
    (locale) => {
      const groups = getNlpSyntaxGroups(locale);
      for (const group of groups) {
        for (const item of group.items) {
          const parsed = parseQuickAddInput(item.example, { referenceDate: REF_DATE });
          expect(parsed.cleanTitle.length).toBeGreaterThan(0);
          expect(parsed.chips.length).toBeGreaterThan(0);
        }
      }
    },
  );

  it('preserves backward-compatible QUICK_TRY_EXAMPLES and NLP_SYNTAX_GROUPS exports', () => {
    for (const item of QUICK_TRY_EXAMPLES) {
      const parsed = parseQuickAddInput(item.input, { referenceDate: REF_DATE });
      expect(parsed.cleanTitle.length).toBeGreaterThan(0);
      expect(parsed.chips.length).toBeGreaterThan(0);
    }
    for (const group of NLP_SYNTAX_GROUPS) {
      for (const item of group.items) {
        const parsed = parseQuickAddInput(item.example, { referenceDate: REF_DATE });
        expect(parsed.cleanTitle.length).toBeGreaterThan(0);
        expect(parsed.chips.length).toBeGreaterThan(0);
      }
    }
  });
});
