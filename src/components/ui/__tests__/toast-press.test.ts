import { expect, it } from 'vitest';

import { keepOpenOnToastPress } from '../toast-press';

type OutsideEvent = Parameters<ReturnType<typeof keepOpenOnToastPress>>[0];

/** Whether a dialog stays open when `pressed` was pressed. */
function staysOpen(pressed: Element): boolean {
  const event = new CustomEvent('outside', { cancelable: true });
  pressed.addEventListener('outside', (outside) => {
    keepOpenOnToastPress()(outside as OutsideEvent);
  });
  pressed.dispatchEvent(event);
  return event.defaultPrevented;
}

it('keeps a dialog open for a toast that faded out under the finger, and not for other things', () => {
  // On touch the dialog hears of a press when the finger lifts: by then the toast has left the page.
  const toast = document.createElement('li');
  toast.setAttribute('data-sonner-toast', '');
  expect(staysOpen(toast.appendChild(document.createElement('div')))).toBe(true);
  expect(staysOpen(document.createElement('div'))).toBe(false);
});
