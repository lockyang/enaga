import { Moon, Sun } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { cn } from '../../lib/utils';
import { SPRING_TACTILE } from './presets';

export interface ThemeIconMorphProps {
  resolvedTheme: 'light' | 'dark';
  iconClassName?: string | undefined;
}

/** Rotates and scales cleanly between Sun and Moon icons on theme changes. */
export function ThemeIconMorph({ resolvedTheme, iconClassName }: ThemeIconMorphProps) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.span
        key={resolvedTheme}
        initial={{ opacity: 0, rotate: -65, scale: 0.6 }}
        animate={{ opacity: 1, rotate: 0, scale: 1 }}
        exit={{ opacity: 0, rotate: 65, scale: 0.6 }}
        transition={SPRING_TACTILE}
        className="inline-flex items-center justify-center"
      >
        {resolvedTheme === 'dark' ? (
          <Moon
            className={cn('h-4 w-4 text-[var(--accent-ice)]', iconClassName)}
            aria-hidden="true"
          />
        ) : (
          <Sun
            className={cn('h-4 w-4 text-[var(--accent-cobalt)]', iconClassName)}
            aria-hidden="true"
          />
        )}
      </m.span>
    </AnimatePresence>
  );
}
