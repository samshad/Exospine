/** The Business menu of the Book switcher. A failed load is tried again on the next call. */
export async function loadBusinessMenu() {
  return (await import('./BusinessMenu')).BusinessMenu;
}

/** Loads the menus ahead of their first use. Returns a function that cancels what has not started. */
export function loadMenusWhenIdle(): () => void {
  function load() {
    // A failure is silent here: the press that needs the menu tries again and reports it.
    void Promise.all([loadBusinessMenu(), import('@/components/ui/tooltip')]).catch(
      () => undefined,
    );
  }
  // Safari has no requestIdleCallback.
  if (typeof globalThis.requestIdleCallback === 'function') {
    const idle = globalThis.requestIdleCallback(load);
    return () => {
      globalThis.cancelIdleCallback(idle);
    };
  }
  const timer = setTimeout(load, 1000);
  return () => {
    clearTimeout(timer);
  };
}
