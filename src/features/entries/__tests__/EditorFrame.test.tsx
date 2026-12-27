import { currencyRegistry } from '@/components/domain';
import {
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  HOME_BOOK_ID,
} from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';

import { EditorFrame } from '../components/EditorFrame';
import type { submitEntry } from '../hooks/entry-submit';
import type { SubmitBase } from '../hooks/save-flow';
import type { submitTransfer } from '../hooks/transfer-submit';
import type {
  EditorSectionFrame,
  QuestionDialogData,
  ShownSection,
} from '../components/sections/section-view';
import type { EntryFocusKey, FocusRequest } from '../model/entry-editor-data';
import { editorView } from '../model/entry-editor-mode';
import { initialNewForm } from '../model/entry-form';
import type { SectionId, SectionSlot } from '../model/sections/section-model';
import type { TransferFocusKey, TransferFocusRequest } from '../model/transfer-editor-data';

const found = currencyRegistry.find('USD' as CurrencyCode);
if (!found.ok) throw new Error('USD is a built-in currency');
const usd: CurrencyInfo = found.value;
const view = editorView(null, [], undefined);

/** A test section: one input in the slot, with the focus target `#<id>`. */
function shown(id: string, summary: string | null = null): ShownSection {
  return {
    id,
    focusTarget: `#${id}`,
    summary,
    View: () => <input id={id} aria-label={id} />,
    props: {
      slice: null,
      errors: {},
      setSlice: () => undefined,
      setDate: () => undefined,
      resolve: null,
      core: {
        form: 'entry',
        core: initialNewForm({
          today: '2026-12-12' as CivilDate,
          defaultAccountId: null,
          bookId: HOME_BOOK_ID,
        }),
      },
      view,
      ctx: {
        currency: usd,
        mainCurrency: null,
        currencyChoices: [usd],
        currencyByCode: () => usd,
        accounts: [],
        marks: DEFAULT_MARKS,
        settings: DEFAULT_FORMATTING_SETTINGS,
        today: '2026-12-12' as CivilDate,
      },
    },
  };
}

function slots(over: Partial<Record<SectionSlot, ShownSection[]>> = {}): EditorSectionFrame {
  return {
    sections: {
      context: [],
      afterAmount: [],
      details: [],
      moreOptions: [],
      beforeFooter: [],
      ...over,
    },
    question: null,
  };
}

function frameOf(
  frame: EditorSectionFrame,
  props: Partial<Parameters<typeof EditorFrame>[0]> = {},
) {
  return (
    <EditorFrame
      title="New entry"
      cancel={vi.fn()}
      ready
      view={view}
      mode={{ tabs: null, text: null }}
      focusRequest={null}
      focusTargets={{ amount: '#amount' }}
      frame={frame}
      off={false}
      kept={{ kept: false, unsavedCount: 0 }}
      save={vi.fn()}
      discard={{ open: false, saving: false, keepEditing: vi.fn(), discard: vi.fn() }}
      footer={() => <button type="button">Footer</button>}
      {...props}
    >
      {(slot: (name: SectionSlot) => ReactNode) => (
        <>
          <input id="amount" aria-label="amount" />
          {slot('afterAmount')}
          {slot('details')}
        </>
      )}
    </EditorFrame>
  );
}

