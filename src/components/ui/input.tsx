import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export const inputVariants = cva('', {
  variants: {
    variant: {
      default:
        'flex h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow,background-color] duration-[var(--dur-instant)] ease-[var(--ease-standard)] focus-visible:border-[var(--accent-cobalt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50',
      ghost:
        'min-w-0 flex-1 rounded-[var(--radius-xs)] bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50',
      bare: 'min-w-0 flex-1 bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
});

export type InputProps = ComponentProps<'input'> & VariantProps<typeof inputVariants>;

/** Single-line text input styled with Dinggao neutral surface and cobalt focus ring. */
export function Input({ className, variant, type = 'text', ...props }: InputProps) {
  return <input type={type} className={cn(inputVariants({ variant }), className)} {...props} />;
}
