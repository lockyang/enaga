import { detectClipboardSchedule, wasClipboardHandled } from '../../core/clipboardSchedule';
import { DEFAULT_PM_THRESHOLD_HOUR } from '../../core/types';
import { repos } from '../../db/singleton';
import { t } from '../../i18n';
import { useAppStore } from '../../state/appStore';

export type ClipboardReadResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: 'unsupported' | 'denied' };

/** Safely reads plain text from the system clipboard without throwing on permission blocks. */
export async function readClipboardTextSafe(): Promise<ClipboardReadResult> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.readText !== 'function'
  ) {
    return { ok: false, reason: 'unsupported' };
  }
  try {
    const text = await navigator.clipboard.readText();
    return { ok: true, text };
  } catch {
    return { ok: false, reason: 'denied' };
  }
}

/** Reads the clipboard inside a user gesture and opens the schedule confirmation banner or fills quick-add. */
export async function triggerInteractiveClipboardScan(isMobile: boolean): Promise<void> {
  const store = useAppStore.getState();
  const result = await readClipboardTextSafe();
  if (!result.ok) {
    store.showToast({ message: t('clipboard.permissionDenied') });
    return;
  }
  const trimmed = result.text.trim();
  if (!trimmed) {
    store.showToast({ message: t('clipboard.empty') });
    return;
  }

  let pmThresholdHour = DEFAULT_PM_THRESHOLD_HOUR;
  try {
    const settings = await repos.getSettings();
    pmThresholdHour = settings.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR;
  } catch {
    // Use default threshold if settings read fails.
  }

  const detected = detectClipboardSchedule(result.text, { pmThresholdHour });
  if (detected) {
    store.setClipboardCandidate(detected);
    return;
  }

  store.setQuickAddDraft(trimmed.replace(/\s+/g, ' ').slice(0, 200));
  if (isMobile) {
    store.setQuickAddOpen(true);
  }
  store.showToast({ message: t('clipboard.filledQuickAdd') });
}

/** Silently inspects the clipboard on desktop window focus when clipboard-read permission is already granted. */
export async function trySilentDesktopClipboardScan(): Promise<void> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) {
    return;
  }
  if (useAppStore.getState().clipboardCandidate !== null) return;

  let pmThresholdHour = DEFAULT_PM_THRESHOLD_HOUR;
  try {
    const settings = await repos.getSettings();
    if (settings.enableClipboardDetection === false) return;
    pmThresholdHour = settings.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR;
  } catch {
    return;
  }

  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return;
  }
  try {
    const status = await navigator.permissions.query({
      name: 'clipboard-read' as PermissionName,
    });
    if (status.state !== 'granted') return;
  } catch {
    return;
  }

  const result = await readClipboardTextSafe();
  if (!result.ok) return;
  const detected = detectClipboardSchedule(result.text, { pmThresholdHour });
  if (!detected || wasClipboardHandled(detected.fingerprint)) return;
  useAppStore.getState().setClipboardCandidate(detected);
}
