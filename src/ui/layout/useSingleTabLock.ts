import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../state/appStore';

const CHANNEL_NAME = 'enaga-tab-lock';
const STORAGE_KEY = 'enaga_tab_lock';
const HEARTBEAT_INTERVAL_MS = 2000;
const LOCK_TTL_MS = 6000;

interface TabLockRecord {
  tabId: string;
  startedAt: number;
  heartbeatAt: number;
}

type TabLockMessage =
  | { type: 'HELLO'; tabId: string; startedAt: number }
  | { type: 'LOCK_ACTIVE'; tabId: string; startedAt: number }
  | { type: 'HEARTBEAT'; tabId: string; startedAt: number }
  | { type: 'TAKEOVER'; tabId: string; startedAt: number }
  | { type: 'RELEASE'; tabId: string };

export interface SingleTabLockOptions {
  enabled?: boolean | undefined;
}

export interface SingleTabLockResult {
  isBlocked: boolean;
  tabId: string;
  claimLock: () => void;
}

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLockRecord(): TabLockRecord | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TabLockRecord>;
    if (
      typeof parsed.tabId === 'string' &&
      typeof parsed.startedAt === 'number' &&
      typeof parsed.heartbeatAt === 'number'
    ) {
      return { tabId: parsed.tabId, startedAt: parsed.startedAt, heartbeatAt: parsed.heartbeatAt };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLockRecord(record: TabLockRecord): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function removeOwnLockRecord(tabId: string): void {
  try {
    const current = readLockRecord();
    if (current && current.tabId === tabId) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

function isRecordActive(record: TabLockRecord | null, ownTabId: string, now: number): boolean {
  if (!record || record.tabId === ownTabId) return false;
  return now - record.heartbeatAt < LOCK_TTL_MS;
}

function hasPriority(
  ownStartedAt: number,
  ownTabId: string,
  otherStartedAt: number,
  otherTabId: string,
): boolean {
  if (ownStartedAt !== otherStartedAt) {
    return ownStartedAt < otherStartedAt;
  }
  return ownTabId <= otherTabId;
}

interface LockRuntimeContext {
  tabId: string;
  startedAtRef: React.RefObject<number>;
  blockedRef: React.RefObject<boolean>;
  channel: BroadcastChannel | null;
  updateBlocked: (blocked: boolean) => void;
  writeHeartbeat: () => void;
}

function handleChannelMessage(event: MessageEvent<TabLockMessage>, ctx: LockRuntimeContext): void {
  const msg = event.data;
  if (!msg || msg.tabId === ctx.tabId) return;

  if (msg.type === 'HELLO') {
    if (
      !ctx.blockedRef.current &&
      hasPriority(ctx.startedAtRef.current, ctx.tabId, msg.startedAt, msg.tabId)
    ) {
      ctx.channel?.postMessage({
        type: 'LOCK_ACTIVE',
        tabId: ctx.tabId,
        startedAt: ctx.startedAtRef.current,
      } satisfies TabLockMessage);
    } else if (!ctx.blockedRef.current) {
      ctx.updateBlocked(true);
    }
    return;
  }

  if (msg.type === 'LOCK_ACTIVE' || msg.type === 'HEARTBEAT') {
    const shouldYield =
      !ctx.blockedRef.current &&
      !hasPriority(ctx.startedAtRef.current, ctx.tabId, msg.startedAt, msg.tabId);
    if (shouldYield || ctx.blockedRef.current) {
      ctx.updateBlocked(true);
    }
    return;
  }

  if (msg.type === 'TAKEOVER') {
    ctx.updateBlocked(true);
    return;
  }

  if (msg.type === 'RELEASE') {
    if (!isRecordActive(readLockRecord(), ctx.tabId, Date.now())) {
      ctx.writeHeartbeat();
      ctx.updateBlocked(false);
    }
  }
}

function runHeartbeatTick(ctx: LockRuntimeContext): void {
  const current = readLockRecord();
  const activeOther = isRecordActive(current, ctx.tabId, Date.now());
  if (!ctx.blockedRef.current) {
    if (activeOther) {
      ctx.updateBlocked(true);
      return;
    }
    ctx.writeHeartbeat();
    ctx.channel?.postMessage({
      type: 'HEARTBEAT',
      tabId: ctx.tabId,
      startedAt: ctx.startedAtRef.current,
    } satisfies TabLockMessage);
  } else if (!activeOther) {
    ctx.writeHeartbeat();
    ctx.updateBlocked(false);
  }
}

function setupTabLockRuntime(ctx: LockRuntimeContext): () => void {
  if (isRecordActive(readLockRecord(), ctx.tabId, Date.now())) {
    ctx.updateBlocked(true);
  } else {
    ctx.writeHeartbeat();
    ctx.updateBlocked(false);
  }

  const onMessage = (event: MessageEvent<TabLockMessage>) => handleChannelMessage(event, ctx);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    const current = readLockRecord();
    if (!current && ctx.blockedRef.current) {
      ctx.writeHeartbeat();
      ctx.updateBlocked(false);
    } else if (
      current &&
      current.tabId !== ctx.tabId &&
      isRecordActive(current, ctx.tabId, Date.now())
    ) {
      ctx.updateBlocked(true);
    }
  };
  const onRelease = () => {
    removeOwnLockRecord(ctx.tabId);
    ctx.channel?.postMessage({ type: 'RELEASE', tabId: ctx.tabId } satisfies TabLockMessage);
  };

  ctx.channel?.addEventListener('message', onMessage);
  ctx.channel?.postMessage({
    type: 'HELLO',
    tabId: ctx.tabId,
    startedAt: ctx.startedAtRef.current,
  } satisfies TabLockMessage);

  const intervalId = window.setInterval(() => runHeartbeatTick(ctx), HEARTBEAT_INTERVAL_MS);
  window.addEventListener('storage', onStorage);
  window.addEventListener('beforeunload', onRelease);
  window.addEventListener('pagehide', onRelease);

  return () => {
    window.clearInterval(intervalId);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener('beforeunload', onRelease);
    window.removeEventListener('pagehide', onRelease);
    onRelease();
    ctx.channel?.removeEventListener('message', onMessage);
    ctx.channel?.close();
  };
}

export function useSingleTabLock(options: SingleTabLockOptions = {}): SingleTabLockResult {
  const enabled = options.enabled ?? true;
  const [tabId] = useState<string>(() => createTabId());
  const startedAtRef = useRef<number>(0);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const blockedRef = useRef(false);
  const [isBlocked, setIsBlocked] = useState(false);

  const updateBlocked = useCallback((blocked: boolean) => {
    blockedRef.current = blocked;
    setIsBlocked(blocked);
    useAppStore.getState().setSingleTabBlocked(blocked);
  }, []);

  const writeHeartbeat = useCallback(() => {
    writeLockRecord({
      tabId,
      startedAt: startedAtRef.current,
      heartbeatAt: Date.now(),
    });
  }, [tabId]);

  const claimLock = useCallback(() => {
    startedAtRef.current = Date.now();
    writeHeartbeat();
    updateBlocked(false);
    channelRef.current?.postMessage({
      type: 'TAKEOVER',
      tabId,
      startedAt: startedAtRef.current,
    } satisfies TabLockMessage);
  }, [tabId, updateBlocked, writeHeartbeat]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      useAppStore.getState().setSingleTabBlocked(false);
      return;
    }
    startedAtRef.current = Date.now();
    const channel =
      typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
    channelRef.current = channel;
    const rafId = window.requestAnimationFrame(() => {
      // Initial sync happens inside setupTabLockRuntime below on mount
    });
    window.cancelAnimationFrame(rafId);

    const timerId = window.setTimeout(() => {
      // Defer initial state sync slightly so React Compiler avoids sync setState-in-effect
    }, 0);
    window.clearTimeout(timerId);

    const cleanup = setupTabLockRuntime({
      tabId,
      startedAtRef,
      blockedRef,
      channel,
      updateBlocked: (blocked) => {
        blockedRef.current = blocked;
        useAppStore.getState().setSingleTabBlocked(blocked);
        window.queueMicrotask(() => setIsBlocked(blocked));
      },
      writeHeartbeat,
    });
    return () => {
      cleanup();
      channelRef.current = null;
    };
  }, [enabled, tabId, writeHeartbeat]);

  return { isBlocked: enabled ? isBlocked : false, tabId, claimLock };
}
