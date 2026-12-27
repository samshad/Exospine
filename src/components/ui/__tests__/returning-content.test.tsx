import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { Dialog, DialogContent, DialogTitle } from '../dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '../sheet';

interface BoxProps {
  title: string;
  onClose: () => void;
  children?: ReactNode;
}

function Box({ title, onClose, children }: BoxProps) {
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function SheetBox({ title, onClose, children }: BoxProps) {
  return (
    <Sheet open onOpenChange={onClose}>
      <SheetContent aria-describedby={undefined}>
        <SheetTitle>{title}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));
const focusOn = (name: string) =>
  waitFor(() => {
    expect(button(name)).toHaveFocus();
  });

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ['dialog', Box],
  ['sheet', SheetBox],
])(
  'gives the focus back to the button that opened a %s with an autoFocus field',
  async (_, Part) => {
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            onClick={() => {
              setOpen(true);
            }}
          >
            Open
          </button>
          {open && (
            <Part
              title="One"
              onClose={() => {
                setOpen(false);
              }}
            >
              <input aria-label="Amount" autoFocus />
            </Part>
          )}
        </>
      );
    }
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    expect(screen.getByLabelText('Amount')).toHaveFocus();
    await user.keyboard('{Escape}');
    await focusOn('Open');
  },
);

it('gives the focus to nobody when nothing had it as the dialog opened', async () => {
  const page = (open: boolean) => (
    <>
      <button>Beside</button>
      {open && <Box title="Late" onClose={vi.fn()} />}
    </>
  );
  const view = render(page(false));
  expect(document.body).toHaveFocus();
  view.rerender(page(true));
  view.rerender(page(false));
  await wait(20);
  expect(document.body).toHaveFocus();
});

it('does nothing when the page is gone before Radix sends its close event', async () => {
  const page = (open: boolean) => (
    <>
      <button>Open</button>
      {open && <Box title="One" onClose={vi.fn()} />}
    </>
  );
  const view = render(page(false));
  button('Open').focus();
  view.rerender(page(true));
  const failed = vi.fn((event: Event) => {
    event.preventDefault();
  });
  window.addEventListener('error', failed);
  view.unmount();
  vi.stubGlobal('document', undefined);
  await new Promise((resolve) => setTimeout(resolve, 20));
  vi.unstubAllGlobals();
  window.removeEventListener('error', failed);
  expect(failed).not.toHaveBeenCalled();
});

it('gives the focus back to the button of the menu it was opened from', async () => {
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger>More</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              onSelect={() => {
                setOpen(true);
              }}
            >
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {open && (
          <Box
            title="Sure?"
            onClose={() => {
              setOpen(false);
            }}
          />
        )}
      </>
    );
  }
  const user = userEvent.setup();
  render(<Page />);
  button('More').focus();
  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
  await screen.findByRole('dialog', { name: 'Sure?' });
  await wait(20);
  await user.keyboard('{Escape}');
  await focusOn('More');
});

/** "Two" is opened from "One"; with `replace` it takes its place. */
function TwoDialogs({ replace }: { replace: boolean }) {
  const [shown, setShown] = useState<readonly string[]>([]);
  return (
    <>
      <button
        onClick={() => {
          setShown(['One']);
        }}
      >
        Open
      </button>
      {shown.map((title) => (
        <Box
          key={title}
          title={title}
          onClose={() => {
            setShown(shown.filter((other) => other !== title));
          }}
        >
          {title === 'One' && (
            <button
              onClick={() => {
                setShown(replace ? ['Two'] : ['One', 'Two']);
              }}
            >
              Next
            </button>
          )}
        </Box>
      ))}
    </>
  );
}

it('gives the focus back inside the dialog it was opened from, then behind that one', async () => {
  const user = userEvent.setup();
  render(<TwoDialogs replace={false} />);
  await user.click(button('Open'));
  await user.click(button('Next'));
  await screen.findByRole('dialog', { name: 'Two' });
  await user.keyboard('{Escape}');
  await focusOn('Next');
  await user.keyboard('{Escape}');
  await focusOn('Open');
});

