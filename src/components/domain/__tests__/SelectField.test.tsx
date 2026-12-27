import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SelectItem } from '../../ui/select';
import { SelectField } from '../SelectField';

describe('SelectField', () => {
  it('shows the description between label and trigger and describes the trigger by it', () => {
    render(
      <SelectField
        label="Rent"
        description="$50.00 CAD, due Jan 5, 2027"
        placeholder="Pick"
        value="a"
        onValueChange={() => undefined}
      >
        <SelectItem value="a">A</SelectItem>
      </SelectField>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Rent' });
    expect(trigger).toHaveAccessibleDescription('$50.00 CAD, due Jan 5, 2027');
    const text = screen.getByText('$50.00 CAD, due Jan 5, 2027');
    const label = screen.getByText('Rent');
    expect(label.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(text.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('locks the picker when disabled', () => {
    render(
      <SelectField
        label="Keep for"
        placeholder="Pick"
        value="a"
        onValueChange={() => undefined}
        disabled
      >
        <SelectItem value="a">A</SelectItem>
      </SelectField>,
    );
    expect(screen.getByRole('combobox', { name: 'Keep for' })).toBeDisabled();
  });
});
