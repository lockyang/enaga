import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 text-[11px] font-medium leading-4 transition-colors duration-[var(--dur-instant)]',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]',
        secondary: 'border-transparent bg-[var(--bg-hover)] text-[var(--text-secondary)]',
        accent: 'border-transparent bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]',
        outline: 'border-[var(--border-default)] bg-transparent text-[var(--text-secondary)]',
        destructive: 'border-transparent bg-[var(--priority-high-bg)] text-[var(--status-danger)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export type BadgeProps = ComponentProps<'span'> & VariantProps<typeof badgeVariants>;

/** Compact status or metadata badge pill. */
export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
