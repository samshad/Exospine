import { testBudget } from '@/db/testing/budget-fixture';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BudgetCharts } from '../BudgetCharts';

describe('BudgetCharts', () => {
  it('shows no card for a Budget with no period', () => {
    const { container } = render(
      <BudgetCharts
        budget={testBudget()}
        period={null}
        filter={{ selected: null, onSelect: () => undefined }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
