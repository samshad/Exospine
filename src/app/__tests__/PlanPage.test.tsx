import { LoadError } from '@/components/domain';
import { HOME_BOOK_ID } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

const mocked = vi.hoisted(() => ({
  sections: [] as { id: string; label: string; Section: unknown }[],
}));

vi.mock('../plan/plan-sections', () => ({
  get PLAN_SECTIONS() {
    return mocked.sections;
  },
}));

function Alpha({ scope }: { scope: { kind: string } }) {
  return <p>Alpha section, scope {scope.kind}</p>;
}
function Broken() {
  return <LoadError message="Could not load the thing." onRetry={() => undefined} />;
}
function Omega() {
  return <p>Omega section</p>;
}

afterEach(() => {
  mocked.sections = [];
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

describe('Plan page frame', () => {
  it('draws the Plan title and nothing else when no section is registered', async () => {
    renderApp({ path: '/plan', seed: ONBOARDED });
    expect(await screen.findByRole('heading', { level: 1, name: 'Plan' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('region')).not.toBeInTheDocument();
  });

  it('draws each registered section in list order, passing the Book scope', async () => {
    mocked.sections = [
      { id: 'alpha', label: 'Alpha', Section: Alpha },
      { id: 'omega', label: 'Omega', Section: Omega },
    ];
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    renderApp({ path: '/plan', seed: ONBOARDED });
    expect(await screen.findByText('Alpha section, scope one')).toBeInTheDocument();
    const regions = within(screen.getByRole('main')).getAllByRole('region');
    expect(regions.map((region) => region.getAttribute('aria-label'))).toEqual(['Alpha', 'Omega']);
  });

  it('keeps the other sections when one section shows its own load error', async () => {
    mocked.sections = [
      { id: 'alpha', label: 'Alpha', Section: Broken },
      { id: 'omega', label: 'Omega', Section: Omega },
    ];
    renderApp({ path: '/plan', seed: ONBOARDED });
    expect(await screen.findByText('Could not load the thing.')).toBeInTheDocument();
    expect(screen.getByText('Omega section')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
