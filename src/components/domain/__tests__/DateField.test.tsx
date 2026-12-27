import { addDays, parseCivilDate, type CivilDate } from '@/domain';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DateField } from '../DateField';

const parsed = parseCivilDate('2026-03-05');
if (!parsed.ok) throw new Error('bad date');
const date = parsed.value;
const dayBefore = addDays(date, -1);
const NOTE = 'This date is in the future.';

describe('DateField', () => {
  it('has no error by default', () => {
    render(<DateField value={date} today={date} onChange={vi.fn()} />);
    const input = screen.getByLabelText('Pick a date');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('shows the error as an alert that describes the date input', () => {
    render(<DateField value={date} today={date} onChange={vi.fn()} error="Too early." />);
    const input = screen.getByLabelText('Pick a date');
    expect(screen.getByRole('alert')).toHaveTextContent('Too early.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Too early.');
  });

  it('says that the date is in the future, politely and not as an error', () => {
    render(<DateField value={date} today={dayBefore} onChange={vi.fn()} futureNote />);
    const input = screen.getByLabelText('Pick a date');
    expect(screen.getByText(NOTE).closest('[aria-live="polite"]')).not.toBeNull();
    expect(input).toHaveAccessibleDescription(NOTE);
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the live box in place while the note comes and goes', () => {
    const field = (today: CivilDate) => (
      <DateField value={date} today={today} onChange={vi.fn()} futureNote />
    );
    const { container, rerender } = render(field(date));
    const box = container.querySelector('[aria-live="polite"]');
    expect(box).toBeEmptyDOMElement();
    expect(screen.getByLabelText('Pick a date')).not.toHaveAttribute('aria-describedby');
    rerender(field(dayBefore));
    expect(box).toHaveTextContent(NOTE);
    rerender(field(date));
    expect(box).toBeEmptyDOMElement();
  });

  it('says nothing about a future date when the form did not ask for the note', () => {
    render(<DateField value={date} today={dayBefore} onChange={vi.fn()} />);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Pick a date')).not.toHaveAttribute('aria-describedby');
  });

  it('shows the error alone, never with the note', () => {
    render(
      <DateField value={date} today={dayBefore} onChange={vi.fn()} futureNote error="Too late." />,
    );
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Too late.');
    expect(screen.getByLabelText('Pick a date')).toHaveAccessibleDescription('Too late.');
  });
});
