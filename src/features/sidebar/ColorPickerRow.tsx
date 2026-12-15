import { Check } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { SPRING_BOUNCE, SPRING_TACTILE } from '../../ui/motion/presets';
import { getPresetColorLabel, PRESET_COLORS, resolvePaletteColor } from '../../ui/palette';

interface ColorPickerRowProps {
  readonly value: string;
  readonly onChange: (color: string) => void;
}

export function ColorPickerRow({ value, onChange }: ColorPickerRowProps) {
  const { locale, t } = useI18n();
  const resolvedTheme = useAppStore((state) => state.resolvedTheme);
  const selectedResolved = resolvePaletteColor(value, resolvedTheme).toLowerCase();

  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('sidebar.pickColorAria')}>
      {PRESET_COLORS.map((preset) => {
        const swatchColor = resolvePaletteColor(preset.id, resolvedTheme);
        const isSelected = swatchColor.toLowerCase() === selectedResolved;
        const label = getPresetColorLabel(preset, locale);

        return (
          <m.button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={label}
            title={label}
            whileHover={{ scale: 1.15 }}
            whileTap={{ scale: 0.9 }}
            transition={SPRING_TACTILE}
            onClick={() => onChange(preset.light)}
            style={{
              backgroundColor: swatchColor,
              boxShadow: isSelected
                ? '0 0 0 2px var(--bg-elevated), 0 0 0 4px var(--accent-cobalt)'
                : undefined,
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--accent-on-primary)] transition-shadow duration-[var(--dur-fast)]"
          >
            <AnimatePresence initial={false}>
              {isSelected ? (
                <m.span
                  key="check"
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.4, opacity: 0 }}
                  transition={SPRING_BOUNCE}
                  className="inline-flex"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                </m.span>
              ) : null}
            </AnimatePresence>
          </m.button>
        );
      })}
    </div>
  );
}
