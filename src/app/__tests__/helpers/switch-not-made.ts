import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen } from '@testing-library/react';
import { expect } from 'vitest';

import { queryEditor } from './kept-editor';

export const NOT_MADE_TEXT = 'This entry changed since. It was not made a transfer.';
const LOAD_ERROR = 'Could not open the entry. Try again.';

/** Watches the page from here on; the returned function says whether the load error ever showed. */
export function watchLoadError(): () => boolean {
  let shown = false;
  const observer = new MutationObserver(() => {
    shown ||= document.body.textContent.includes(LOAD_ERROR);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => {
    observer.disconnect();
    return shown;
  };
}

/** The editor is closed, the reason is on screen once, and nothing was called saved. */
export async function expectToldOnce(flashed: () => boolean) {
  expect(await screen.findByText(NOT_MADE_TEXT)).toBeVisible();
  expect(screen.getAllByText(NOT_MADE_TEXT)).toHaveLength(1);
  expect(queryEditor()).toBeNull();
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  expect(flashed()).toBe(false);
}
