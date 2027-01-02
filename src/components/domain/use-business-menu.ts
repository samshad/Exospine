import { type MouseEvent, useRef, useState } from 'react';
import { toast } from 'sonner';

import { loadBusinessMenu } from './load-business-menu';

interface Opened {
  Menu: Awaited<ReturnType<typeof loadBusinessMenu>>;
  byKeyboard: boolean;
}

/** Loads the Business menu on the first press of its button. */
export function useBusinessMenu() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const loading = useRef(false);

  async function load(button: HTMLButtonElement, byKeyboard: boolean) {
    loading.current = true;
    try {
      const Menu = await loadBusinessMenu();
      // Someone who went elsewhere meanwhile gets no menu. A button that is gone has no focus either.
      if (document.activeElement === button) setOpened({ Menu, byKeyboard });
    } catch {
      toast.error('Could not open the list of Books. Try again.');
    } finally {
      loading.current = false;
    }
  }

  function press(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    // Safari does not focus a button on a click.
    button.focus();
    if (!loading.current) void load(button, event.detail === 0);
  }

  return { opened, press };
}
