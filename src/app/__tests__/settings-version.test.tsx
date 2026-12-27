/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_VERSION } from '@/shared/lib/app-version';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

/** The real version in package.json (ADR 0026), so a wrong build define cannot pass. */
const PACKAGE_VERSION = (
  JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'package.json'), 'utf8')) as {
    version: string;
  }
).version;

function mockClipboard(writeText: () => Promise<void>) {
  const spy = vi.fn(writeText);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: spy } });
  return spy;
}

describe('Settings version line', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the app version from package.json', () => {
    expect(PACKAGE_VERSION).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/);
    expect(APP_VERSION).toBe(PACKAGE_VERSION);
  });

  it('ends Settings with the version line and copies it with the toast Copied <version>', async () => {
    const user = userEvent.setup();
    const writeText = mockClipboard(() => Promise.resolve());
    renderApp({ path: '/settings', seed: ONBOARDED });

    const line = await screen.findByRole('button', { name: `Copy version ${PACKAGE_VERSION}` });
    expect(line).toHaveTextContent(`Exospine ${PACKAGE_VERSION}`);
    const clear = screen.getByRole('button', { name: 'Clear This Device' });
    expect(clear.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(line);

    expect(writeText).toHaveBeenCalledWith(PACKAGE_VERSION);
    expect((await screen.findAllByText(`Copied ${PACKAGE_VERSION}`)).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it("toasts Couldn't copy. Try again. when the clipboard refuses", async () => {
    const user = userEvent.setup();
    mockClipboard(() => Promise.reject(new Error('denied')));
    renderApp({ path: '/settings', seed: ONBOARDED });

    await user.click(
      await screen.findByRole('button', { name: `Copy version ${PACKAGE_VERSION}` }),
    );

    expect((await screen.findAllByText("Couldn't copy. Try again.")).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.queryByText(`Copied ${PACKAGE_VERSION}`)).not.toBeInTheDocument();
  });
});
