import { deviceNow } from '@/shared/lib/device-clock';
import { registerSW } from 'virtual:pwa-register';

import type { UpdatePort } from './update-port';

/** The load counts as the first check; later ones run on a tab return, at most this often. */
export const UPDATE_CHECK_MS = 3_600_000;

/** The update port over the service worker; it only reports, and Reload (`apply`) is the person's choice. */
export function createPwaUpdatePort(): UpdatePort {
  const listeners = new Set<() => void>();
  let ready = false;
  let applying = false;
  let takenOver = false;
  let lastCheck = deviceNow();
  let registration: ServiceWorkerRegistration | undefined;

  const updateSW = registerSW({
    immediate: true,
    // Another tab's Reload also fires `controlling` here; only the tab that chose Reload reloads.
    onNeedReload() {
      if (applying) window.location.reload();
      else takenOver = true;
    },
    onNeedRefresh() {
      ready = true;
      for (const listener of listeners) listener();
    },
    onRegisteredSW(_url, registered) {
      registration = registered;
    },
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || registration === undefined) return;
    if (deviceNow() - lastCheck < UPDATE_CHECK_MS) return;
    lastCheck = deviceNow();
    // Offline, the check fails: stay silent.
    void registration.update().catch(() => undefined);
  });

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isReady: () => ready,
    apply: () => {
      // Nothing waits: the new version already took over (another tab's Reload), or none is found
      // yet and a Sync notice asked. Reload now.
      if (takenOver || !ready) {
        window.location.reload();
        return;
      }
      applying = true;
      void updateSW(true);
    },
  };
}
