import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { EditorDialog } from '../EditorDialog';

const discard = { open: false, saving: false, keepEditing: vi.fn(), discard: vi.fn() };

describe('EditorDialog without keptSave (Loan, an edited Category)', () => {
  it('shows no line that takes the focus, and gives it back to the field after a save', async () => {
    const formRef = createRef<HTMLFormElement>();
    const shown = (saving: boolean) => (
      <EditorDialog
        title="Edit thing"
        loadFailed={null}
        closeLabel="Close"
        editor={{ status: 'ready', saving, save: vi.fn(), cancel: vi.fn(), discard }}
        formRef={formRef}
        fallbackFocus="#name"
      >
        <input id="name" aria-label="Name" />
      </EditorDialog>
    );
    const view = render(shown(false));
    const name = screen.getByLabelText('Name');
    await userEvent.click(name);
    view.rerender(shown(true));
    expect(screen.queryByRole('status')).toBeNull();
    name.blur();
    view.rerender(shown(false));
    expect(name).toHaveFocus();
  });
});
