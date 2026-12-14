export type PwaUpdateCheckResult = 'updated' | 'up-to-date' | 'unsupported';

export function getAppBuildId(): string {
  return typeof __APP_BUILD_ID__ === 'string' ? __APP_BUILD_ID__ : 'dev';
}

/**
 * Registers Service Worker lifecycle listeners so returning tabs reload
 * seamlessly once a newly deployed build takes over as active controller.
 */
export function initPwaAutoReload(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  const checkForUpdate = () => {
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.update())
      .catch(() => undefined);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForUpdate();
    }
  });

  window.addEventListener('online', checkForUpdate);
}

/** Checks for a newer Service Worker build and reloads if an update installs. */
export async function checkForPwaUpdate(): Promise<PwaUpdateCheckResult> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    return 'unsupported';
  }
  await registration.update();
  if (registration.installing || registration.waiting) {
    return 'updated';
  }
  return 'up-to-date';
}

/**
 * Unregisters active Service Workers and clears CacheStorage (never touching IndexedDB)
 * so iOS/Desktop standalone PWAs can force-fetch the latest shell on demand.
 */
export async function forceRefreshPwaCache(): Promise<void> {
  if (typeof window === 'undefined') return;
  if ('serviceWorker' in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((reg) => reg.unregister()));
  }
  if ('caches' in window) {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  }
  window.location.reload();
}