describe('EditorFrame', () => {
  it('draws the sections of each slot where the form places that slot, the footer last', () => {
    render(
      frameOf(
        slots({
          context: [shown('s-context')],
          afterAmount: [shown('s-after')],
          details: [shown('s-details')],
          beforeFooter: [shown('s-before')],
        }),
      ),
    );
    const order = ['s-context', 'amount', 's-after', 's-details', 's-before'].map((name) =>
      screen.getByLabelText(name),
    );
    for (const [index, element] of order.entries()) {
      const next = order[index + 1];
      if (next)
        expect(
          element.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
    }
    const last = order[order.length - 1];
    expect(last?.compareDocumentPosition(screen.getByText('Footer'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  // jsdom measures no width: without the one column, a long Book name widens the dialog.
  it('holds its content to one column of the dialog width', () => {
    render(frameOf(slots()));
    expect(screen.getByRole('dialog')).toHaveClass('grid-cols-1');
  });

  it('draws no More options while no section sits under it', () => {
    render(frameOf(slots()));
    expect(screen.queryByRole('button', { name: 'More options' })).toBeNull();
  });

  it('shows a More options section summary and opens the section on demand', async () => {
    render(frameOf(slots({ moreOptions: [shown('note', 'A short summary')] })));
    expect(screen.getByText('A short summary')).toBeInTheDocument();
    expect(screen.queryByLabelText('note')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByLabelText('note')).toBeInTheDocument();
    expect(screen.queryByText('A short summary')).toBeNull();
  });

  it('opens More options and focuses a section named by a focus request', () => {
    const sections = slots({ moreOptions: [shown('note')] });
    const { rerender } = render(frameOf(sections));
    expect(screen.queryByLabelText('note')).toBeNull();
    rerender(frameOf(sections, { focusRequest: { field: 'note', tick: 1 } }));
    expect(screen.getByLabelText('note')).toHaveFocus();
  });

  it('focuses a core field named by a focus request through its target', () => {
    const sections = slots();
    const { rerender } = render(frameOf(sections));
    screen.getByRole('button', { name: 'Footer' }).focus();
    rerender(frameOf(sections, { focusRequest: { field: 'amount', tick: 1 } }));
    expect(screen.getByLabelText('amount')).toHaveFocus();
  });

  it('moves the focus once per request, also when the target changes after it', () => {
    // Made once: a new View would remount the input and lose its focus.
    const tax = shown('tax');
    const withTarget = (focusTarget: string) => slots({ details: [{ ...tax, focusTarget }] });
    const request = { field: 'tax', tick: 1 } as const;
    const { rerender } = render(frameOf(withTarget('#tax')));
    rerender(frameOf(withTarget('#tax'), { focusRequest: request }));
    expect(screen.getByLabelText('tax')).toHaveFocus();
    rerender(frameOf(withTarget('#amount'), { focusRequest: request }));
    expect(screen.getByLabelText('tax')).toHaveFocus();
    rerender(frameOf(withTarget('#amount'), { focusRequest: { ...request, tick: 2 } }));
    expect(screen.getByLabelText('amount')).toHaveFocus();
  });

  it('shows the mode tabs when given, else the fixed text', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      frameOf(slots(), {
        mode: { tabs: { value: 'expense', showTransfer: true, onChange }, text: null },
      }),
    );
    expect(screen.getByRole('tab', { name: 'Transfer' })).toBeInTheDocument();
    rerender(frameOf(slots(), { mode: { tabs: null, text: 'Balance Correction' } }));
    expect(screen.queryByRole('tab', { name: 'Expense' })).toBeNull();
    expect(screen.getByText('Balance Correction')).toBeInTheDocument();
  });

  it('asks a section question with the safe choice focused; a choice and Escape are told apart', async () => {
    const onChoose = vi.fn();
    const onClose = vi.fn();
    const question: QuestionDialogData = {
      title: 'Test question',
      text: 'Pick one.',
      choices: [
        { label: 'Use it', onChoose },
        { label: 'Go back', onChoose: vi.fn() },
      ],
      safe: 1,
      onClose,
    };
    // Asked after the editor is open, as Save does.
    const { rerender } = render(frameOf(slots()));
    rerender(frameOf({ ...slots(), question }));
    expect(screen.getByRole('dialog', { name: 'Test question' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go back' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Use it' }));
    expect(onChoose).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('Editor seam types', () => {
  it('names a focus request field from a closed list, never any string (S11)', () => {
    type FrameField = NonNullable<Parameters<typeof EditorFrame>[0]['focusRequest']>['field'];
    expectTypeOf<FocusRequest['field']>().toEqualTypeOf<EntryFocusKey | SectionId>();
    expectTypeOf<TransferFocusRequest['field']>().toEqualTypeOf<TransferFocusKey | SectionId>();
    expectTypeOf<FrameField>().toEqualTypeOf<EntryFocusKey | TransferFocusKey | SectionId>();
    expectTypeOf<string>().not.toExtend<SectionId>();
  });

  it('gives both editors one submit base (S8)', () => {
    expectTypeOf<keyof SubmitBase>().toEqualTypeOf<
      | 'ready'
      | 'currency'
      | 'accounts'
      | 'books'
      | 'viewedBook'
      | 'scope'
      | 'marks'
      | 'lookup'
      | 'session'
      | 'sections'
      | 'questions'
      | 'stored'
    >();
    expectTypeOf<Parameters<typeof submitEntry>[0]>().toExtend<SubmitBase>();
    expectTypeOf<Parameters<typeof submitTransfer>[0]>().toExtend<SubmitBase>();
  });
});
