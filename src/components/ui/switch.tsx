import * as SwitchPrimitive from '@radix-ui/react-switch';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export type SwitchProps = ComponentProps<typeof SwitchPrimitive.Root>;

/** Accessible binary toggle switch with spring thumb glide. */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'group peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-[var(--radius-pill)] border-2 border-transparent transition-[background-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[var(--accent-cobalt)] data-[state=unchecked]:bg-[var(--border-strong)]',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-4 w-4 rounded-[var(--radius-pill)] bg-[var(--accent-on-primary)] shadow-sm transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-active:scale-[0.92] data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  );
}
