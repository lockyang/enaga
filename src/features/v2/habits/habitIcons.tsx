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

export const HABIT_ICON_OPTIONS: ReadonlyArray<{ readonly name: string; readonly label: string }> =
  [
    { name: 'Sparkles', label: '闪光' },
    { name: 'Flame', label: '火焰' },
    { name: 'BookOpen', label: '阅读' },
    { name: 'Dumbbell', label: '运动' },
    { name: 'Droplets', label: '饮水' },
    { name: 'Sun', label: '早起' },
    { name: 'Moon', label: '睡眠' },
    { name: 'Heart', label: '健康' },
    { name: 'Target', label: '目标' },
    { name: 'Footprints', label: '步数' },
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
