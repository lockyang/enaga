import { create } from 'zustand';
import type { ClipboardScheduleDetection } from '../core/clipboardSchedule';
import type { SmartViewType } from '../db/taskRepository';
import {
  dismissTipInState,
  loadOnboardingState,
  resetOnboardingState,
  saveOnboardingState,
  type OnboardingState,
  type OnboardingTipId,
} from '../features/onboarding/onboardingStorage';
import {
  loadStoredLanguagePreference,
  resolveLanguagePreference,
  saveStoredLanguagePreference,
  setRuntimeLocale,
} from '../i18n/core';
import { t } from '../i18n/translate';
import type { LanguagePreference, ResolvedLocale } from '../i18n/types';
import type { SyncStateSnapshot } from '../sync/syncTypes';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type AppSection = 'tasks' | 'eisenhower' | 'calendar' | 'pomodoro' | 'habits';
export type MobileTab = 'today' | 'calendar' | 'pomodoro' | 'habits';
export type GuideTabId = 'quickstart' | 'smart-input' | 'shortcuts' | 'sync-pwa';
export type SettingsTabId = 'appearance' | 'notifications' | 'sync' | 'backup' | 'conflicts';

export interface ToastItem {
  id: string;
  message: string;
  undoLabel?: string | undefined;
  onUndo?: (() => void) | undefined;
}

export interface ToastInput {
  id?: string | undefined;
  message: string;
  undoLabel?: string | undefined;
  onUndo?: (() => void) | undefined;
}

export interface AppStoreState {
  activeSection: AppSection;
  activeView: SmartViewType;
  activeListId: string | null;
  activeTagId: string | null;
  selectedTaskId: string | null;
  sidebarOpen: boolean;
  mobileDrawerOpen: boolean;
  mobileTab: MobileTab;
  searchOpen: boolean;
  settingsOpen: boolean;
  settingsTab: SettingsTabId;
  guideOpen: boolean;
  guideTab: GuideTabId;
  quickAddOpen: boolean;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  languagePreference: LanguagePreference;
  resolvedLocale: ResolvedLocale;
  syncState: SyncStateSnapshot;
  singleTabBlocked: boolean;
  toast: ToastItem | null;
  clipboardCandidate: ClipboardScheduleDetection | null;
  quickAddDraft: string | null;
  onboarding: OnboardingState;

  setActiveSection: (section: AppSection) => void;
  setActiveView: (view: SmartViewType) => void;
  setActiveListId: (listId: string | null) => void;
  setActiveTagId: (tagId: string | null) => void;
  openSmartView: (view: SmartViewType) => void;
  openList: (listId: string) => void;
  openTag: (tagId: string) => void;
  setSelectedTaskId: (taskId: string | null) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  setMobileTab: (tab: MobileTab) => void;
  setSearchOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setSettingsTab: (tab: SettingsTabId) => void;
  openSettingsTab: (tab: SettingsTabId) => void;
  setGuideOpen: (open: boolean) => void;
  setGuideTab: (tab: GuideTabId) => void;
  openGuide: (tab?: GuideTabId) => void;
  setQuickAddOpen: (open: boolean) => void;
  setThemePreference: (pref: ThemePreference) => void;
  toggleTheme: () => void;
  setLanguagePreference: (pref: LanguagePreference) => void;
  refreshSystemLocale: () => void;
  setSyncState: (syncState: SyncStateSnapshot) => void;
  setSingleTabBlocked: (blocked: boolean) => void;
  showToast: (toast: ToastInput) => void;
  dismissToast: () => void;
  setClipboardCandidate: (candidate: ClipboardScheduleDetection | null) => void;
  setQuickAddDraft: (draft: string | null) => void;
  dismissOnboardingTip: (tipId: OnboardingTipId) => void;
  resetOnboarding: () => void;
}

const INITIAL_SYNC_STATE: SyncStateSnapshot = {
  status: 'unauthenticated',
  user: null,
  lastSyncAt: null,
  hasPendingLocalChanges: false,
  lastError: null,
  pendingCount: 0,
};

function getSystemTheme(): ResolvedTheme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function resolveThemePreference(pref: ThemePreference): ResolvedTheme {
  return pref === 'system' ? getSystemTheme() : pref;
}

function applyThemeToDocument(theme: ResolvedTheme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
}

function createToastId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const initialResolvedTheme = resolveThemePreference('system');
applyThemeToDocument(initialResolvedTheme);

const initialLanguagePreference = loadStoredLanguagePreference();
const initialResolvedLocale = resolveLanguagePreference(initialLanguagePreference);
setRuntimeLocale(initialResolvedLocale);

const INITIAL_APP_DATA = {
  activeSection: 'tasks' as AppSection,
  activeView: 'today' as SmartViewType,
  activeListId: null as string | null,
  activeTagId: null as string | null,
  selectedTaskId: null as string | null,
  sidebarOpen: true,
  mobileDrawerOpen: false,
  mobileTab: 'today' as MobileTab,
  searchOpen: false,
  settingsOpen: false,
  settingsTab: 'appearance' as SettingsTabId,
  guideOpen: false,
  guideTab: 'quickstart' as GuideTabId,
  quickAddOpen: false,
  themePreference: 'system' as ThemePreference,
  resolvedTheme: initialResolvedTheme,
  languagePreference: initialLanguagePreference,
  resolvedLocale: initialResolvedLocale,
  syncState: INITIAL_SYNC_STATE,
  singleTabBlocked: false,
  toast: null as ToastItem | null,
  clipboardCandidate: null as ClipboardScheduleDetection | null,
  quickAddDraft: null as string | null,
  onboarding: loadOnboardingState(),
};

