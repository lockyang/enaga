import {
  BookOpen,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  Moon,
  Sparkles,
  Sun,
  Target,
} from 'lucide-react';
import type { TranslationKey } from '../../../i18n';

export const HABIT_ICON_OPTIONS: ReadonlyArray<{
  readonly name: string;
  readonly labelKey: TranslationKey;
}> = [
  { name: 'Sparkles', labelKey: 'habits.icon.sparkles' },
  { name: 'Flame', labelKey: 'habits.icon.flame' },
  { name: 'BookOpen', labelKey: 'habits.icon.bookOpen' },
  { name: 'Dumbbell', labelKey: 'habits.icon.dumbbell' },
  { name: 'Droplets', labelKey: 'habits.icon.droplets' },
  { name: 'Sun', labelKey: 'habits.icon.sun' },
  { name: 'Moon', labelKey: 'habits.icon.moon' },
  { name: 'Heart', labelKey: 'habits.icon.heart' },
  { name: 'Target', labelKey: 'habits.icon.target' },
  { name: 'Footprints', labelKey: 'habits.icon.footprints' },
];

export function HabitIconGlyph({
  name,
  className = 'h-4 w-4',
}: {
  readonly name: string;
  readonly className?: string | undefined;
}) {
  switch (name) {
    case 'Flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'BookOpen':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'Dumbbell':
      return <Dumbbell className={className} aria-hidden="true" />;
    case 'Droplets':
      return <Droplets className={className} aria-hidden="true" />;
    case 'Sun':
      return <Sun className={className} aria-hidden="true" />;
    case 'Moon':
      return <Moon className={className} aria-hidden="true" />;
    case 'Heart':
      return <Heart className={className} aria-hidden="true" />;
    case 'Target':
      return <Target className={className} aria-hidden="true" />;
    case 'Footprints':
      return <Footprints className={className} aria-hidden="true" />;
    default:
      return <Sparkles className={className} aria-hidden="true" />;
  }
}
