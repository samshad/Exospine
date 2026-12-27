import { useFormatting } from '@/components/domain';
import type * as Db from '@/db';
import { useFormattingSettings } from '@/db';
import { DEFAULT_FORMATTING_SETTINGS } from '@/domain';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormattingProvider } from '../FormattingProvider';

vi.mock('@/db', async (original) => ({
  ...(await original<typeof Db>()),
  useFormattingSettings: vi.fn(),
  useCustomCurrencies: () => ({ data: [] }),
}));

const settingsAre = (query: { data?: unknown; isFetched: boolean; isPending: boolean }) => {
  vi.mocked(useFormattingSettings).mockReturnValue(
    query as unknown as ReturnType<typeof useFormattingSettings>,
  );
};

function Shown() {
  const { ready, marks, olderMarks } = useFormatting();
  return <p>{`${String(ready)} ${marks.decimal} ${olderMarks.decimal}`}</p>;
}
const draw = () =>
  render(
    <FormattingProvider>
      <Shown />
    </FormattingProvider>,
  );

beforeEach(() => {
  vi.mocked(useFormattingSettings).mockReset();
});

describe('the formatting settings as the screens get them', () => {
  it('is not ready while the settings are first read', () => {
    settingsAre({ isFetched: false, isPending: true });
    draw();
    expect(screen.getByText('false . .')).toBeVisible();
  });

  it('is ready after a failed read, also while it is tried again', () => {
    settingsAre({ isFetched: true, isPending: true });
    draw();
    expect(screen.getByText('true . .')).toBeVisible();
  });

  it('gives the marks of today and the older ones', () => {
    const data = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
      olderTypedMarks: { thousands: ',', decimal: '.' },
    };
    settingsAre({ data, isFetched: true, isPending: false });
    draw();
    expect(screen.getByText('true , .')).toBeVisible();
  });
});
