import { onTestFinished } from 'vitest';

/** From now on a button that turns off loses the focus, as in a browser; jsdom leaves it there. */
export function dropDisabledFocus(): void {
  const observer = new MutationObserver(() => {
    const focused = document.activeElement;
    if (!(focused instanceof HTMLButtonElement) || !focused.disabled) return;
    // jsdom does not blur a disabled button either.
    focused.disabled = false;
    focused.blur();
    focused.disabled = true;
  });
  observer.observe(document.body, { subtree: true, attributeFilter: ['disabled'] });
  onTestFinished(() => {
    observer.disconnect();
  });
}
