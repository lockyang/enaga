import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface AnimatedStrikethroughProps {
  struck: boolean;
  children: ReactNode;
  className?: string | undefined;
}

/** Hairline strikethrough that sweeps left-to-right across completed text. */
export function AnimatedStrikethrough({ struck, children, className }: AnimatedStrikethroughProps) {
  return (
    <span className={cn('relative inline-block max-w-full truncate align-bottom', className)}>
      {children}
      <span
        aria-hidden="true"
        className={cn('enaga-strike-bar', struck && 'enaga-strike-bar-active')}
      />
    </span>
  );
}
