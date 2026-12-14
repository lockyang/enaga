import * as TabsPrimitive from '@radix-ui/react-tabs';
import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export const Tabs = TabsPrimitive.Root;

/** Segmented tab strip container. */
export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex h-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-input)] p-0.5 text-[var(--text-secondary)]',
        className,
      )}
      {...props}
    />
  );
}

/** Individual selectable tab trigger inside TabsList. */
export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap rounded-[var(--radius-xs)] px-2.5 py-1 text-[12px] font-medium transition-[background-color,color,box-shadow,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-[var(--bg-elevated)] data-[state=active]:text-[var(--text-primary)] data-[state=active]:shadow-xs',
        className,
      )}
      {...props}
    />
  );
}

/** Tab panel content region associated with a TabsTrigger. */
export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn(
        'enaga-tab-panel mt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)]',
        className,
      )}
      {...props}
    />
  );
}
