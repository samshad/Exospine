import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const RealNumberFormat = Intl.NumberFormat;
// The original, taken before the stub replaces it.
const realToLocaleString = Reflect.get(Number.prototype, 'toLocaleString') as (
  this: number,
  locales?: Intl.LocalesArgument,
  options?: Intl.NumberFormatOptions,
) => string;

/** A German browser: only a caller that names no locale gets German. */
function germanBrowser() {
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('de-DE');
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['de-DE']);
  vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (
    this: number,
    locales?: Intl.LocalesArgument,
    options?: Intl.NumberFormatOptions,
  ) {
    return realToLocaleString.call(this, locales ?? 'de-DE', options);
  });
  const German = function (locales?: Intl.LocalesArgument, options?: Intl.NumberFormatOptions) {
    return new RealNumberFormat(locales ?? 'de-DE', options);
  };
  German.prototype = RealNumberFormat.prototype;
  German.supportedLocalesOf = RealNumberFormat.supportedLocalesOf.bind(RealNumberFormat);
  Intl.NumberFormat = German as unknown as typeof Intl.NumberFormat;
}

beforeEach(germanBrowser);
afterEach(() => {
  Intl.NumberFormat = RealNumberFormat;
  vi.restoreAllMocks();
});

describe('Import row count (#696 P2)', () => {
  it('says "1234 rows" for a bank file of 1,234 rows in a German browser', async () => {
    expect((1234).toLocaleString()).toBe('1.234');
    expect(new Intl.NumberFormat().format(1234)).toBe('1.234');
    const file = new File(
      ['Date,Description,Amount\n' + '2026-12-01,Item,1.00\n'.repeat(1234)],
      'bank.csv',
      { type: 'text/csv' },
    );
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup/import', seed: ONBOARDED });
    await user.upload(await screen.findByLabelText('Choose CSV file'), file);
    await screen.findByRole('heading', { name: 'Map Bank Columns' });
    expect(screen.getByText(/\(1234 rows\)/)).toBeVisible();
    expect(screen.queryByText(/1\.234 rows/)).toBeNull();
  }, 30_000);
});
