import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { moneyText } from '@/test/money-text';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const CHEQUING = accountStatement(
  testAccount({ id: 'chq' as AccountId, name: 'Chequing', sortOrder: 2 }),
);

async function openEditor(seed: readonly Statement[] = ONBOARDED) {
  const { router } = renderApp({ path: '/entries', seed });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const [link] = await screen.findAllByRole('link', { name: 'New Entry' });
  if (!link) throw new Error('no New Entry link');
  await user.click(link);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog, router };
}

describe('Entry editor', () => {
  it('records an expense and shows it under Today', async () => {
    const { user, dialog } = await openEditor();
    await user.type(within(dialog).getByLabelText('Amount'), '12.50+3.20');
    expect(within(dialog).getByText('= 15.70')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Today · Dec 12')).toBeInTheDocument();
    expect(screen.getAllByText(moneyText('−$15.70 CAD')).length).toBeGreaterThan(0);
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('saves and adds another, keeping mode, Account and date', async () => {
    const { user, dialog } = await openEditor([...ONBOARDED, CHEQUING]);
    const account = () => within(dialog).getByRole('combobox', { name: 'Account' });
    const date = () => within(dialog).getByLabelText('Pick a date');
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    expect(account()).toHaveTextContent('Cash');
    await user.click(account());
    await user.click(await screen.findByRole('option', { name: /Chequing/ }));
    expect(date()).toHaveValue('2026-12-12');
    fireEvent.change(date(), { target: { value: '2026-12-05' } });
    await user.type(within(dialog).getByLabelText('Amount'), '20');
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await screen.findByText('Entry saved')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByLabelText('Amount')).toHaveFocus();
    expect(account()).toHaveTextContent('Chequing');
    expect(date()).toHaveValue('2026-12-05');
    expect(within(dialog).getByRole('tab', { name: 'Income' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(dialog).getByRole('button', { name: 'Salary' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await user.type(within(dialog).getByLabelText('Amount'), '35');
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText(moneyText('+$20.00 CAD'))).toBeInTheDocument();
    expect(screen.getByText(moneyText('+$35.00 CAD'))).toBeInTheDocument();
  });

  it('clears the Category when the mode changes kind', async () => {
    const { user, dialog } = await openEditor();
    const chip = within(dialog).getByRole('button', { name: 'Groceries' });
    await user.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    expect(within(dialog).queryByRole('button', { name: 'Groceries' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('tab', { name: 'Expense' }));
    expect(within(dialog).getByRole('button', { name: 'Groceries' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('shows each error under its field and focuses the first', async () => {
    const { user, dialog } = await openEditor();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Enter an amount above zero')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a category')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Amount')).toHaveFocus();

    const amount = within(dialog).getByLabelText('Amount');
    const cases: [string, string][] = [
      ['1.234', 'CAD amounts can have at most 2 decimals'],
      ['5/0', "You can't divide by zero"],
      ['12+', 'Enter a number, or a sum like 12.50+3.20'],
      ['99999999999999999', 'This amount is too large'],
    ];
    for (const [text, message] of cases) {
      await user.clear(amount);
      await user.type(amount, text);
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      expect(within(dialog).getByText(message)).toBeInTheDocument();
    }
  });

  it('shows the Entries page behind the editor on a direct visit', async () => {
    renderApp({ path: '/entries/new', seed: ONBOARDED });
    expect(await screen.findByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Entries', hidden: true })).toBeInTheDocument();
  });

  describe('discard prompt', () => {
    it('closes an untouched editor at once', async () => {
      const { user, dialog } = await openEditor();
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    });

    it('asks after typing, whether closed by X, Escape, Cancel or Back', async () => {
      const { user, dialog } = await openEditor();
      await user.type(within(dialog).getByLabelText('Amount'), '5');
      const closers: (() => Promise<void>)[] = [
        () => user.click(within(dialog).getByRole('button', { name: 'Close editor' })),
        () => user.keyboard('{Escape}'),
        () => user.click(within(dialog).getByRole('button', { name: 'Cancel' })),
      ];
      for (const close of closers) {
        await close();
        const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
        expect(within(prompt).getByText('You have unsaved changes in this entry.')).toBeVisible();
        expect(within(prompt).getByRole('button', { name: 'Keep Editing' })).toHaveFocus();
        await user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
        await waitFor(() => {
          expect(
            screen.queryByRole('dialog', { name: 'Discard changes?' }),
          ).not.toBeInTheDocument();
        });
        expect(within(dialog).getByLabelText('Amount')).toHaveValue('5');
      }
    });

    it('asks on a browser Back, keeps values, and Discard closes', async () => {
      const { user, dialog, router } = await openEditor();
      await user.type(within(dialog).getByLabelText('Amount'), '7');
      await router.navigate(-1);
      const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
      await user.click(within(prompt).getByRole('button', { name: 'Keep Editing' }));
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('7');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await user.click(
        within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole(
          'button',
          { name: 'Discard' },
        ),
      );
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
      });
      expect(router.state.location.pathname).toBe('/entries');
    });

    it('does not ask after Save & add another', async () => {
      const { user, dialog } = await openEditor();
      await user.type(within(dialog).getByLabelText('Amount'), '9');
      await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
      await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
      await waitFor(() => {
        expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
      });
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    });

    it('does not ask when Save closes the editor', async () => {
      const { user, dialog } = await openEditor();
      await user.type(within(dialog).getByLabelText('Amount'), '4');
      await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
      });
      expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    });
  });

  describe('Primary Account preselection', () => {
    const WITH_PRIMARY: readonly Statement[] = [
      ...ONBOARDED,
      CHEQUING,
      {
        sql: "INSERT OR REPLACE INTO device_preferences (key, value) VALUES ('primaryAccountId', 'chq')",
        params: [],
      },
    ];

    it('preselects the Primary Account on /entries/new', async () => {
      renderApp({ path: '/entries/new', seed: WITH_PRIMARY });
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      expect(await within(dialog).findByRole('combobox', { name: 'Account' })).toHaveTextContent(
        'Chequing',
      );
    });

    it('prefers ?account= over Primary when it names an open Account', async () => {
      renderApp({ path: '/entries/new?account=default', seed: WITH_PRIMARY });
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      expect(await within(dialog).findByRole('combobox', { name: 'Account' })).toHaveTextContent(
        'Cash',
      );
    });

    it('preselects the Primary Account as From on /entries/new?mode=transfer', async () => {
      renderApp({ path: '/entries/new?mode=transfer', seed: WITH_PRIMARY });
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      expect(await within(dialog).findByRole('combobox', { name: 'From' })).toHaveTextContent(
        'Chequing',
      );
    });

    it('prefers ?from= over Primary when it names an open Account', async () => {
      renderApp({ path: '/entries/new?mode=transfer&from=default', seed: WITH_PRIMARY });
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      expect(await within(dialog).findByRole('combobox', { name: 'From' })).toHaveTextContent(
        'Cash',
      );
    });
  });
});
