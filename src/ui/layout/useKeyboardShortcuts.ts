import { useEffect, useRef } from 'react';
import type { Priority } from '../../core/types';
import { useAppStore } from '../../state/appStore';

export interface KeyboardShortcutHandlers {
  enabled?: boolean | undefined;
  ignoreWhenModalOpen?: boolean | undefined;
  onFocusQuickAdd?: (() => void) | undefined;
  onOpenSearch?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
  onOpenGuide?: (() => void) | undefined;
  onMoveSelection?: ((direction: 'up' | 'down') => void) | undefined;
  onToggleComplete?: (() => void) | undefined;
  onSetPriority?: ((priority: Priority) => void) | undefined;
  onReschedule?: ((target: 'today' | 'tomorrow') => void) | undefined;
  onDeleteSelected?: (() => void) | undefined;
  onEscape?: (() => void) | undefined;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return (
    target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !==
    null
  );
}

function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('button, a, [role="button"], [role="menuitem"], [role="option"]') !== null;
}

function handleGlobalShortcut(event: KeyboardEvent, handlers: KeyboardShortcutHandlers): boolean {
  const lower = event.key.toLowerCase();
  const hasModifier = event.metaKey || event.ctrlKey;

  if (hasModifier && !event.altKey && lower === 'k') {
    event.preventDefault();
    handlers.onOpenSearch?.();
    return true;
  }

  if (hasModifier && !event.altKey && event.key === ',') {
    event.preventDefault();
    handlers.onOpenSettings?.();
    return true;
  }

  if (event.key === 'Escape') {
    handlers.onEscape?.();
    return true;
  }

  return false;
}

function handleListShortcut(event: KeyboardEvent, handlers: KeyboardShortcutHandlers): void {
  const lower = event.key.toLowerCase();

  if (lower === 'n' || lower === 'q') {
    event.preventDefault();
    handlers.onFocusQuickAdd?.();
    return;
  }

  if (lower === 'j' || event.key === 'ArrowDown') {
    event.preventDefault();
    handlers.onMoveSelection?.('down');
    return;
  }

  if (lower === 'k' || event.key === 'ArrowUp') {
    event.preventDefault();
    handlers.onMoveSelection?.('up');
    return;
  }

  if (event.key === ' ' || lower === 'x') {
    if (event.key === ' ' && isInteractiveControl(event.target)) return;
    event.preventDefault();
    handlers.onToggleComplete?.();
    return;
  }

  if (event.key === '0' || event.key === '1' || event.key === '2' || event.key === '3') {
    event.preventDefault();
    handlers.onSetPriority?.(Number(event.key) as Priority);
    return;
  }

  if (lower === 't') {
    event.preventDefault();
    handlers.onReschedule?.('today');
    return;
  }

  if (lower === 'm') {
    event.preventDefault();
    handlers.onReschedule?.('tomorrow');
    return;
  }

  if (event.key === '?') {
    event.preventDefault();
    handlers.onOpenGuide?.();
    return;
  }

  if (event.key === 'Backspace' || event.key === 'Delete') {
    event.preventDefault();
    handlers.onDeleteSelected?.();
  }
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    const enabled = handlers.enabled ?? true;
    if (!enabled || typeof window === 'undefined') return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      const current = handlersRef.current;

      if (handleGlobalShortcut(event, current)) {
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const ignoreWhenModalOpen = current.ignoreWhenModalOpen ?? true;
      if (ignoreWhenModalOpen) {
        const { searchOpen, settingsOpen, quickAddOpen, guideOpen } = useAppStore.getState();
        if (searchOpen || settingsOpen || quickAddOpen || guideOpen) return;
      }

      handleListShortcut(event, current);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [handlers.enabled]);
}
