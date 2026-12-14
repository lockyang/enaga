import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import type * as React from 'react';
import { cn } from '../../lib/utils';

export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipProvider({
  delayDuration = 300,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />;
}

export interface TooltipContentProps extends React.ComponentProps<typeof TooltipPrimitive.Content> {
  shortcut?: string | undefined;
}

export function TooltipContent({
  className,
  sideOffset = 6,
  shortcut,
  children,
  style,
  ...props
}: TooltipContentProps) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        style={{ boxShadow: 'var(--shadow-elevated)', ...style }}
        className={cn(
          'enaga-radix-popover z-[70] inline-flex items-center gap-1.5 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] leading-[14px] font-medium text-[var(--text-primary)] select-none',
          className,
        )}
        {...props}
      >
        <span>{children}</span>
        {shortcut ? (
          <kbd className="tabular-readout rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-1 py-0.5 text-[10px] leading-none text-[var(--text-muted)]">
            {shortcut}
          </kbd>
        ) : null}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}
