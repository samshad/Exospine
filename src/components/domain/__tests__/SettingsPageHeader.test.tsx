import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SettingsPageHeader } from '../SettingsPageHeader';

describe('SettingsPageHeader', () => {
  it('shows the kicker, title, subtitle and actions', () => {
    render(
      <SettingsPageHeader
        title="Books"
        subtitle="Keep Home apart"
        actions={<button>Add</button>}
      />,
    );
    expect(screen.getByText('Settings')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Books' })).toBeInTheDocument();
    expect(screen.getByText('Keep Home apart')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('lets the actions wrap on a narrow screen', () => {
    render(<SettingsPageHeader title="Books" subtitle="Keep" actions={<button>Add</button>} />);
    expect(screen.getByRole('button', { name: 'Add' }).parentElement).toHaveClass(
      'flex',
      'flex-wrap',
      'gap-2',
    );
  });

  it('shows a given kicker instead of Settings', () => {
    render(<SettingsPageHeader kicker="Data" title="Recently Deleted" subtitle="Undo" />);
    expect(screen.getByText('Data')).toBeInTheDocument();
    expect(screen.queryByText('Settings')).not.toBeInTheDocument();
  });
});
