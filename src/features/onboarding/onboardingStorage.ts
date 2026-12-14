export type OnboardingTipId = 'welcomeCard' | 'calendar' | 'eisenhower' | 'pomodoro' | 'habits';

export interface OnboardingState {
  readonly dismissed: Readonly<Record<OnboardingTipId, boolean>>;
}

export const ONBOARDING_STORAGE_KEY = 'enaga_onboarding_v1';

export const DEFAULT_ONBOARDING_STATE: OnboardingState = {
  dismissed: {
    welcomeCard: false,
    calendar: false,
    eisenhower: false,
    pomodoro: false,
    habits: false,
  },
};

const TIP_IDS: readonly OnboardingTipId[] = [
  'welcomeCard',
  'calendar',
  'eisenhower',
  'pomodoro',
  'habits',
];

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadOnboardingState(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultStorage(),
): OnboardingState {
  if (!storage) return DEFAULT_ONBOARDING_STATE;
  try {
    const raw = storage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return DEFAULT_ONBOARDING_STATE;
    const parsed = JSON.parse(raw) as { dismissed?: Record<string, unknown> } | null;
    if (!parsed || typeof parsed !== 'object' || !parsed.dismissed) {
      return DEFAULT_ONBOARDING_STATE;
    }

    const nextDismissed: Record<OnboardingTipId, boolean> = {
      ...DEFAULT_ONBOARDING_STATE.dismissed,
    };
    for (const id of TIP_IDS) {
      if (parsed.dismissed[id] === true) {
        nextDismissed[id] = true;
      }
    }
    return { dismissed: nextDismissed };
  } catch {
    return DEFAULT_ONBOARDING_STATE;
  }
}

export function saveOnboardingState(
  state: OnboardingState,
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

export function dismissTipInState(state: OnboardingState, tipId: OnboardingTipId): OnboardingState {
  if (state.dismissed[tipId]) return state;
  return {
    dismissed: {
      ...state.dismissed,
      [tipId]: true,
    },
  };
}

export function resetOnboardingState(): OnboardingState {
  return {
    dismissed: { ...DEFAULT_ONBOARDING_STATE.dismissed },
  };
}
