// @vitest-environment jsdom
import type { Statement } from '@/db';
import { getTaxEnabled, setTaxEnabledStatement } from '@/db/repositories/settings-repository';
import type * as SettingsRepository from '@/db/repositories/settings-repository';
import { utcMillis } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/db/repositories/settings-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof SettingsRepository>();
  return {
    ...actual,
    getTaxEnabled: vi.fn(actual.getTaxEnabled),
    setTaxEnabledStatement: vi.fn(actual.setTaxEnabledStatement),
  };
});

const LEDGER = '/reports/monthly-ledger';
const TAX = '/reports/tax';
const NOVEMBER = 'November 2026 Monthly Spending List (0 entries)';
const NOVEMBER_TAX_ON = 'November 2026 Monthly Spending List (0 entries, with tax)';
const PLAIN_SUBTITLE = 'Monthly spending lists, yearly balances, and category breakdowns.';
const TAX_SUBTITLE =
  'Tax summaries, monthly spending lists, yearly balances, and category breakdowns.';
const OFF_TEXT = 'Turn on Tax to see tax collected, tax paid and your filed periods.';
const LOAD_ERROR = 'Could not load the Tax report for this period.';
const THREE = ['Monthly Ledger', 'Account Year', 'Category'];
const FOUR = ['Tax', ...THREE];
const WITH_TAX: readonly Statement[] = [...ONBOARDED, TAX_ON];

const read = vi.mocked(getTaxEnabled);
const realRead = read.getMockImplementation();

/** Holds the Tax switch read until the returned function is called; with an error it then fails. */
function holdTaxRead(): (error?: Error) => void {
  let release: (error?: Error) => void = () => undefined;
  const until = new Promise<void>((resolve, reject) => {
    release = (error) => {
      if (error === undefined) resolve();
      else reject(error);
    };
  });
  read.mockImplementation(async (client) => {
    await until;
    return (await realRead?.(client)) ?? false;
  });
  return release;
}

const failTaxRead = () => read.mockRejectedValue(new Error('disk read failed'));
const restoreTaxRead = () => {
  if (realRead !== undefined) read.mockImplementation(realRead);
};

beforeEach(() => {
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  restoreTaxRead();
});

