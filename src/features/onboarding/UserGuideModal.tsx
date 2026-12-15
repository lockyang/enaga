import { RotateCcw, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../../components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { useI18n, type TranslationKey } from '../../i18n';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore, type GuideTabId, type SettingsTabId } from '../../state/appStore';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import {
  QuickstartTabContent,
  ShortcutsGesturesTabContent,
  SmartInputTabContent,
  SyncPwaTabContent,
} from './UserGuideTabs';

const GUIDE_TABS: readonly { readonly id: GuideTabId; readonly labelKey: TranslationKey }[] = [
  { id: 'quickstart', labelKey: 'guide.tab.quickstart' },
  { id: 'smart-input', labelKey: 'guide.tab.smartInput' },
  { id: 'shortcuts', labelKey: 'guide.tab.shortcuts' },
  { id: 'sync-pwa', labelKey: 'guide.tab.syncPwa' },
];

function UserGuideTabsBody({
  guideTab,
  onTabChange,
  onTryExample,
  onOpenSettingsTab,
}: {
  readonly guideTab: GuideTabId;
  readonly onTabChange: (tab: GuideTabId) => void;
  readonly onTryExample: (input: string) => void;
  readonly onOpenSettingsTab: (tab: SettingsTabId) => void;
}) {
  const { t } = useI18n();

  return (
    <Tabs
      value={guideTab}
      onValueChange={(value) => onTabChange(value as GuideTabId)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-2">
        <TabsList
          aria-label={t('guide.modal.tabsAria')}
          className="enaga-scrollbar w-full justify-start overflow-x-auto sm:w-auto"
        >
          {GUIDE_TABS.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id} data-testid={`guide-tab-${tab.id}`}>
              {t(tab.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent
        value="quickstart"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <QuickstartTabContent onTryExample={onTryExample} />
        </ScrollShadowContainer>
      </TabsContent>

      <TabsContent
        value="smart-input"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <SmartInputTabContent onTryExample={onTryExample} onOpenSettingsTab={onOpenSettingsTab} />
        </ScrollShadowContainer>
      </TabsContent>

      <TabsContent
        value="shortcuts"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <ShortcutsGesturesTabContent />
        </ScrollShadowContainer>
      </TabsContent>

      <TabsContent
        value="sync-pwa"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <SyncPwaTabContent onOpenSettingsTab={onOpenSettingsTab} />
        </ScrollShadowContainer>
      </TabsContent>
    </Tabs>
  );
}

export function UserGuideModal() {
  const { t } = useI18n();
  const guideOpen = useAppStore((s) => s.guideOpen);
  const guideTab = useAppStore((s) => s.guideTab);
  const activeSection = useAppStore((s) => s.activeSection);
  const setGuideOpen = useAppStore((s) => s.setGuideOpen);
  const setGuideTab = useAppStore((s) => s.setGuideTab);
  const openSettingsTab = useAppStore((s) => s.openSettingsTab);
  const setQuickAddDraft = useAppStore((s) => s.setQuickAddDraft);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);
  const resetOnboarding = useAppStore((s) => s.resetOnboarding);
  const { openSmartView } = useAppNavigation();

  const handleTryExample = (input: string) => {
    setGuideOpen(false);
    if (activeSection !== 'tasks') {
      openSmartView('today');
    }
    setQuickAddDraft(input);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setQuickAddOpen(true);
    }
  };

  return (
    <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
      <DialogContent
        aria-describedby={undefined}
        data-testid="user-guide-modal"
        hideCloseButton
        className="flex h-[min(620px,84dvh)] max-w-2xl flex-col overflow-hidden p-0"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <DialogTitle className="text-[16px]">{t('guide.modal.title')}</DialogTitle>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('guide.modal.closeAria')}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </header>

        <UserGuideTabsBody
          guideTab={guideTab}
          onTabChange={setGuideTab}
          onTryExample={handleTryExample}
          onOpenSettingsTab={openSettingsTab}
        />

        <footer className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-5 py-2.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="guide-reset-onboarding-btn"
            onClick={resetOnboarding}
            className="h-7 gap-1.5 text-[12px] text-[var(--text-secondary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('guide.modal.resetTips')}</span>
          </Button>
          <DialogClose asChild>
            <Button type="button" variant="secondary" size="sm" className="h-7 text-[12px]">
              {t('guide.modal.done')}
            </Button>
          </DialogClose>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
