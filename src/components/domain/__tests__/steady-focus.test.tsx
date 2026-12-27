import { TooltipProvider } from '@/components/ui/tooltip';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useSecondPressGuard } from '@/shared/hooks/use-second-press-guard';
import { dropDisabledFocus } from '@/test/drop-disabled-focus';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DeleteAction } from '../DeleteAction';
import { FilterChips } from '../entry-filter/FilterChips';
import { DeleteIconButton } from '../RowIconButtons';
import { YearStepper } from '../YearStepper';

describe('a step arrow', () => {
  function Years({ onPick }: { onPick: (year: number) => void }) {
    const [year, setYear] = useState(2025);
    return (
      <TooltipProvider>
        <YearStepper
          year={year}
          from={2024}
          to={2026}
          onPick={(picked) => {
            onPick(picked);
            setYear(picked);
          }}
        />
      </TooltipProvider>
    );
  }

  it('keeps the focus at its end, and a press there does nothing', async () => {
    dropDisabledFocus();
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<Years onPick={onPick} />);
    const next = screen.getByRole('button', { name: 'Next year' });
    next.focus();
    await user.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledExactlyOnceWith(2026);
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    await user.click(next);
    expect(onPick).toHaveBeenCalledOnce();
    expect(next).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(next).not.toHaveAttribute('aria-disabled');
  });

  it.each(['hover', 'focus'])(
    'that is off says its name and opens its tooltip on %s',
    async (by) => {
      const user = userEvent.setup();
      render(
        <TooltipProvider>
          <YearStepper year={2026} from={2024} to={2026} onPick={vi.fn()} />
        </TooltipProvider>,
      );
      // One button and no wrapper with the same name: a screen reader says it once.
      const next = screen.getByRole('button', { name: 'Next year' });
      expect(next).toHaveAttribute('aria-disabled', 'true');
      if (by === 'hover') await user.hover(next);
      else {
        for (let tabs = 0; tabs < 3; tabs += 1) await user.tab();
        expect(next).toHaveFocus();
      }
      expect(await screen.findByRole('tooltip')).toHaveTextContent('Next year');
    },
  );
});

describe('Delete that is off while it reads', () => {
  const read = vi.fn<() => Promise<void>>();

  interface RowProps {
    icon: boolean;
    saving?: boolean;
    /** The page hears that it is busy a moment after the press. */
    late?: boolean;
  }
  function Row({ icon, saving = false, late = false }: RowProps) {
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(false);
    const remove = () => {
      if (late) setTimeout(setBusy, 0, true);
      else setBusy(true);
      void read().then(() => {
        setBusy(false);
        setOpen(true);
      });
    };
    return (
      <TooltipProvider>
        {icon ? (
          <DeleteIconButton label="Delete" busy={busy || saving} onClick={remove} />
        ) : (
          <DeleteAction disabled={busy || saving} onDelete={remove} />
        )}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Can’t delete</DialogTitle>
          </DialogContent>
        </Dialog>
      </TooltipProvider>
    );
  }

  it.each([
    ['the button', false],
    ['the row icon', true],
  ])('has the focus again after Escape, and reads once: %s', async (_, icon) => {
    dropDisabledFocus();
    const user = userEvent.setup();
    let answer: () => void = () => undefined;
    read.mockReset().mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    render(<Row icon={icon} />);
    const button = screen.getByRole('button', { name: 'Delete' });
    button.focus();
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    await user.click(button);
    expect(read).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await act(async () => {
      answer();
      await Promise.resolve();
    });
    expect(await screen.findAllByRole('dialog')).toHaveLength(1);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('keeps the focus when the page turns it off a moment after the press', async () => {
    dropDisabledFocus();
    const user = userEvent.setup();
    read.mockReset().mockReturnValue(new Promise(() => undefined));
    render(<Row icon={false} late />);
    const button = screen.getByRole('button', { name: 'Delete' });
    button.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(button).toHaveAttribute('aria-disabled', 'true');
    });
    expect(button).toHaveFocus();
  });

  it('is really disabled while something else saves', () => {
    render(<Row icon={false} saving />);
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
  });
});

describe('the x of a filter chip', () => {
  function Chips({ fixed = false }: { fixed?: boolean }) {
    useSecondPressGuard();
    const [keys, setKeys] = useState(['one', 'two', 'three']);
    const chips = [...(fixed ? ['period'] : []), ...keys].map((key) => ({ key, label: key }));
    return (
      <div>
        <div>
          <button type="button">Before</button>
        </div>
        <FilterChips
          chips={chips}
          onOpen={vi.fn()}
          canRemove={({ key }) => key !== 'period'}
          onRemove={({ key }) => {
            setKeys((current) => current.filter((other) => other !== key));
          }}
        >
          {fixed && keys.length > 0 && (
            <li>
              <button type="button">Clear all</button>
            </li>
          )}
        </FilterChips>
      </div>
    );
  }
  const x = (key: string) => screen.getByRole('button', { name: `Remove filter: ${key}` });

  it('removes one filter on a held Enter, and the next on a new press', async () => {
    const user = userEvent.setup();
    render(<Chips />);
    x('one').focus();
    await user.keyboard('{Enter>5/}');
    expect(x('two')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(x('three')).toHaveFocus();
  });

  it.each([false, true])(
    'gives the focus to the next x, else the one before (%s)',
    async (fixed) => {
      render(<Chips fixed={fixed} />);
      await userEvent.click(x('two'));
      expect(x('three')).toHaveFocus();
      await userEvent.click(x('three'));
      expect(x('one')).toHaveFocus();
      await userEvent.click(x('one'));
      expect(
        screen.getByRole('button', { name: fixed ? 'Filter: period. Open filters' : 'Before' }),
      ).toHaveFocus();
    },
  );
});
