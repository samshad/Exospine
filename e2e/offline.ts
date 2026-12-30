// The function handed to `addInitScript` runs in the page.
/// <reference lib="dom" />
/**
 * A connection that stays away until the test brings it back. `setOffline` alone has a hole: while a
 * reload replaces the page, Chromium lifts it from the old page for a moment. That page then gets a
 * real `online` event and a real connection, and rightly sends what was waiting.
 */
import type { BrowserContext, Page } from '@playwright/test';

/** Kept in `window.name`: it outlives a reload, and the app does not use it. */
const AWAY = 'e2e-offline';

/** Before the first page loads: while the test is offline, no page hears or reads otherwise. */
export async function holdOffline(context: BrowserContext): Promise<void> {
  await context.addInitScript((away) => {
    const real = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
    Object.defineProperty(Navigator.prototype, 'onLine', {
      configurable: true,
      get(this: Navigator) {
        return window.name !== away && real?.get?.call(this) === true;
      },
    });
    window.addEventListener(
      'online',
      (event) => {
        if (window.name === away) event.stopImmediatePropagation();
      },
      true,
    );
  }, AWAY);
}

export interface Offline {
  /** The login server's addresses that the app tried while offline, blocked ones included. */
  tried: string[];
  /** Brings the connection back. */
  end: () => Promise<void>;
}

/** Takes the connection away from this page and its service worker. */
export async function goOffline(page: Page): Promise<Offline> {
  const context = page.context();
  const tried: string[] = [];
  await context.setOffline(true);
  await page.evaluate((away) => {
    window.name = away;
  }, AWAY);
  const watch = (request: { url: () => string }) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/auth/')) tried.push(pathname);
  };
  context.on('request', watch);
  return {
    tried,
    end: async () => {
      context.off('request', watch);
      await page.evaluate(() => {
        window.name = '';
      });
      await context.setOffline(false);
    },
  };
}
