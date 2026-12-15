import { useI18n } from '../../i18n';
import { SettingsTabsContent } from './SettingsTabsContent';

export function SettingsView() {
  const { t } = useI18n();

  return (
    <section
      aria-label={t('settings.viewAriaLabel')}
      data-testid="mobile-settings-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <SettingsTabsContent />
    </section>
  );
}
