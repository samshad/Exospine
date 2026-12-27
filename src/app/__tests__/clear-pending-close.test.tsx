import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderApp } from './helpers/render-app';
import { confirmClear, faultyApp, isClear } from './helpers/restore-clear-app';

describe('A Clear This Device that is on its way (#688)', () => {
  it('keeps the typed CLEAR through Escape, so it is there when the clear fails', async () => {
    const user = userEvent.setup();
    const app = faultyApp();
    renderApp({ path: '/settings', start: app.start });
    await screen.findByRole('button', { name: 'Clear This Device' });
    let fail: () => void = () => undefined;
    const held = new Promise<void>((_, reject) => {
      fail = () => {
        reject(new Error('disk full'));
      };
    });
    app.control.on = (s) => (isClear(s) ? held : undefined);
    await confirmClear(user);
    await screen.findByRole('button', { name: 'Clearing…' });

    await user.keyboard('{Escape}');
    fail();

    await screen.findByRole('button', { name: 'Clear This Device' });
    expect(screen.getByLabelText('Type CLEAR to confirm')).toHaveValue('CLEAR');
  });
});
