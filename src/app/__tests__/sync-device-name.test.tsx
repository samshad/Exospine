/**
 * Plan §8 ("1 to 40 characters, trimmed"), §11 ("The Device name keeps what was typed until it is
 * saved or the page is left") and §13, row Data & Backup (QB2). The error texts are those of the
 * Frontend report.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { deleteMany, numbered } from '../../db/__tests__/helpers/sync-scenarios';
import { getDevicePreference } from '../../db/repositories/device-preferences-repository';
import { syncSection } from './helpers/sign-in-screen';
import { DATA, openApp, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const EMPTY = 'Enter a name for this device.';
const LONG = 'Use 40 characters or fewer.';
const FORTY = 'Kitchen tablet by the window, left shelf';

const stored = (device: Device) => getDevicePreference(device.database.client, 'syncDeviceName');

async function nameForm() {
  const section = await syncSection();
  const field = await within(section).findByLabelText('Device name', {}, SLOW);
  await waitFor(() => {
    expect(field).not.toHaveDisplayValue('');
    expect(field).toBeEnabled();
  }, SLOW);
  return { section, field, save: within(section).getByRole('button', { name: 'Save' }) };
}

/** `b` with Data & Backup open, `/overview` behind it. jsdom is no named browser (§8). */
async function opened() {
  const b = await world.device({ seed: [entryStatement('rent')] });
  const app = await openApp(b, DATA, { from: '/overview' });
  const user = userEvent.setup();
  const form = await nameForm();
  expect(form.field).toHaveDisplayValue('This browser');
  expect(await stored(b)).toBe('This browser');
  const type = async (text: string) => {
    await user.clear(form.field);
    if (text !== '') await user.type(form.field, text);
  };
  return { b, app, user, type, ...form };
}

async function savedAs(b: Device, name: string) {
  await waitFor(async () => {
    expect(await stored(b)).toBe(name);
  }, SLOW);
  await waitFor(() => {
    expect(screen.getByLabelText('Device name')).toHaveDisplayValue(name);
  }, SLOW);
}

describe('§8 a Device name is 1 to 40 characters, trimmed', () => {
  it.each([
    { what: 'spaces around it', typed: '  Kitchen tablet  ', name: 'Kitchen tablet' },
    { what: 'one character', typed: 'K', name: 'K' },
    { what: '40 characters', typed: FORTY, name: FORTY },
    { what: '40 characters and spaces around', typed: `  ${FORTY}  `, name: FORTY },
  ])('$what is saved', async ({ typed, name }) => {
    expect(FORTY).toHaveLength(40);
    const { b, user, type, save, section } = await opened();

    await type(typed);
    await user.click(save);

    await savedAs(b, name);
    expect(within(section).queryByText(EMPTY)).not.toBeInTheDocument();
    expect(within(section).queryByText(LONG)).not.toBeInTheDocument();
  });

  it.each([
    { what: 'an empty name', typed: '', says: EMPTY },
    { what: 'only spaces', typed: '   ', says: EMPTY },
    { what: '41 characters', typed: `${FORTY}s`, says: LONG },
  ])('$what is refused, and stays as typed', async ({ typed, says }) => {
    const { b, user, type, field, save, section } = await opened();

    await type(typed);
    await user.click(save);

    expect(await within(section).findByText(says, {}, SLOW)).toBeInTheDocument();
    await b.quiet();
    expect(field).toHaveDisplayValue(typed);
    expect(await stored(b)).toBe('This browser');
  });

  it('the other Device is told the saved name', async () => {
    const ids = numbered(22);
    const a = await world.device({ seed: ids.map((id) => entryStatement(id)) });
    const b = await world.device();
    const app = await openApp(a, DATA);
    const user = userEvent.setup();
    const { field, save } = await nameForm();

    await user.clear(field);
    await user.type(field, 'Kitchen tablet');
    await user.click(save);
    await savedAs(a, 'Kitchen tablet');
    await act(async () => {
      await deleteMany(a, ids.slice(0, 21));
      await a.quiet();
      await b.check();
    });

    expect(b.status().notices).toEqual([{ kind: 'brake', count: 21, device: 'Kitchen tablet' }]);
    expect(app.calls).toEqual([]);
  });
});

describe('§11 and §13 the typed name is kept until it is saved or the page is left', () => {
  it('stays while Sync uploads and a merge arrives', async () => {
    const { b, type, field } = await opened();
    const a = await world.device();
    await type('Half typ');

    await act(async () => {
      await a.save('entry:tea', [entryStatement('tea')]);
      await a.quiet();
      await b.check();
    });

    expect(await b.query('SELECT id FROM entries')).toHaveLength(2);
    expect(screen.getByLabelText('Device name')).toBe(field);
    expect(field).toHaveDisplayValue('Half typ');
    expect(await stored(b)).toBe('This browser');
  });

  const LEFT = [
    {
      how: 'Back',
      leave: async (app: Awaited<ReturnType<typeof opened>>['app']) => {
        await act(async () => app.router.navigate(-1));
        await waitFor(() => {
          expect(app.router.state.location.pathname).toBe('/overview');
        }, SLOW);
        await act(async () => app.router.navigate(DATA));
      },
    },
    {
      how: 'Reload',
      leave: (app: Awaited<ReturnType<typeof opened>>['app']) => act(() => app.reload()),
    },
  ];

  it.each(LEFT)('$how: a saved name stays', async ({ leave }) => {
    const { b, app, user, type, save } = await opened();
    await type('Kitchen tablet');
    await user.click(save);
    await savedAs(b, 'Kitchen tablet');

    await leave(app);

    const { field } = await nameForm();
    expect(field).toHaveDisplayValue('Kitchen tablet');
    expect(await stored(b)).toBe('Kitchen tablet');
  });

  it.each(LEFT)('$how: a name that was not saved is gone', async ({ leave }) => {
    const { b, app, type } = await opened();
    await type('Kitchen tablet');

    await leave(app);

    const { field } = await nameForm();
    expect(field).toHaveDisplayValue('This browser');
    expect(await stored(b)).toBe('This browser');
  });
});

const UP_TO_DATE = /^Up to date\. Last upload /;

const statusText = async () =>
  (await within(await syncSection()).findByText(UP_TO_DATE, {}, SLOW)).textContent;

describe('§13 Data & Backup untouched: "Same status and notices"', () => {
  it.each(['Back', 'Reload'])('%s shows the same status, and no notice', async (how) => {
    const { b, app } = await opened();
    await b.quiet();
    const before = await statusText();

    if (how === 'Reload') await act(() => app.reload());
    else {
      await act(async () => app.router.navigate(-1));
      await act(async () => app.router.navigate(DATA));
    }

    expect((await nameForm()).field).toHaveDisplayValue('This browser');
    expect(await statusText()).toBe(before);
    expect(b.status().notices).toEqual([]);
  });
});
