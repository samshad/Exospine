import { act, screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openImport } from './helpers/import-twice';

/** What the page hands to Confirm Import, to call it although the button is off. */
interface CheckProps {
  readonly onConfirmImport: () => void;
}
const page = vi.hoisted(() => ({ confirm: vi.fn<() => void>() }));
vi.mock('@/features/settings/components/ImportCheckStep', async (importOriginal) => {
  const { ImportCheckStep } = await importOriginal<{
    ImportCheckStep: ComponentType<CheckProps>;
  }>();
  return {
    ImportCheckStep: (props: CheckProps) => {
      page.confirm.mockImplementation(props.onConfirmImport);
      return <ImportCheckStep {...props} />;
    },
  };
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const HEADER = 'Date,Description,Amount';
const JANUARY = [HEADER, '2026-01-10,Rent,-900.00', '2026-01-20,Fuel,-60.00'];
const OVERLAP = [
  HEADER,
  '2026-01-10,Rent,-900.00',
  '2026-01-20,Fuel,-60.00',
  '2026-02-05,Groceries,-30.00',
];

const group = (title: RegExp) => screen.getByRole('group', { name: title });

it('asks about the overlap of a second bank file and saves what the person chose (#748)', async () => {
  const app = await openImport();
  await app.pick(JANUARY);
  expect(screen.queryByRole('heading', { name: 'Possible duplicates' })).not.toBeInTheDocument();
  await app.confirm();
  await app.done(2);

  await app.user.click(await app.button('Import another file'));
  await app.pick(OVERLAP, 'february.csv');
  expect(await screen.findByRole('heading', { name: 'Possible duplicates' })).toBeInTheDocument();
  expect(screen.getByText(/^2 rows look like entries you already have/)).toBeInTheDocument();
  expect(app.confirmButton()).toBeDisabled();
  expect(app.confirmButton()).toHaveAccessibleDescription('Choose skip or save for 2 more rows.');
  expect(screen.getByTestId('count-rows-skipped')).toHaveTextContent(/^0$/);
  expect(screen.queryAllByRole('button', { pressed: true })).toEqual([]);
  act(() => {
    page.confirm();
  });
  await app.settle();
  expect(await app.titles()).toEqual(['Fuel', 'Rent']);

  await app.user.click(within(group(/Rent/)).getByRole('button', { name: 'Save' }));
  expect(within(group(/Rent/)).getByRole('button', { name: 'Save' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByText('Choose skip or save for 1 more row.')).toBeVisible();
  expect(app.confirmButton()).toBeDisabled();

  await app.user.click(screen.getByRole('button', { name: 'Skip all' }));
  await waitFor(() => {
    expect(app.confirmButton()).toBeEnabled();
  });
  expect(screen.getByTestId('count-rows-skipped')).toHaveTextContent(/^2$/);
  await app.user.click(within(group(/Rent/)).getByRole('button', { name: 'Save' }));
  expect(screen.getByTestId('count-rows-skipped')).toHaveTextContent(/^1$/);
  await app.confirm();
  await app.done(2, 1);
  expect(await app.titles()).toEqual(['Fuel', 'Groceries', 'Rent', 'Rent']);
}, 30_000);

it('names a saved Entry and a row that have no title (#748)', async () => {
  const app = await openImport();
  await app.pick([
    'id,account,amount,currency,date,kind,direction,status,title,category name',
    'x1,Cash,-5.00,CAD,2026-12-01,standard,outflow,posted,,Parking fees',
    'x2,Cash,-7.00,CAD,2026-12-02,standard,outflow,posted,,',
  ]);
  await app.confirm();
  await app.done(2);

  await app.user.click(await app.button('Import another file'));
  await app.pick([HEADER, '2026-12-01,PARKING,-5.00', '2026-12-02,,-7.00']);
  await screen.findByRole('heading', { name: 'Possible duplicates' });
  expect(group(/PARKING/)).toHaveAccessibleName(/Already saved as: Parking fees$/);
  // The row names no Category; the saved Entry was filed under one when it was imported.
  expect(group(/7\.00/)).toHaveAccessibleName(/^No category.*Already saved as: Other Expense$/);
}, 30_000);

it('shows 50 of 60 rows, then the rest, and Skip all holds for every one (#748)', async () => {
  const rows = Array.from(
    { length: 60 },
    (_, i) => `2026-03-01,Row ${String(i + 1)},-${String(i + 1)}.00`,
  );
  const app = await openImport();
  await app.pick([HEADER, ...rows]);
  await app.confirm();
  await app.done(60);

  await app.user.click(await app.button('Import another file'));
  await app.pick([HEADER, ...rows, '2026-03-02,New,-1.00']);
  await screen.findByRole('heading', { name: 'Possible duplicates' });
  expect(screen.getAllByRole('group', { name: /Row \d/ })).toHaveLength(50);

  await app.user.click(screen.getByRole('button', { name: 'Skip all' }));
  await waitFor(() => {
    expect(app.confirmButton()).toBeEnabled();
  });
  await app.user.click(screen.getByRole('button', { name: 'Show 10 more' }));
  const groups = screen.getAllByRole('group', { name: /Row \d/ });
  expect(groups).toHaveLength(60);
  // The pressed button is gone: the first of the new rows has the focus.
  const firstNew = within(screen.getByRole('group', { name: /Row 51/ }));
  expect(firstNew.getByRole('button', { name: 'Skip' })).toHaveFocus();
  for (const each of groups) {
    expect(within(each).getByRole('button', { name: 'Skip' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await app.confirm();
  await app.done(1, 60);
}, 120_000);
