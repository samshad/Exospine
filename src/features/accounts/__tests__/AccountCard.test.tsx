import { TooltipProvider } from '@/components/ui/tooltip';
import type { AccountId, CurrencyCode } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { AccountCard } from '../components/AccountCard';
import type { AccountCardData } from '../model/account-cards';

const CARD: AccountCardData = {
  id: 'chq' as AccountId,
  name: 'Chequing',
  currency: 'CAD' as CurrencyCode,
  colour: null,
  lastFour: 'Direct',
  balance: 0,
  entryLabel: '0 recorded entries',
  isDefault: false,
  isPrimary: false,
  isClosed: false,
  bookId: null,
};

function show(over: Partial<AccountCardData>) {
  render(
    <MemoryRouter>
      <TooltipProvider>
        <ul>
          <AccountCard
            card={{ ...CARD, ...over }}
            books={[]}
            defaultAccountName="Cash"
            onMakePrimary={vi.fn()}
            onClose={vi.fn()}
          />
        </ul>
      </TooltipProvider>
    </MemoryRouter>,
  );
}

describe('AccountCard', () => {
  it('links card tap and "View Entries" to filtered Entries, and "Details" on open and Closed cards', () => {
    show({});
    expect(screen.getByRole('link', { name: 'Chequing' })).toHaveAttribute(
      'href',
      '/entries?account=chq',
    );
    expect(screen.getByRole('link', { name: 'View Entries' })).toHaveAttribute(
      'href',
      '/entries?account=chq',
    );
    expect(screen.getByRole('link', { name: 'Details' })).toHaveAttribute('href', '/accounts/chq');
  });

  it('links "Details" and "View Entries" on a Closed Account', () => {
    show({ isClosed: true });
    expect(screen.getByRole('link', { name: 'View Entries' })).toHaveAttribute(
      'href',
      '/entries?account=chq',
    );
    expect(screen.getByRole('link', { name: 'Details' })).toHaveAttribute('href', '/accounts/chq');
  });

  it('links "Edit" to the editor on an open Account', () => {
    show({});
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/accounts/chq/edit',
    );
  });

  it('links "Info" to the editor on a Closed Account', () => {
    show({ isClosed: true });
    expect(screen.getByRole('link', { name: 'Info' })).toHaveAttribute(
      'href',
      '/accounts/chq/edit',
    );
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('explains the Primary badge', async () => {
    show({ isPrimary: true });
    await userEvent.hover(screen.getByText('Primary'));
    expect(
      (
        await screen.findAllByText(
          'Primary account \u2014 preselected for new entries on this device',
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it('explains the Default Account badge', async () => {
    show({ isDefault: true });
    await userEvent.hover(screen.getByText('Default Account'));
    expect(
      (
        await screen.findAllByText(
          "Built-in; can't be closed or deleted. Closed accounts' entries can be copied here.",
        )
      ).length,
    ).toBeGreaterThan(0);
  });
});
