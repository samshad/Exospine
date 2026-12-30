import { saveKeys, startDatabase, type Statement } from '@/db';
import {
  accountStatement,
  createMemoryClient,
  createMemoryStorage,
  fixedOwnership,
  testAccount,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { AccountId, CurrencyCode } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

describe('Formatting & Regional (/settings/formatting)', () => {
  it('renders Main Currency with Q11 note, live Preview, and all regional controls', async () => {
    renderApp({ path: '/settings/formatting', seed: ONBOARDED });

    expect(
      await screen.findByRole('heading', { name: 'Formatting & Regional' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Display order only — existing accounts and entries stay in their own currencies.',
      ),
    ).toBeInTheDocument();

    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(within(preview).getByText('$1,234.56 CAD')).toBeInTheDocument();
    expect(within(preview).getByText('13%')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '1,234.56' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1.234,56' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 234,56' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Custom…' })).toBeInTheDocument();

    expect(screen.getByRole('switch', { name: 'Short numbers' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
  });

  it('persists Main Currency, number format, symbol position, short numbers, percent, time, and week start and propagates to AmountInput', async () => {
    const user = userEvent.setup();
    const client = await createMemoryClient();
    const storage = createMemoryStorage();
    let seeded = false;
    const start = async () => {
      const result = await startDatabase({
        checkSupport: () => Promise.resolve({ ok: true, value: true }),
        ownership: fixedOwnership(),
        openClient: () => Promise.resolve(client),
        requestPersistence: () => Promise.resolve(),
        storage,
        login: createFakeLoginPort(),
        drive: openFakeDrive,
      });
      if (result.kind === 'ready' && !seeded) {
        seeded = true;
        await result.database.tracker.write(saveKeys.preference('seed'), ONBOARDED);
      }
      return result;
    };

    const first = renderApp({ path: '/settings/formatting', start });

    expect(
      await screen.findByRole('heading', { name: 'Formatting & Regional' }),
    ).toBeInTheDocument();

    // Main Currency -> USD
    const search = screen.getByRole('searchbox', { name: 'Search currencies' });
    await user.type(search, 'USD');
    await user.click(screen.getByRole('radio', { name: /USD/ }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();

    // Number format -> 1.234,56
    await user.click(screen.getByRole('button', { name: '1.234,56' }));
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('$1.234,56 USD')).toBeInTheDocument();

    // Symbol position -> After
    const symbolGroup = screen.getByRole('radiogroup', { name: 'Symbol position' });
    await user.click(within(symbolGroup).getByRole('radio', { name: 'After' }));
    expect(await within(preview).findByText('1.234,56 $ USD')).toBeInTheDocument();

    // Short numbers -> on
    await user.click(screen.getByRole('switch', { name: 'Short numbers' }));
    expect(await within(preview).findByText('1,2K $ USD')).toBeInTheDocument();

    // Percentage precision -> 2 decimals
    const percentGroup = screen.getByRole('radiogroup', { name: 'Percentage precision' });
    await user.click(within(percentGroup).getByRole('radio', { name: '2 decimals' }));
    expect(await within(preview).findByText('12,50%')).toBeInTheDocument();

    // Time format -> 24-hour
    const timeGroup = screen.getByRole('radiogroup', { name: 'Time format' });
    await user.click(within(timeGroup).getByRole('radio', { name: '24-hour' }));

    // First day of week -> Monday
    const weekGroup = screen.getByRole('radiogroup', { name: 'First day of week' });
    await user.click(within(weekGroup).getByRole('radio', { name: 'Monday' }));

    // Unmount and re-open at /settings/formatting on the same DB to verify persistence
    first.unmount();
    renderApp({ path: '/settings/formatting', start });

    const reloadedPreview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(reloadedPreview).findByText('1,2K $ USD')).toBeInTheDocument();
    expect(within(reloadedPreview).getByText('12,50%')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1.234,56' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      within(screen.getByRole('radiogroup', { name: 'Time format' })).getByRole('radio', {
        name: '24-hour',
      }),
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      within(screen.getByRole('radiogroup', { name: 'First day of week' })).getByRole('radio', {
        name: 'Monday',
      }),
    ).toHaveAttribute('aria-checked', 'true');

    // Propagates to AmountInput on /entries/new
    await user.click(screen.getByRole('link', { name: 'Entries' }));
    await user.click(await screen.findByRole('link', { name: 'New Entry' }));
    expect(await screen.findByText('Use , for decimals')).toBeInTheDocument();
  });

  it('validates CustomSeparatorDialog inputs, disables Save when invalid, shows live preview, and formats Custom (none / ,)', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/formatting', seed: ONBOARDED });

    await user.click(await screen.findByRole('button', { name: 'Custom…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Custom number format' });
    expect(
      within(dialog).getByText('Choose single-character separators for amounts.'),
    ).toBeInTheDocument();

    const thousandsInput = within(dialog).getByLabelText('Thousands separator');
    const decimalInput = within(dialog).getByLabelText('Decimal separator');
    const saveButton = within(dialog).getByRole('button', { name: 'Save' });

    // Empty decimal -> error + Save disabled
    await user.clear(decimalInput);
    expect(within(dialog).getByText('Decimal separator cannot be empty.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Same separator -> error + Save disabled
    await user.type(decimalInput, ',');
    expect(
      within(dialog).getByText('Thousands and decimal separators must be different.'),
    ).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Invalid digit/sign -> error + Save disabled
    await user.clear(thousandsInput);
    await user.type(thousandsInput, '+');
    expect(
      within(dialog).getByText('Use a single non-digit symbol (not +, -, *, /).'),
    ).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Valid empty thousands + comma decimal -> live preview + Save enabled
    await user.clear(thousandsInput);
    expect(saveButton).toBeEnabled();
    expect(within(dialog).getByText('$1234,56 CAD')).toBeInTheDocument();

    await user.click(saveButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Custom (none / ,)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('creates, edits, and deletes an unused Custom Currency and propagates to CurrencyPicker', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/formatting', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Custom Currencies' })).toBeInTheDocument();
    expect(screen.getByText('No custom currencies yet.')).toBeInTheDocument();

    // Create XYZ
    await user.click(screen.getByRole('button', { name: 'Add custom currency' }));
    const addDialog = await screen.findByRole('dialog', { name: 'Add custom currency' });
    await user.type(within(addDialog).getByLabelText('Code'), 'xyz');
    await user.type(within(addDialog).getByLabelText('Name'), 'Custom Dollar');
    await user.type(within(addDialog).getByLabelText('Symbol'), '¤');
    await user.click(within(addDialog).getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const customList = await screen.findByRole('list', { name: 'Custom Currencies' });
    expect(within(customList).getByText('Custom Dollar')).toBeInTheDocument();
    expect(within(customList).getByText('XYZ')).toBeInTheDocument();

    // Propagates immediately to CurrencyPicker
    const search = screen.getByRole('searchbox', { name: 'Search currencies' });
    await user.type(search, 'XYZ');
    expect(screen.getByRole('radio', { name: /XYZ.*Custom Dollar/ })).toBeInTheDocument();

    // Edit unused XYZ (Code and Decimal places are enabled)
    await user.click(screen.getByRole('button', { name: 'Edit XYZ' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Edit custom currency' });
    // Both fields stay locked until the usage read finishes.
    await waitFor(() => {
      expect(within(editDialog).getByLabelText('Code')).toBeEnabled();
      expect(within(editDialog).getByLabelText('Decimal places')).toBeEnabled();
    });

    const nameInput = within(editDialog).getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Gold Ounce');
    const symbolInput = within(editDialog).getByLabelText('Symbol');
    await user.clear(symbolInput);
    await user.type(symbolInput, 'au');
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await within(customList).findByText('Gold Ounce')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /XYZ.*Gold Ounce/ })).toBeInTheDocument();

    // Delete unused XYZ
    await user.click(screen.getByRole('button', { name: 'Delete XYZ' }));
    expect(await screen.findByText('No custom currencies yet.')).toBeInTheDocument();
  });

  it('validates CustomCurrencyDialog inputs (invalid code, duplicate ISO/custom code, decimal places outside 0..8)', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/formatting', seed: ONBOARDED });

    await user.click(await screen.findByRole('button', { name: 'Add custom currency' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add custom currency' });
    const codeInput = within(dialog).getByLabelText('Code');
    const expInput = within(dialog).getByLabelText('Decimal places');
    const saveButton = within(dialog).getByRole('button', { name: 'Save' });

    expect(saveButton).toBeDisabled();

    // Invalid code
    await user.type(codeInput, 'A');
    expect(within(dialog).getByText('Code must be 2–10 letters or digits.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Duplicate ISO code
    await user.clear(codeInput);
    await user.type(codeInput, 'USD');
    expect(within(dialog).getByText('That currency code already exists.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Valid code, invalid decimal places (9 and -1)
    await user.clear(codeInput);
    await user.type(codeInput, 'XYZ');
    await user.clear(expInput);
    await user.type(expInput, '9');
    expect(within(dialog).getByText('Decimal places must be between 0 and 8.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    await user.clear(expInput);
    await user.type(expInput, '-1');
    expect(within(dialog).getByText('Decimal places must be between 0 and 8.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    // Valid 3 decimal places -> Save enabled
    await user.clear(expInput);
    await user.type(expInput, '3');
    expect(saveButton).toBeEnabled();
    await user.click(saveButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Duplicate custom code
    await user.click(screen.getByRole('button', { name: 'Add custom currency' }));
    const secondDialog = await screen.findByRole('dialog', { name: 'Add custom currency' });
    await user.type(within(secondDialog).getByLabelText('Code'), 'xyz');
    expect(
      within(secondDialog).getByText('That currency code already exists.'),
    ).toBeInTheDocument();
    expect(within(secondDialog).getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('refuses deleting an in-use Custom Currency, locks code/exponent while allowing name/symbol edits, and updates formatted amounts live', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/formatting', seed: ONBOARDED });

    await user.click(await screen.findByRole('button', { name: 'Add custom currency' }));
    const addDialog = await screen.findByRole('dialog', { name: 'Add custom currency' });
    await user.type(within(addDialog).getByLabelText('Code'), 'XYZ');
    await user.type(within(addDialog).getByLabelText('Name'), 'Custom Dollar');
    await user.type(within(addDialog).getByLabelText('Symbol'), '¤');
    await user.click(within(addDialog).getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Select XYZ as Main Currency -> Preview reflects it immediately
    const search = screen.getByRole('searchbox', { name: 'Search currencies' });
    await user.type(search, 'XYZ');
    await user.click(screen.getByRole('radio', { name: /XYZ.*Custom Dollar/ }));

    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('¤1,234.56 XYZ')).toBeInTheDocument();

    // Attempt delete while in use -> refusal message shown, currency stays
    await user.click(screen.getByRole('button', { name: 'Delete XYZ' }));
    expect(await screen.findByText('Not deleted: it is in use.')).toBeInTheDocument();
    const customList = screen.getByRole('list', { name: 'Custom Currencies' });
    expect(within(customList).getByText('Custom Dollar')).toBeInTheDocument();

    // Edit while in use -> Code and Decimal places locked, Name and Symbol editable
    await user.click(screen.getByRole('button', { name: 'Edit XYZ' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Edit custom currency' });
    expect(
      await within(editDialog).findByText(
        'Code and decimal places are locked while this currency is in use.',
      ),
    ).toBeInTheDocument();
    expect(within(editDialog).getByLabelText('Code')).toBeDisabled();
    expect(within(editDialog).getByLabelText('Decimal places')).toBeDisabled();

    const nameInput = within(editDialog).getByLabelText('Name');
    const symbolInput = within(editDialog).getByLabelText('Symbol');
    expect(nameInput).toBeEnabled();
    expect(symbolInput).toBeEnabled();

    await user.clear(nameInput);
    await user.type(nameInput, 'Star Credits');
    await user.clear(symbolInput);
    await user.type(symbolInput, '★');
    await user.click(within(editDialog).getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await within(preview).findByText('★1,234.56 XYZ')).toBeInTheDocument();
    expect(within(customList).getByText('Star Credits')).toBeInTheDocument();
  });

  it('lists the Main Currency, then Account currencies A to Z, then the rest in the Main Currency picker', async () => {
    const account = (id: string, currency: string): Statement =>
      accountStatement(
        testAccount({ id: id as AccountId, name: id, currency: currency as CurrencyCode }),
      );
    renderApp({
      path: '/settings/formatting',
      seed: [...ONBOARDED, account('a-jpy', 'JPY'), account('a-eur', 'EUR')],
    });

    await screen.findByRole('heading', { name: 'Formatting & Regional' });
    const picker = screen.getByRole('group', { name: 'Currencies' });
    await waitFor(() => {
      const codes = within(picker)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent.slice(0, 3));
      expect(codes.slice(0, 3)).toEqual(['CAD', 'EUR', 'JPY']);
    });
  });
});
