import { useLiveQuery } from 'dexie-react-hooks';
import { Badge } from '../../components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { repos } from '../../db/singleton';
import { useI18n, type TranslationKey } from '../../i18n';
import { useAppStore, type SettingsTabId } from '../../state/appStore';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import { AppearanceSettingsPanel } from './AppearanceSettingsPanel';
import { BackupSettingsPanel } from './BackupSettingsPanel';
import { ConflictRecoveryPanel } from './ConflictRecoveryPanel';
import { PushSettingsPanel } from './PushSettingsPanel';
import { SyncSettingsPanel } from './SyncSettingsPanel';

const TABS: readonly { readonly id: SettingsTabId; readonly labelKey: TranslationKey }[] = [
  { id: 'appearance', labelKey: 'settings.tab.appearance' },
  { id: 'notifications', labelKey: 'settings.tab.notifications' },
  { id: 'sync', labelKey: 'settings.tab.sync' },
  { id: 'backup', labelKey: 'settings.tab.backup' },
  { id: 'conflicts', labelKey: 'settings.tab.conflicts' },
];

export function SettingsTabsContent() {
  const { t } = useI18n();
  const activeTab = useAppStore((state) => state.settingsTab);
  const setActiveTab = useAppStore((state) => state.setSettingsTab);
  const unresolvedConflicts = useLiveQuery(() => repos.listConflicts(true), [], []);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => setActiveTab(value as SettingsTabId)}
      className="flex h-full min-h-0 flex-col"
    >
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-2">
        <TabsList
          aria-label={t('settings.tabsAriaLabel')}
          className="enaga-scrollbar w-full justify-start overflow-x-auto sm:w-auto"
        >
          {TABS.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              data-testid={`settings-tab-${tab.id}`}
              className="gap-1.5"
            >
              <span>{t(tab.labelKey)}</span>
              {tab.id === 'conflicts' && unresolvedConflicts.length > 0 ? (
                <Badge
                  variant="destructive"
                  className="tabular-readout px-1.5 py-0 text-[10px] leading-4"
                >
                  {unresolvedConflicts.length}
                </Badge>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsContent
        value="appearance"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <AppearanceSettingsPanel />
        </ScrollShadowContainer>
      </TabsContent>
      <TabsContent
        value="notifications"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <PushSettingsPanel />
        </ScrollShadowContainer>
      </TabsContent>
      <TabsContent
        value="sync"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <SyncSettingsPanel />
        </ScrollShadowContainer>
      </TabsContent>
      <TabsContent
        value="backup"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <BackupSettingsPanel />
        </ScrollShadowContainer>
      </TabsContent>
      <TabsContent
        value="conflicts"
        className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:hidden"
      >
        <ScrollShadowContainer shadowSize="sm" scrollClassName="p-4">
          <ConflictRecoveryPanel />
        </ScrollShadowContainer>
      </TabsContent>
    </Tabs>
  );
}
