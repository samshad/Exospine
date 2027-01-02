import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  currencyInfoFor,
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  NO_CATEGORY_HELP,
  type Category,
  type CategoryId,
  type CurrencyCode,
} from '@/domain';
import { loanInterestView } from '@/domain/loans/loan-interest-form';

import { LoanInterestFields, OverLeftButton } from '../LoanInterestFields';

const USD = currencyInfoFor('USD' as CurrencyCode);
const FEES: Category = {
  id: 'fees' as CategoryId,
  name: 'Fees',
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
};

const FIELD = 'Interest or fees in this payment';
const PICKER = 'Count interest and fees under';
const COUNT = 'Yes, count it as interest or fees';

interface HostProps {
  amount?: number;
  atMost?: number;
  text?: string;
  left?: boolean;
  categories?: readonly Category[];
  disabled?: boolean;
  onChange?: (text: string) => void;
  onSubmit?: () => void;
  onTouch?: () => void;
}

/** The two parts as a payment form draws them: the button under Amount, then the fields. */
function Host({
  amount = 88000,
  atMost = 1000000,
  text: first = '',
  left = false,
  categories = [FEES],
  disabled = false,
  onChange,
  onSubmit,
  onTouch,
}: HostProps) {
  const [text, setText] = useState(first);
  const [chosenId, setChosenId] = useState<CategoryId | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const view = loanInterestView({
    loan: { startMode: 'account', direction: 'borrowed', interestCategoryId: null },
    atMost,
    amount,
    interestText: text,
    chosenId,
    left,
    categories,
    info: USD,
    marks: DEFAULT_MARKS,
    settings: DEFAULT_FORMATTING_SETTINGS,
  });
  const change = (next: string) => {
    onChange?.(next);
    setText(next);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.();
      }}
    >
      {view.question && (
        <OverLeftButton
          fill={view.question.fill}
          inputRef={inputRef}
          disabled={disabled}
          onFill={change}
        />
      )}
      <LoanInterestFields
        id="interest"
        inputRef={inputRef}
        view={view}
        text={text}
        currency={USD}
        categories={categories}
        help={NO_CATEGORY_HELP}
        onTextChange={change}
        onCategoryChange={setChosenId}
        {...(onTouch ? { onTouch } : {})}
      />
    </form>
  );
}

const field = () => screen.getByRole('textbox', { name: FIELD });
const picker = () => screen.queryByRole('group', { name: PICKER });
/** The one status line that says something; the Category picker has empty ones (#967, R8, R18). */
const statusLine = () => {
  const lines = screen.getAllByRole('status').filter((line) => line.textContent !== '');
  const [line] = lines;
  if (!line || lines.length > 1) throw new Error(`${String(lines.length)} filled status lines`);
  return line;
};
/** What every amount field says about itself, before its error. */
const HINT = 'Use . for decimals';
const follows = (a: Element, b: Element) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('LoanInterestFields', () => {
  it('has the status line on the page before it has any text, and fills it as one types', async () => {
    const user = userEvent.setup();
    render(<Host />);
    const line = screen.getByRole('status');
    expect(line).toBeEmptyDOMElement();
    expect(line.tagName).toBe('P');
    expect(picker()).toBeNull();

    await user.type(field(), '46.67');

    expect(statusLine()).toBe(line);
    expect(line).toHaveTextContent('$833.33 USD goes to the loan.');
  });

  it('draws the field, the line and then the Category picker, with its name and error', () => {
    render(<Host text="46.67" />);
    const group = screen.getByRole('group', { name: PICKER });
    const line = statusLine();

    expect(follows(field(), line)).toBe(true);
    expect(follows(line, group)).toBe(true);
    expect(group).toHaveAccessibleDescription('Choose a category');
  });

  it('loses the error once a Category is chosen', async () => {
    const user = userEvent.setup();
    render(<Host text="46.67" />);

    await user.click(screen.getByRole('button', { name: 'Fees' }));

    expect(screen.getByRole('button', { name: 'Fees' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Choose a category')).toBeNull();
  });

  it.each([
    ['900', "Interest or fees can't be more than the payment."],
    ['abc', 'Enter a number, or a sum like 12.50+3.20'],
  ])('ties the error of "%s" to the field', (text, error) => {
    render(<Host text={text} left />);
    expect(field()).toHaveAccessibleDescription(`${HINT} ${error}`);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
  });

  it('ties "no category" to the field, with no picker', () => {
    render(<Host text="46.67" categories={[]} />);
    expect(field()).toHaveAccessibleDescription(
      `${HINT} There is no category for these payments yet. Add one first.`,
    );
    expect(picker()).toBeNull();
  });

  it('says when the field is left, and has no "optional" word', async () => {
    const user = userEvent.setup();
    const onTouch = vi.fn();
    const { container } = render(<Host onTouch={onTouch} />);

    await user.click(field());
    expect(onTouch).not.toHaveBeenCalled();
    await user.tab();

    expect(onTouch).toHaveBeenCalled();
    expect(container).not.toHaveTextContent(/optional/i);
  });
});

describe('OverLeftButton (stories 30, 98)', () => {
  it('puts the offered interest in the field and the focus there, and saves nothing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSubmit = vi.fn();
    render(<Host atMost={32000} onChange={onChange} onSubmit={onSubmit} />);
    const button = screen.getByRole('button', { name: COUNT });
    expect(button).toHaveAttribute('type', 'button');

    await user.click(button);

    expect(field()).toHaveValue('560.00');
    expect(field()).toHaveFocus();
    expect(onChange.mock.calls).toEqual([['560.00']]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('is off while a save runs', () => {
    render(<Host atMost={32000} disabled />);
    expect(screen.getByRole('button', { name: COUNT })).toBeDisabled();
  });
});
