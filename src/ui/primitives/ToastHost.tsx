import { X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect } from 'react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { SPRING_SNAPPY } from '../motion/presets';

const TOAST_AUTO_DISMISS_MS = 4000;

export function ToastHost() {
  const { t } = useI18n();
  const toast = useAppStore((state) => state.toast);
  const dismissToast = useAppStore((state) => state.dismissToast);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      dismissToast();
    }, TOAST_AUTO_DISMISS_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [toast, dismissToast]);

  const handleUndo = () => {
    if (!toast) return;
    const callback = toast.onUndo;
    dismissToast();
    callback?.();
  };

  return (
    <AnimatePresence>
      {toast ? (
        <m.div
          key={toast.id}
          role="status"
          aria-live="polite"
          data-testid="toast-host"
          initial={{ opacity: 0, y: 14, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.97 }}
          transition={SPRING_SNAPPY}
          style={{
            backgroundColor: 'var(--bg-elevated)',
            boxShadow: 'var(--shadow-elevated)',
          }}
          className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-4 z-[70] flex items-center justify-between gap-3 overflow-hidden rounded-[var(--radius-md)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)] md:right-auto md:bottom-5 md:left-5 md:min-w-[260px] md:max-w-[380px]"
        >
          <span className="tabular-readout min-w-0 flex-1 truncate leading-5">{toast.message}</span>

          <div className="flex shrink-0 items-center gap-1.5">
            {toast.onUndo ? (
              <button
                type="button"
                data-testid="toast-undo"
                onClick={handleUndo}
                className="tabular-readout rounded-[var(--radius-xs)] px-2 py-1 text-[12px] font-medium text-[var(--accent-cobalt)] transition-[background-color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--accent-subtle)] active:scale-95"
              >
                {toast.undoLabel ?? t('common.undo')}
              </button>
            ) : null}

            <button
              type="button"
              aria-label={t('ui.dismissToast')}
              onClick={dismissToast}
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-[background-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:rotate-90 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <span
            aria-hidden="true"
            className="enaga-toast-progress pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] origin-left bg-[var(--accent-cobalt)]/70"
          />
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
