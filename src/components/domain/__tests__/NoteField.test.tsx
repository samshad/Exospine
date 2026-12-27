import { NOTE_MAX } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { NoteField } from '../NoteField';

describe('NoteField', () => {
  it('shows the label, the placeholder, the value and the length limit', () => {
    render(<NoteField id="entry-note" value="Hi" onChange={vi.fn()} />);
    const box = screen.getByLabelText('Note (optional)');
    expect(box).toHaveAttribute('id', 'entry-note');
    expect(box).toHaveAttribute('placeholder', 'Add a note');
    expect(box).toHaveAttribute('maxlength', String(NOTE_MAX));
    expect(box).toHaveValue('Hi');
  });

  it('passes the typed text to onChange', async () => {
    const onChange = vi.fn();
    render(<NoteField id="transfer-note" value="" onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Note (optional)'), 'a');
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('takes its own label, and no placeholder', () => {
    render(<NoteField id="n" value="" onChange={vi.fn()} label="Remarks" placeholder={null} />);
    expect(screen.getByRole('textbox', { name: 'Remarks' })).not.toHaveAttribute('placeholder');
  });
});
