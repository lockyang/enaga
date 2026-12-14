import { useEffect, useRef, useState, type RefObject } from 'react';
import { PULL_EDGE_GUARD_PX, PULL_TRIGGER_PX, computePullDistance } from './pullToSyncLogic';

interface UsePullToSyncOptions {
  readonly enabled: boolean;
  readonly scrollRef: RefObject<HTMLDivElement | null>;
  readonly onTrigger: () => Promise<void>;
}

interface PullTrack {
  active: boolean;
  locked: boolean;
  startX: number;
  startY: number;
  distance: number;
}

const INITIAL_TRACK: PullTrack = {
  active: false,
  locked: false,
  startX: 0,
  startY: 0,
  distance: 0,
};

function isInsideHorizontalSafeArea(clientX: number): boolean {
  if (typeof window === 'undefined') return true;
  return clientX >= PULL_EDGE_GUARD_PX && clientX <= window.innerWidth - PULL_EDGE_GUARD_PX;
}

function attachPullToSyncListeners(params: {
  readonly el: HTMLDivElement;
  readonly trackRef: RefObject<PullTrack>;
  readonly syncingRef: RefObject<boolean>;
  readonly onTriggerRef: RefObject<() => Promise<void>>;
  readonly setPullDistance: (value: number) => void;
  readonly setIsPulling: (value: boolean) => void;
  readonly setIsSyncing: (value: boolean) => void;
}): () => void {
  const { el, trackRef, syncingRef, onTriggerRef, setPullDistance, setIsPulling, setIsSyncing } =
    params;

  const resetTrack = () => {
    trackRef.current = { ...INITIAL_TRACK };
    setIsPulling(false);
    setPullDistance(0);
  };

  const onTouchStart = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (!touch || syncingRef.current || el.scrollTop > 0) return;
    if (!isInsideHorizontalSafeArea(touch.clientX)) return;
    trackRef.current = {
      active: true,
      locked: false,
      startX: touch.clientX,
      startY: touch.clientY,
      distance: 0,
    };
  };

  const onTouchMove = (e: TouchEvent) => {
    const touch = e.touches[0];
    const track = trackRef.current;
    if (!touch || !track.active || syncingRef.current) return;
    if (el.scrollTop > 0) {
      resetTrack();
      return;
    }
    const dx = touch.clientX - track.startX;
    const dy = touch.clientY - track.startY;
    if (!track.locked) {
      if (dy < 8 && Math.abs(dx) < 8) return;
      if (dy > 8 && dy > Math.abs(dx) * 1.3) {
        track.locked = true;
        setIsPulling(true);
      } else {
        track.active = false;
        return;
      }
    }
    const next = computePullDistance(dy);
    track.distance = next;
    setPullDistance(next);
  };

  const onTouchEnd = () => {
    const track = trackRef.current;
    if (!track.active) return;
    const reachedTrigger = track.locked && track.distance >= PULL_TRIGGER_PX;
    trackRef.current = { ...INITIAL_TRACK };
    setIsPulling(false);

    if (!reachedTrigger || syncingRef.current) {
      setPullDistance(0);
      return;
    }
    syncingRef.current = true;
    setIsSyncing(true);
    setPullDistance(40);
    void onTriggerRef
      .current()
      .catch(() => undefined)
      .finally(() => {
        syncingRef.current = false;
        setIsSyncing(false);
        setPullDistance(0);
      });
  };

  el.addEventListener('touchstart', onTouchStart, { passive: true });
  el.addEventListener('touchmove', onTouchMove, { passive: true });
  el.addEventListener('touchend', onTouchEnd);
  el.addEventListener('touchcancel', onTouchEnd);

  return () => {
    el.removeEventListener('touchstart', onTouchStart);
    el.removeEventListener('touchmove', onTouchMove);
    el.removeEventListener('touchend', onTouchEnd);
    el.removeEventListener('touchcancel', onTouchEnd);
  };
}

/** Handles rubber-banded pull-to-sync gestures when a scroll container is at scrollTop === 0. */
export function usePullToSync({ enabled, scrollRef, onTrigger }: UsePullToSyncOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPulling, setIsPulling] = useState(false);

  const trackRef = useRef<PullTrack>({ ...INITIAL_TRACK });
  const syncingRef = useRef(false);
  const onTriggerRef = useRef(onTrigger);

  useEffect(() => {
    onTriggerRef.current = onTrigger;
  }, [onTrigger]);

  useEffect(() => {
    if (!enabled) return;
    const el = scrollRef.current;
    if (!el) return;
    return attachPullToSyncListeners({
      el,
      trackRef,
      syncingRef,
      onTriggerRef,
      setPullDistance,
      setIsPulling,
      setIsSyncing,
    });
  }, [enabled, scrollRef]);

  return {
    pullDistance,
    isPulling,
    isSyncing,
    isReady: pullDistance >= PULL_TRIGGER_PX,
  };
}
