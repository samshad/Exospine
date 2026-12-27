import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChartReadout } from '../ChartReadout';

describe('ChartReadout', () => {
  it('shows one hidden line: title, then each label and value', () => {
    render(
      <ChartReadout
        readout={{
          title: 'Day 3',
          lines: [
            { label: 'Spent', value: '$120.00' },
            { label: 'Share', value: '75%' },
          ],
        }}
      />,
    );
    const line = screen.getByText('Day 3 · Spent $120.00 · Share 75%');
    expect(line).toHaveAttribute('aria-hidden', 'true');
    expect(line).toHaveClass('tabular-nums');
  });

  it('wraps a long name and never breaks an amount or a date at its spaces', () => {
    const { container } = render(
      <ChartReadout
        readout={{
          title: 'Food and drinks',
          lines: [
            { label: '$36,191,432.80 CAD', value: '100%' },
            { label: 'Dec 1, 2026 \u2013 Dec 31, 2026', value: '$25.00 CAD' },
          ],
        }}
      />,
    );
    const line = container.querySelector('p');
    expect(line).toHaveClass('wrap-anywhere');
    expect(line?.textContent).toBe(
      'Food and drinks \u00b7 $36,191,432.80\u00a0CAD 100% \u00b7 ' +
        'Dec\u00a01,\u00a02026 \u2013 Dec\u00a031,\u00a02026 $25.00\u00a0CAD',
    );
  });

  it('lets a name in a label wrap between its words', () => {
    const { container } = render(
      <ChartReadout
        readout={{
          title: 'Dec 1, 2026 \u2013 Dec 31, 2026',
          lines: [{ label: 'Food and drinks', value: '$25.00 CAD' }],
        }}
      />,
    );
    expect(container.querySelector('p')?.textContent).toBe(
      'Dec\u00a01,\u00a02026 \u2013 Dec\u00a031,\u00a02026 \u00b7 Food and drinks $25.00\u00a0CAD',
    );
  });

  it('keeps its height with nothing to show (two lines at 320 px)', () => {
    const { container } = render(<ChartReadout readout={null} />);
    const line = container.querySelector('p');
    expect(line).toHaveTextContent('');
    expect(line).toHaveClass('min-h-10');
  });
});
