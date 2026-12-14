import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { detectClipboardSchedule } from '../../core/clipboardSchedule';
import { DEFAULT_PM_THRESHOLD_HOUR } from '../../core/types';
import { repos } from '../../db/singleton';
import { useAppStore } from '../../state/appStore';
import { trySilentDesktopClipboardScan } from './clipboardActions';

const CLIP_PARAM = 'clip';
const FOCUS_SCAN_COOLDOWN_MS = 1500;

/** Handles ?clip= deep-link launches (iOS Shortcuts) and throttled desktop focus clipboard checks. */
export function useClipboardScheduleTrigger(isMobile: boolean): void {
  const [searchParams, setSearchParams] = useSearchParams();
  const clipParam = searchParams.get(CLIP_PARAM);
  const lastFocusScanRef = useRef(0);

  useEffect(() => {
    if (!clipParam) return;
    const next = new URLSearchParams(searchParams);
    next.delete(CLIP_PARAM);
    setSearchParams(next, { replace: true });

    let active = true;
    void (async () => {
      let pmThresholdHour = DEFAULT_PM_THRESHOLD_HOUR;
      try {
        const settings = await repos.getSettings();
        pmThresholdHour = settings.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR;
      } catch {
        // Fallback to default threshold if settings lookup fails.
      }
      if (!active) return;

      const store = useAppStore.getState();
      const detected = detectClipboardSchedule(clipParam, { pmThresholdHour });
      if (detected) {
        store.setClipboardCandidate(detected);
        return;
      }

      const draft = clipParam.trim().replace(/\s+/g, ' ').slice(0, 200);
      if (draft) {
        store.setQuickAddDraft(draft);
        if (isMobile) store.setQuickAddOpen(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [clipParam, isMobile, searchParams, setSearchParams]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const triggerScan = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastFocusScanRef.current < FOCUS_SCAN_COOLDOWN_MS) return;
      lastFocusScanRef.current = now;
      void trySilentDesktopClipboardScan();
    };

    window.addEventListener('focus', triggerScan);
    document.addEventListener('visibilitychange', triggerScan);
    return () => {
      window.removeEventListener('focus', triggerScan);
      document.removeEventListener('visibilitychange', triggerScan);
    };
  }, []);
}
