import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';

const PM_THRESHOLD_OPTIONS: ReadonlyArray<{ readonly value: number; readonly label: string }> = [
  { value: 0, label: '关闭自动推断（始终按原数字）' },
  ...Array.from({ length: 11 }, (_, index) => {
    const hour = index + 1;
    return {
      value: hour,
      label: `1:00 – ${hour}:59 默认下午${hour === 7 ? '（默认）' : ''}`,
    };
  }),
];

interface QuickAddSettingsSectionProps {
  readonly pmThresholdHour: number;
  readonly onChange: (hour: number) => void;
}

function formatPmThresholdPreview(pmThresholdHour: number): string {
  if (pmThresholdHour === 0) {
    return '当前示例：3. → 03:00，7. → 07:00（始终按原数字解析）';
  }
  const samplePm = Math.min(3, pmThresholdHour);
  const sampleAm = pmThresholdHour + 1;
  const pmFormatted = String(samplePm + 12).padStart(2, '0');
  const amFormatted = String(sampleAm).padStart(2, '0');
  return `当前示例：${samplePm}. → ${pmFormatted}:00，${sampleAm}. → ${amFormatted}:00`;
}

/** Lets users configure the bare-hour PM inference cutoff for QuickAdd and clipboard parsing. */
export function QuickAddSettingsSection({
  pmThresholdHour,
  onChange,
}: QuickAddSettingsSectionProps) {
  const statusLabel = pmThresholdHour === 0 ? '已关闭' : `1:00–${pmThresholdHour}:59 → 下午`;

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            快速输入默认下午时段
          </div>
          <span className="tabular-readout shrink-0 rounded-[var(--radius-xs)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {statusLabel}
          </span>
        </div>

        <p
          data-testid="settings-pm-threshold-desc"
          className="text-[12px] leading-5 text-[var(--text-secondary)]"
        >
          省略上午/下午时自动按下午解析（如 3. → 15:00）；输入{' '}
          <code className="rounded bg-[var(--bg-sidebar)] px-1 py-0.5 text-[11px]">+pm</code> /{' '}
          <code className="rounded bg-[var(--bg-sidebar)] px-1 py-0.5 text-[11px]">+am</code>{' '}
          可单次跳过默认判断
        </p>

        <Select
          value={String(pmThresholdHour)}
          onValueChange={(val) => onChange(Number.parseInt(val, 10))}
        >
          <SelectTrigger
            aria-label="快速输入默认下午时段"
            data-testid="settings-pm-threshold"
            className="tabular-readout h-9 w-full text-[12px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PM_THRESHOLD_OPTIONS.map((opt) => (
              <SelectItem
                key={opt.value}
                value={String(opt.value)}
                data-testid={`settings-pm-threshold-${opt.value}`}
                className="tabular-readout text-[12px]"
              >
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <p className="tabular-readout text-[11px] text-[var(--text-muted)]">
          {formatPmThresholdPreview(pmThresholdHour)}
        </p>
      </div>
    </section>
  );
}
