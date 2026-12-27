import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

// The spy wraps the real hook, so both editors still work; it records which form asked.
const wired = vi.hoisted(() => ({ forms: [] as string[] }));

vi.mock('@/features/entries/hooks/use-section-wiring', async (original) => {
  const actual = await original<{
    useSectionWiring: (options: { form: string }) => unknown;
  }>();
  return {
    useSectionWiring: (options: { form: string }) => {
      wired.forms.push(options.form);
      return actual.useSectionWiring(options);
    },
  };
});

beforeEach(() => {
  wired.forms.length = 0;
});

describe('both editors share one section wiring (story 128)', () => {
  it('wires the Entry editor through useSectionWiring', async () => {
    renderApp({ path: '/entries/new', seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await within(dialog).findByLabelText('Amount');
    expect(wired.forms).toContain('entry');
  });

  it('wires the Transfer editor through useSectionWiring', async () => {
    renderApp({ path: '/entries/new?mode=transfer', seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await within(dialog).findByRole('combobox', { name: 'From' });
    expect(wired.forms).toContain('transfer');
  });
});
