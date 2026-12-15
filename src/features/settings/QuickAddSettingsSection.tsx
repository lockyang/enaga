import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { useI18n } from '../../i18n';

const PM_THRESHOLD_HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

interface QuickAddSettingsSectionProps {
  readonly pmThresholdHour: number;
  readonly onChange: (hour: number) => void;
}

/** Lets users configure the bare-hour PM inference cutoff for QuickAdd and clipboard parsing. */
export function QuickAddSettingsSection({
  pmThresholdHour,
  onChange,
}: QuickAddSettingsSectionProps) {
  const { t } = useI18n();
  const statusLabel =
    pmThresholdHour === 0
      ? t('settings.quickAdd.statusOff')
      : t('settings.quickAdd.statusOn', { hour: pmThresholdHour });

  const samplePm = Math.min(3, pmThresholdHour);
  const sampleAm = pmThresholdHour + 1;
  const previewText =
    pmThresholdHour === 0
      ? t('settings.quickAdd.previewOff')
      : t('settings.quickAdd.previewOn', {
          samplePm,
          pm: String(samplePm + 12).padStart(2, '0'),
          sampleAm,
          am: String(sampleAm).padStart(2, '0'),
        });

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            {t('settings.quickAdd.title')}
          </div>
          <span className="tabular-readout shrink-0 rounded-[var(--radius-xs)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {statusLabel}
          </span>
        </div>

        <p
          data-testid="settings-pm-threshold-desc"
          className="text-[12px] leading-5 text-[var(--text-secondary)]"
        >
          {t('settings.quickAdd.descBefore')}
          <code className="rounded bg-[var(--bg-sidebar)] px-1 py-0.5 text-[11px]">+pm</code> /{' '}
          <code className="rounded bg-[var(--bg-sidebar)] px-1 py-0.5 text-[11px]">+am</code>
          {t('settings.quickAdd.descAfter')}
        </p>

        <Select
          value={String(pmThresholdHour)}
          onValueChange={(val) => onChange(Number.parseInt(val, 10))}
        >
          <SelectTrigger
            aria-label={t('settings.quickAdd.title')}
            data-testid="settings-pm-threshold"
            className="tabular-readout h-9 w-full text-[12px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem
              value="0"
              data-testid="settings-pm-threshold-0"
              className="tabular-readout text-[12px]"
            >
              {t('settings.quickAdd.pmOff')}
            </SelectItem>
            {PM_THRESHOLD_HOURS.map((hour) => (
              <SelectItem
                key={hour}
                value={String(hour)}
                data-testid={`settings-pm-threshold-${hour}`}
                className="tabular-readout text-[12px]"
              >
                {t('settings.quickAdd.pmRange', { hour })}
                {hour === 7 ? t('settings.quickAdd.pmDefaultSuffix') : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <p className="tabular-readout text-[11px] text-[var(--text-muted)]">{previewText}</p>
      </div>
    </section>
  );
}
