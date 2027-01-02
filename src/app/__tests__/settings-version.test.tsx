import { VERSION_AND_BUILD } from '@/shared/lib/app-version';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

function mockClipboard(writeText: () => Promise<void>) {
  const spy = vi.fn(writeText);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: spy } });
  return spy;
}

describe('Settings version line', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ends Settings with the version line and copies it with the toast Copied <version and build>', async () => {
    const user = userEvent.setup();
    const writeText = mockClipboard(() => Promise.resolve());
    renderApp({ path: '/settings', seed: ONBOARDED });

    const line = await screen.findByRole('button', { name: `Copy version ${VERSION_AND_BUILD}` });
    expect(line.textContent).toBe(`Exospine ${VERSION_AND_BUILD}`);
    const clear = screen.getByRole('button', { name: 'Clear This Device' });
    expect(clear.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const settingsText = screen.getByRole('main').textContent;
    expect(settingsText.endsWith(`Exospine ${VERSION_AND_BUILD}`)).toBe(true);

    await user.click(line);

    expect(writeText).toHaveBeenCalledExactlyOnceWith(VERSION_AND_BUILD);
    expect(
      (await screen.findAllByText(`Copied ${VERSION_AND_BUILD}`)).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('copies the version line with Enter', async () => {
    const user = userEvent.setup();
    const writeText = mockClipboard(() => Promise.resolve());
    renderApp({ path: '/settings', seed: ONBOARDED });

    const line = await screen.findByRole('button', { name: `Copy version ${VERSION_AND_BUILD}` });
    line.focus();
    await user.keyboard('{Enter}');

    expect(writeText).toHaveBeenCalledExactlyOnceWith(VERSION_AND_BUILD);
  });

  it("toasts Couldn't copy. Try again. when the clipboard refuses", async () => {
    const user = userEvent.setup();
    mockClipboard(() => Promise.reject(new Error('denied')));
    renderApp({ path: '/settings', seed: ONBOARDED });

    await user.click(
      await screen.findByRole('button', { name: `Copy version ${VERSION_AND_BUILD}` }),
    );

    expect((await screen.findAllByText("Couldn't copy. Try again.")).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.queryByText(`Copied ${VERSION_AND_BUILD}`)).not.toBeInTheDocument();
  });
});
