import { SettingsTabsContent } from './SettingsTabsContent';

export function SettingsView() {
  return (
    <section
      aria-label="设置"
      data-testid="mobile-settings-view"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <SettingsTabsContent />
    </section>
  );
}
