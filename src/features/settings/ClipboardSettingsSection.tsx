import { Copy, Check } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Switch } from '../../components/ui/switch';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';

interface ClipboardSettingsSectionProps {
  readonly enabled: boolean;
  readonly onToggle: () => void;
}

/** Renders desktop auto-detection toggle and iOS Shortcuts URL configuration guide. */
export function ClipboardSettingsSection({ enabled, onToggle }: ClipboardSettingsSectionProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const showToast = useAppStore((s) => s.showToast);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app-domain';
  const templateUrl = `${origin}/tasks/today?clip=`;

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(templateUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      showToast({ message: t('settings.clipboard.copiedToast') });
    } catch {
      showToast({ message: t('settings.clipboard.copyFailedToast') });
    }
  };

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            {t('settings.clipboard.title')}
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {t('settings.clipboard.desc')}
          </div>
        </div>

        <Switch
          data-testid="settings-enable-clipboard"
          aria-label={t('settings.clipboard.title')}
          checked={enabled}
          onCheckedChange={() => onToggle()}
        />
      </div>

      <div className="pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] font-medium text-[var(--text-primary)]">
            {t('settings.clipboard.iosTitle')}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="copy-shortcut-url-btn"
            onClick={() => void handleCopyTemplate()}
            className="h-7 gap-1 px-2 text-[11px]"
          >
            {copied ? (
              <Check className="h-3 w-3 text-[var(--status-success)]" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{copied ? t('settings.clipboard.copied') : t('settings.clipboard.copyBtn')}</span>
          </Button>
        </div>

        <code className="mt-2 block truncate rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
          {templateUrl}
        </code>

        <ol className="mt-2 space-y-1 text-[11px] leading-4 text-[var(--text-secondary)]">
          <li>{t('settings.clipboard.step1')}</li>
          <li>{t('settings.clipboard.step2')}</li>
          <li>{t('settings.clipboard.step3')}</li>
        </ol>
      </div>
    </section>
  );
}