it('goes back past a dialog that closed as this one opened', async () => {
  const user = userEvent.setup();
  render(<TwoDialogs replace />);
  await user.click(button('Open'));
  await user.click(button('Next'));
  await screen.findByRole('dialog', { name: 'Two' });
  await wait(20);
  await user.keyboard('{Escape}');
  await focusOn('Open');
});

function BusyOpener({ busy, open }: { busy: boolean; open: boolean }) {
  return (
    <>
      <button disabled={busy}>Pay</button>
      <button>Beside</button>
      {open && <Box title="Sure?" onClose={vi.fn()} />}
    </>
  );
}

it('waits for an opener that is turned off, unless the focus moves on', async () => {
  const view = render(<BusyOpener busy={false} open={false} />);
  button('Pay').focus();
  view.rerender(<BusyOpener busy={false} open />);
  view.rerender(<BusyOpener busy open={false} />);
  await wait(20);
  expect(document.body).toHaveFocus();
  view.rerender(<BusyOpener busy={false} open={false} />);
  await focusOn('Pay');

  view.rerender(<BusyOpener busy={false} open />);
  view.rerender(<BusyOpener busy open={false} />);
  await wait(20);
  button('Beside').focus();
  view.rerender(<BusyOpener busy={false} open={false} />);
  await wait(20);
  expect(button('Beside')).toHaveFocus();
});

/** Keeps a closing dialog on the page until `fadeOut`, as its closing animation does in a browser. */
function animateClose() {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
    const styles = real(node, pseudo);
    if (node.getAttribute('role') === 'dialog') {
      Object.defineProperty(styles, 'animationName', {
        get: () => (node.getAttribute('data-state') === 'closed' ? 'exit' : 'none'),
      });
    }
    return styles;
  });
}
const dialog = (name: string) => screen.getByRole('dialog', { name, hidden: true });
const inside = (name: string) => screen.getByRole('button', { name: `In ${name}`, hidden: true });
function fadeOut(name: string) {
  const ended = Object.assign(new Event('animationend'), { animationName: 'exit' });
  fireEvent(dialog(name), ended);
}

/** Both stay mounted, so one opened again while it fades is the same dialog on the page. */
function Fading({ one = false, two = false }: { one?: boolean; two?: boolean }) {
  return (
    <>
      <button>Open</button>
      <Dialog open={one}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>One</DialogTitle>
          <button>In One</button>
        </DialogContent>
      </Dialog>
      <Sheet open={two}>
        <SheetContent aria-describedby={undefined}>
          <SheetTitle>Two</SheetTitle>
          <button>In Two</button>
        </SheetContent>
      </Sheet>
    </>
  );
}

it.each([
  ['dialog', 'One', { one: true }],
  ['sheet', 'Two', { two: true }],
])('goes back to the first opener of a %s opened again while it fades', async (_, name, shown) => {
  animateClose();
  const view = render(<Fading />);
  button('Open').focus();
  view.rerender(<Fading {...shown} />);
  const first = dialog(name);
  expect(inside(name)).toHaveFocus();
  view.rerender(<Fading />);
  expect(inside(name)).toHaveFocus();
  view.rerender(<Fading {...shown} />);
  view.rerender(<Fading />);
  expect(dialog(name)).toBe(first);
  fadeOut(name);
  await focusOn('Open');
});

it('goes back to the first opener when two fading dialogs opened each other', async () => {
  animateClose();
  const view = render(<Fading />);
  button('Open').focus();
  view.rerender(<Fading one />);
  expect(inside('One')).toHaveFocus();
  view.rerender(<Fading one two />);
  expect(inside('Two')).toHaveFocus();
  view.rerender(<Fading two />);
  view.rerender(<Fading one two />);
  expect(inside('Two')).toHaveFocus();
  view.rerender(<Fading />);
  fadeOut('Two');
  await wait(20);
  fadeOut('One');
  await focusOn('Open');
});