type StoreSetter = (
  partial: Partial<AppStoreState> | ((state: AppStoreState) => Partial<AppStoreState>),
) => void;

function createNavActions(set: StoreSetter) {
  return {
    setActiveSection: (activeSection: AppSection) =>
      set({ activeSection, mobileDrawerOpen: false }),
    setActiveView: (activeView: SmartViewType) => set({ activeView }),
    setActiveListId: (activeListId: string | null) => set({ activeListId }),
    setActiveTagId: (activeTagId: string | null) => set({ activeTagId }),
    openSmartView: (activeView: SmartViewType) =>
      set({
        activeSection: 'tasks',
        mobileTab: 'today',
        activeView,
        activeListId: null,
        activeTagId: null,
        selectedTaskId: null,
        mobileDrawerOpen: false,
      }),
    openList: (activeListId: string) =>
      set({
        activeSection: 'tasks',
        mobileTab: 'today',
        activeView: 'all',
        activeListId,
        activeTagId: null,
        selectedTaskId: null,
        mobileDrawerOpen: false,
      }),
    openTag: (activeTagId: string) =>
      set({
        activeSection: 'tasks',
        mobileTab: 'today',
        activeView: 'all',
        activeListId: null,
        activeTagId,
        selectedTaskId: null,
        mobileDrawerOpen: false,
      }),
    setSelectedTaskId: (selectedTaskId: string | null) => set({ selectedTaskId }),
    setSidebarOpen: (sidebarOpen: boolean) => set({ sidebarOpen }),
    toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
    setMobileDrawerOpen: (mobileDrawerOpen: boolean) => set({ mobileDrawerOpen }),
    setMobileTab: (mobileTab: MobileTab) => set({ mobileTab }),
  };
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  ...INITIAL_APP_DATA,
  ...createNavActions(set),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setSettingsTab: (settingsTab) => set({ settingsTab }),
  openSettingsTab: (settingsTab) => set({ settingsTab, settingsOpen: true, guideOpen: false }),
  setGuideOpen: (guideOpen) => set({ guideOpen }),
  setGuideTab: (guideTab) => set({ guideTab }),
  openGuide: (tab) =>
    set((state) => ({
      guideTab: tab ?? state.guideTab,
      guideOpen: true,
      settingsOpen: false,
    })),
  setQuickAddOpen: (quickAddOpen) => set({ quickAddOpen }),

  setThemePreference: (themePreference) => {
    const resolvedTheme = resolveThemePreference(themePreference);
    applyThemeToDocument(resolvedTheme);
    set({ themePreference, resolvedTheme });
  },

  toggleTheme: () => {
    const nextTheme: ResolvedTheme = get().resolvedTheme === 'dark' ? 'light' : 'dark';
    applyThemeToDocument(nextTheme);
    set({ themePreference: nextTheme, resolvedTheme: nextTheme });
  },

  setLanguagePreference: (languagePreference) => {
    saveStoredLanguagePreference(languagePreference);
    const resolvedLocale = resolveLanguagePreference(languagePreference);
    setRuntimeLocale(resolvedLocale);
    set({ languagePreference, resolvedLocale });
  },

  refreshSystemLocale: () => {
    const { languagePreference, resolvedLocale: current } = get();
    if (languagePreference !== 'system') return;
    const resolvedLocale = resolveLanguagePreference('system');
    if (resolvedLocale !== current) {
      setRuntimeLocale(resolvedLocale);
      set({ resolvedLocale });
    }
  },

  setSyncState: (syncState) => set({ syncState }),
  setSingleTabBlocked: (singleTabBlocked) => set({ singleTabBlocked }),

  showToast: (input) =>
    set({
      toast: {
        id: input.id ?? createToastId(),
        message: input.message,
        undoLabel: input.undoLabel,
        onUndo: input.onUndo,
      },
    }),

  dismissToast: () => set({ toast: null }),
  setClipboardCandidate: (clipboardCandidate) => set({ clipboardCandidate }),
  setQuickAddDraft: (quickAddDraft) => set({ quickAddDraft }),
  dismissOnboardingTip: (tipId) =>
    set((state) => {
      const next = dismissTipInState(state.onboarding, tipId);
      saveOnboardingState(next);
      return { onboarding: next };
    }),
  resetOnboarding: () => {
    const next = resetOnboardingState();
    saveOnboardingState(next);
    set({ onboarding: next });
    get().showToast({ message: t('common.onboardingReset', undefined, get().resolvedLocale) });
  },
}));

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', () => {
    const state = useAppStore.getState();
    if (state.themePreference === 'system') {
      const resolvedTheme = getSystemTheme();
      applyThemeToDocument(resolvedTheme);
      useAppStore.setState({ resolvedTheme });
    }
  });
}