function open(path: string, seed: readonly Statement[], state?: unknown) {
  const controlled = controlledStart(seed);
  const rendered = renderApp({ path: '/overview', start: controlled.start });
  const go = async () => {
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    await act(async () => {
      await rendered.router.navigate(path, { state });
    });
  };
  /** Tax switched on another Device: the stored value changes and the app is looked at again. */
  const switchTaxElsewhere = async (on: boolean) => {
    await controlled.write([setTaxEnabledStatement(on, utcMillis(2))]);
    await act(async () => {
      window.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
  };
  return { ...rendered, controlled, go, switchTaxElsewhere, user: userEvent.setup() };
}

async function opened(path: string, seed: readonly Statement[], state?: unknown) {
  const app = open(path, seed, state);
  await app.go();
  return app;
}

const tabNames = () => screen.getAllByRole('tab').map((tab) => tab.textContent);
const chosenTabs = () =>
  screen
    .getAllByRole('tab')
    .filter((tab) => tab.getAttribute('aria-selected') === 'true')
    .map((tab) => tab.textContent);
const tab = (name: string) => screen.getByRole('tab', { name });
const taxHeading = () => screen.findByRole('heading', { name: 'Tax Report' });
const ledgerHeading = () => screen.findByRole('heading', { name: 'Monthly Notebook Ledger' });
const offHeading = () => screen.findByRole('heading', { name: 'Tax is off' });
/** The app looked at again while the switch cannot be read, until that read has failed. */
async function lookAgainAndFail() {
  const reads = read.mock.calls.length;
  act(() => {
    window.dispatchEvent(new Event('visibilitychange'));
  });
  await waitFor(() => {
    expect(read.mock.settledResults.slice(reads).map((result) => result.type)).toContain(
      'rejected',
    );
  });
  // A page that rightly stays the same gives no redraw to wait on, so the failure gets a moment.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
}

describe('the Tax tab', () => {
  it('is first and is where Reports opens while Tax is on, with the tax subtitle', async () => {
    const { router } = await opened('/reports', WITH_TAX);
    expect(await taxHeading()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(TAX);
    expect(tabNames()).toEqual(FOUR);
    expect(chosenTabs()).toEqual(['Tax']);
    expect(screen.getByText(TAX_SUBTITLE)).toBeInTheDocument();
    expect(screen.queryByText(PLAIN_SUBTITLE)).toBeNull();
  });

  it('is absent while Tax is off: three tabs, the ledger first, the shipped subtitle', async () => {
    await opened('/reports', ONBOARDED);
    expect(await ledgerHeading()).toBeInTheDocument();
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeInTheDocument();
    expect(tabNames()).toEqual(THREE);
    expect(chosenTabs()).toEqual(['Monthly Ledger']);
    expect(screen.getByText(PLAIN_SUBTITLE)).toBeVisible();
    expect(screen.queryByText(TAX_SUBTITLE)).toBeNull();
  });

  it('moves between all four tabs with the arrow keys', async () => {
    const { router, user } = await opened(TAX, WITH_TAX);
    await taxHeading();
    act(() => {
      tab('Tax').focus();
    });
    for (const [key, name, path] of [
      ['{ArrowRight}', 'Monthly Ledger', LEDGER],
      ['{ArrowRight}', 'Account Year', '/reports/account-year'],
      ['{ArrowRight}', 'Category', '/reports/category'],
      ['{ArrowRight}', 'Tax', TAX],
      ['{ArrowLeft}', 'Category', '/reports/category'],
    ] as const) {
      await user.keyboard(key);
      await waitFor(() => {
        expect(chosenTabs()).toEqual([name]);
      });
      expect(router.state.location.pathname).toBe(path);
      expect(tab(name)).toHaveFocus();
    }
  });

  it('wraps its row so four tabs fit a narrow screen', async () => {
    await opened(TAX, WITH_TAX);
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toHaveClass(
      'flex-wrap',
      'group-data-[orientation=horizontal]/tabs:h-auto',
    );
  });

  it('is what a dialog opened over it shows behind', async () => {
    const { router } = await opened('/overview', WITH_TAX);
    const background = { pathname: TAX, search: '', key: 'bg1' };
    await act(async () => {
      await router.navigate('/entries/new', { state: modalState(background) });
    });
    await screen.findByRole('dialog', { name: 'New entry' });
    expect(
      await screen.findByRole('heading', { name: 'Tax Report', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Tax', hidden: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('leaves an open dialog alone when Tax turns off behind it, and says so once closed', async () => {
    const { router, switchTaxElsewhere } = await opened(TAX, WITH_TAX);
    await taxHeading();
    await act(async () => {
      await router.navigate('/entries/new', { state: modalState(router.state.location) });
    });
    await screen.findByRole('dialog', { name: 'New entry' });
    await screen.findByRole('heading', { name: 'Tax Report', hidden: true });

    await switchTaxElsewhere(false);

    expect(
      await screen.findByRole('heading', { name: 'Tax is off', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/entries/new');

    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await offHeading()).toBeVisible();
    expect(screen.getByRole('button', { name: 'Turn on Tax' })).toBeVisible();
    expect(tabNames()).toEqual(THREE);
    expect(chosenTabs()).toEqual([]);
    expect(router.state.location.pathname).toBe(TAX);
  });

  it('goes to the ledger, its month and page state kept, when Tax turns off elsewhere', async () => {
    const { router, user, switchTaxElsewhere } = await opened(`${LEDGER}?month=2026-11`, WITH_TAX);
    await screen.findByRole('heading', { name: NOVEMBER_TAX_ON });
    await user.click(await screen.findByRole('tab', { name: 'Tax' }));
    await taxHeading();
    const carried = router.state.location.state as unknown;

    await switchTaxElsewhere(false);

    expect(await screen.findByRole('heading', { name: NOVEMBER })).toBeInTheDocument();
    expect(router.state.location).toMatchObject({ pathname: LEDGER, search: '?month=2026-11' });
    expect(router.state.location.state).toEqual(carried);
    expect(tabNames()).toEqual(THREE);
    expect(screen.queryByText('Tax is off')).toBeNull();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('keeps the ledger Filters when Tax turns off elsewhere', async () => {
    const { router, user, switchTaxElsewhere } = await opened(`${LEDGER}?month=2026-11`, WITH_TAX);
    await screen.findByRole('heading', { name: NOVEMBER_TAX_ON });
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Cash' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByRole('button', { name: 'Filters (1)' });
    await user.click(await screen.findByRole('tab', { name: 'Tax' }));
    await taxHeading();

    await switchTaxElsewhere(false);

    expect(await screen.findByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?month=2026-11');
  });

  it('stays gone after a tab away and Tax off, and its address says "Tax is off"', async () => {
    const { router, user, switchTaxElsewhere } = await opened(TAX, WITH_TAX);
    await taxHeading();
    await user.click(tab('Monthly Ledger'));
    await ledgerHeading();

    await switchTaxElsewhere(false);
    await waitFor(() => {
      expect(screen.queryByRole('tab', { name: 'Tax' })).toBeNull();
    });
    expect(router.state.location.pathname).toBe(LEDGER);

    await act(async () => {
      await router.navigate(TAX, { replace: true });
    });
    expect(await offHeading()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(TAX);
  });

  it.each([true, false])(
    'keeps the page when a later read of the switch fails (Tax %s)',
    async (on) => {
      const { router, switchTaxElsewhere } = await opened(TAX, on ? WITH_TAX : ONBOARDED);
      await (on ? taxHeading() : offHeading());
      failTaxRead();
      await lookAgainAndFail();
      expect(screen.getByRole('heading', { name: on ? 'Tax Report' : 'Tax is off' })).toBeVisible();
      expect(chosenTabs()).toEqual(on ? ['Tax'] : []);
      expect(screen.queryByText(LOAD_ERROR)).toBeNull();

      if (!on) return;
      restoreTaxRead();
      await switchTaxElsewhere(false);
      await ledgerHeading();
      expect(router.state.location.pathname).toBe(LEDGER);
    },
  );
});

describe('a Tax address while Tax is off', () => {
  it('says "Tax is off" under the three other tabs, none chosen', async () => {
    const { router, user } = await opened(TAX, ONBOARDED);
    expect(await screen.findByRole('heading', { name: 'Tax is off' })).toBeInTheDocument();
    expect(screen.getByText(OFF_TEXT)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Turn on Tax' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText(PLAIN_SUBTITLE)).toBeVisible();
    expect(tabNames()).toEqual(THREE);
    expect(chosenTabs()).toEqual([]);
    expect(screen.queryByRole('heading', { name: 'Tax Report' })).toBeNull();
    expect(router.state.location.pathname).toBe(TAX);

    await user.click(tab('Monthly Ledger'));
    expect(await ledgerHeading()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(LEDGER);
  });

  it('turns Tax on with a toast, and goes to the ledger if it is turned off again', async () => {
    const { router, user, switchTaxElsewhere } = await opened(TAX, ONBOARDED);
    await user.click(await screen.findByRole('button', { name: 'Turn on Tax' }));
    expect(await screen.findByText('Tax turned on.')).toBeInTheDocument();
    expect(await taxHeading()).toBeInTheDocument();
    expect(tabNames()).toEqual(FOUR);
    expect(chosenTabs()).toEqual(['Tax']);
    expect(screen.queryByText('Tax is off')).toBeNull();

    await switchTaxElsewhere(false);
    expect(await ledgerHeading()).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(LEDGER);
    expect(screen.queryByText('Tax is off')).toBeNull();
  });

  it('stays off, with a failure toast, when the save of "Turn on Tax" is refused', async () => {
    const { router, user, controlled } = await opened(TAX, ONBOARDED);
    const button = await screen.findByRole('button', { name: 'Turn on Tax' });
    controlled.stop();
    await user.click(button);
    expect(await screen.findByText("Couldn't save Tax. Nothing was changed.")).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tax is off' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(TAX);
    expect(screen.queryByText('Tax turned on.')).toBeNull();
  });

  it('saves once while the save of "Turn on Tax" is under way', async () => {
    const { user, controlled } = await opened(TAX, ONBOARDED);
    const button = await screen.findByRole('button', { name: 'Turn on Tax' });
    const release = controlled.holdWrites();
    const saves = vi.mocked(setTaxEnabledStatement);
    saves.mockClear();
    await user.click(button);
    await user.click(button);
    expect(screen.getByRole('heading', { name: 'Tax is off' })).toBeInTheDocument();
    release();
    expect(await screen.findByText('Tax turned on.')).toBeInTheDocument();
    expect(await taxHeading()).toBeInTheDocument();
    expect(saves).toHaveBeenCalledTimes(1);
  });
});

describe('the keyboard on a Tax address with no tab chosen', () => {
  it.each([
    ['Turn on Tax', false],
    ['Retry', true],
  ])('reaches "%s" past the tab row without opening the ledger', async (name, unreadable) => {
    if (unreadable) failTaxRead();
    const { router, user } = await opened(TAX, ONBOARDED);
    const button = await screen.findByRole('button', { name });
    act(() => {
      screen.getByRole('link', { name: 'Custom Report' }).focus();
    });
    await user.tab();
    expect(tab('Monthly Ledger')).toHaveFocus();
    await user.tab();
    expect(button).toHaveFocus();
    expect(router.state.location.pathname).toBe(TAX);

    await user.tab({ shift: true });
    await user.keyboard('{ArrowRight}');
    expect(tab('Account Year')).toHaveFocus();
    expect(router.state.location.pathname).toBe(TAX);
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(chosenTabs()).toEqual(['Account Year']);
    });
    expect(router.state.location.pathname).toBe('/reports/account-year');
  });
});

describe('while the Tax switch is unread', () => {
  it.each([true, false])(
    'keeps the space of the tab row and subtitle, draws the panel, then all tabs (Tax %s)',
    async (on) => {
      const release = holdTaxRead();
      await opened(LEDGER, on ? WITH_TAX : ONBOARDED);
      expect(await ledgerHeading()).toBeInTheDocument();
      expect(screen.queryByRole('tablist')).toBeNull();
      expect(screen.queryByRole('tab')).toBeNull();
      expect(screen.queryByText(TAX_SUBTITLE)).toBeNull();
      const subtitle = screen.getByText(PLAIN_SUBTITLE);
      expect(subtitle).toHaveClass('invisible');
      expect(subtitle).toHaveAttribute('aria-hidden', 'true');
      const header = screen.getByRole('heading', { level: 1, name: 'Reports' }).closest('header');
      expect(header?.nextElementSibling?.firstElementChild).toHaveClass('h-9');

      release();
      expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeInTheDocument();
      expect(tabNames()).toEqual(on ? FOUR : THREE);
      expect(screen.getByText(on ? TAX_SUBTITLE : PLAIN_SUBTITLE)).not.toHaveClass('invisible');
    },
  );

  it('draws no panel on the Tax address, and never "Tax is off"', async () => {
    const release = holdTaxRead();
    await opened(TAX, WITH_TAX);
    expect(await screen.findByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    expect(screen.queryByText('Tax is off')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Tax Report' })).toBeNull();
    expect(screen.queryByRole('tabpanel')).toBeNull();
    release();
    expect(await taxHeading()).toBeInTheDocument();
  });

  it('shows three tabs and the shipped subtitle at once when the held read fails', async () => {
    const release = holdTaxRead();
    await opened(LEDGER, WITH_TAX);
    await ledgerHeading();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText(PLAIN_SUBTITLE)).toHaveClass('invisible');

    release(new Error('disk read failed'));
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeInTheDocument();
    expect(tabNames()).toEqual(THREE);
    expect(chosenTabs()).toEqual(['Monthly Ledger']);
    expect(screen.getByText(PLAIN_SUBTITLE)).not.toHaveClass('invisible');
    expect(screen.getByRole('heading', { name: 'Monthly Notebook Ledger' })).toBeInTheDocument();
  });
});

describe('when the Tax switch cannot be read', () => {
  it('shows the load error on the Tax address with three tabs, and Retry opens the report', async () => {
    failTaxRead();
    const { user } = await opened(TAX, WITH_TAX);
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(LOAD_ERROR)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText(PLAIN_SUBTITLE)).toBeVisible();
    expect(tabNames()).toEqual(THREE);
    expect(chosenTabs()).toEqual([]);
    expect(screen.queryByText('Tax is off')).toBeNull();

    restoreTaxRead();
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await taxHeading()).toBeInTheDocument();
    expect(tabNames()).toEqual(FOUR);
    expect(chosenTabs()).toEqual(['Tax']);
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
  });

  it('shows the error again when Retry fails, then "Tax is off" when Retry reads off', async () => {
    failTaxRead();
    const { router, user } = await opened(TAX, ONBOARDED);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    const reads = read.mock.calls.length;
    await user.click(retry);
    await waitFor(() => {
      expect(read.mock.calls.length).toBeGreaterThan(reads);
    });
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(screen.queryByText('Tax is off')).toBeNull();

    restoreTaxRead();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await offHeading()).toBeInTheDocument();
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
    expect(router.state.location.pathname).toBe(TAX);
  });

  it('opens /reports on the ledger with three tabs and the shipped subtitle', async () => {
    failTaxRead();
    const { router } = await opened('/reports', WITH_TAX);
    expect(await ledgerHeading()).toBeInTheDocument();
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(LEDGER);
    expect(tabNames()).toEqual(THREE);
    expect(screen.getByText(PLAIN_SUBTITLE)).not.toHaveClass('invisible');
    expect(screen.queryByText(LOAD_ERROR)).toBeNull();
  });
});
