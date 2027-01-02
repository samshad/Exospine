// @vitest-environment jsdom
import type { Statement } from '@/db';
import type { AccountId, CivilDate, MinorUnits, TaxRate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PERSON, OLD_PERSON } from './helpers/category-picker';
import {
  box,
  boxNames,
  field,
  noField,
  onReportDay,
  openReport,
  type Report,
  search,
  spent,
  status,
  THIRTEEN,
  tickedNames,
} from './helpers/report-category-filter';
import { BUSINESS_SEED, SHOP, TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

onReportDay();

const PAGE = '/reports/tax?period=2026-Q3&book=all';

/** A Q3 2026 expense with a tax entered by hand; `tax` is in cents and gives the sums. */
const taxed = (title: string, category: string, tax: number, place = {}) =>
  spent(title, category, tax * 10, {
    occurredOn: '2026-08-10' as CivilDate,
    taxRate: 13000 as TaxRate,
    taxAmount: tax as MinorUnits,
    taxIsManual: true,
    ...place,
  });

// In the Shop all four are 16.50 to get back, Groceries and Health alone 9.90.
const entries = (place = {}) => [
  ...taxed('Apples', 'cat-groceries', 110, place),
  ...taxed('Supper', 'cat-dining-out', 220, place),
  ...taxed('Rent', 'cat-housing', 440, place),
  ...taxed('Checkup', 'cat-health', 880, place),
];
/** For the seeds that have the business Book of `BUSINESS_SEED`; the others stay in Home. */
const IN_SHOP = { accountId: 'biz' as AccountId, bookId: SHOP.id };

const open = (person: readonly Statement[], more: readonly Statement[] = entries()) =>
  openReport(PAGE, [...person, TAX_ON, ...more]);

const region = () => screen.findByRole('region', { name: 'Tax Report' });

async function panel(report: Report) {
  await report.user.click(await within(await region()).findByRole('button', { name: 'Filters' }));
  return screen.findByRole('dialog', { name: 'Filters' });
}

async function press(report: Report, dialog: HTMLElement, name: 'Apply' | 'Cancel') {
  await report.user.click(within(dialog).getByRole('button', { name }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

/** The "Net tax" tile and the list under it. */
async function expectFigures(net: string, entries: string, titles: readonly string[]) {
  await waitFor(async () => {
    const cad = within(await region()).getByRole('region', { name: 'CAD' });
    const tile = within(cad).getByText('Net tax', { selector: 'p' }).parentElement;
    expect(tile).toHaveTextContent(`${net} CADTo get back`);
    const list = within(await region()).getByRole('region', { name: 'Taxed entries' });
    expect(list).toHaveTextContent(entries);
    const rows = within(list).getAllByRole('button');
    expect(rows).toHaveLength(titles.length);
    for (const title of titles) {
      expect(within(list).getByRole('button', { name: new RegExp(title) })).toBeVisible();
    }
  });
}

describe('the category search in the Filters of the Tax report', () => {
  it('has no field with 12 main Categories (R19)', async () => {
    const report = open(OLD_PERSON);
    const dialog = await panel(report);
    expect(boxNames(dialog)).toHaveLength(12);
    expect(noField(dialog)).toBeNull();
  });

  it('has the field with 13, and typing narrows the boxes but keeps a ticked one (R19)', async () => {
    const report = open(THIRTEEN);
    const dialog = await panel(report);
    expect(boxNames(dialog)).toHaveLength(13);
    expect(field(dialog)).toHaveValue('');
    await report.user.click(box(dialog, 'Groceries'));
    await search(report, dialog, 'pets');
    expect(boxNames(dialog)).toEqual(['Groceries', 'Pets']);
    expect(tickedNames(dialog)).toEqual(['Groceries']);
    expect(status(dialog)).toBe('1 category found');
    await report.user.clear(field(dialog));
    expect(boxNames(dialog)).toHaveLength(13);
    expect(tickedNames(dialog)).toEqual(['Groceries']);
  });

  it('counts exactly the two picked through the search, also after Reload and Back (R19)', async () => {
    const report = open([...FULL_PERSON, ...BUSINESS_SEED], entries(IN_SHOP));
    await expectFigures('$16.50', '4 entries', ['Apples', 'Supper', 'Rent', 'Checkup']);
    const dialog = await panel(report);
    await search(report, dialog, 'dentist');
    await report.user.click(box(dialog, 'Health'));
    await search(report, dialog, 'groceries');
    await report.user.click(box(dialog, 'Groceries'));
    // "Health" does not match the text that is left, and stays because it is ticked.
    expect(boxNames(dialog)).toEqual(['Groceries', 'Health']);
    expect(tickedNames(dialog)).toEqual(['Groceries', 'Health']);
    await press(report, dialog, 'Apply');

    const expectChosen = async () => {
      await expectFigures('$9.90', '2 entries', ['Apples', 'Checkup']);
      const again = await panel(report);
      expect(tickedNames(again)).toEqual(['Groceries', 'Health']);
      expect(field(again)).toHaveValue('');
      await press(report, again, 'Cancel');
    };
    await expectChosen();
    report.reload();
    await expectChosen();
    await report.leaveAndBack();
    await expectChosen();
  });

  it('has no Business Costs box without a business Book (R22)', async () => {
    const report = open(FULL_PERSON);
    const dialog = await panel(report);
    expect(box(dialog, 'Groceries')).toBeInTheDocument();
    expect(boxNames(dialog)).not.toContain('Business Costs');
    await search(report, dialog, 'business costs');
    expect(boxNames(dialog)).not.toContain('Business Costs');
  });

  it('has the Business Costs box once any Entry has used it (R22)', async () => {
    const old = spent('Flyers', 'cat-business-costs', 900, {
      occurredOn: '2020-03-01' as CivilDate,
    });
    const report = open(FULL_PERSON, [...entries(), ...old]);
    const dialog = await panel(report);
    expect(boxNames(dialog)).toContain('Business Costs');
  });
});
