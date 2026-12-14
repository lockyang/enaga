import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export type TextareaProps = ComponentProps<'textarea'>;

/** Multiline text input styled with Dinggao neutral surface and cobalt focus ring. */
export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        'flex min-h-[72px] w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-input)] px-2.5 py-2 text-[13px] leading-5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow,background-color] duration-[var(--dur-instant)] ease-[var(--ease-standard)] focus-visible:border-[var(--accent-cobalt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
}
