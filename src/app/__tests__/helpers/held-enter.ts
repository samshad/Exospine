/** A held Enter as a browser repeats it, for tests in jsdom (#987). */
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

// jsdom stamps events with the date, a browser with the page's clock.
const stamp = (event: Event) => {
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
};

/** Stamps every `keydown` of the file's tests as a browser does. */
export function stampKeys() {
  beforeEach(() => {
    window.addEventListener('keydown', stamp, true);
  });
  afterEach(() => {
    window.removeEventListener('keydown', stamp, true);
  });
}

const isSubmitButton = (element: Element): element is HTMLButtonElement | HTMLInputElement =>
  (element instanceof HTMLButtonElement && element.type === 'submit') ||
  (element instanceof HTMLInputElement && (element.type === 'submit' || element.type === 'image'));

/** What Enter in a field does: a click of the form's default button, if it is not disabled. */
function sendForm(form: HTMLFormElement) {
  const button = Array.from(form.elements).find(isSubmitButton);
  if (button === undefined) form.requestSubmit();
  // A button inside a disabled fieldset is off too, which `disabled` alone does not say.
  else if (!button.matches(':disabled')) button.click();
}

/**
 * One repeat of the held Enter: a `keydown` with `repeat` on whatever has the focus, and, unless it
 * was refused, a press of the button or a send of the form of the field.
 */
function repeatEnter() {
  const target = document.activeElement ?? document.body;
  const taken = fireEvent.keyDown(target, { key: 'Enter', repeat: true });
  if (!taken) return;
  act(() => {
    if (target instanceof HTMLButtonElement) target.click();
    else if (target instanceof HTMLInputElement && target.form !== null) sendForm(target.form);
  });
}

export const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

export async function repeatSeveralTimes() {
  for (let i = 0; i < 4; i += 1) {
    repeatEnter();
    await wait(200);
  }
}
