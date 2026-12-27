/** A late reason that appears in a form is brought into view, once for each refusal (#700). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { REOPENED } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const inside = (form: string) => within(screen.getByRole('dialog', { name: form }));
const line = (form: string) => inside(form).getByRole('status');

describe.each(REOPENED)('$form, a late refusal', ({ form, path, field }) => {
  it('scrolls its reason into view, again for the next one, and keeps the focus', async () => {
    // Where the focus was at each scroll: a focus given back afterwards would scroll away again.
    const focused: (Element | null)[] = [];
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {
      focused.push(document.activeElement);
    });
    // Other parts of the app may scroll too: only the calls on the reason count.
    const onReason = () =>
      scroll.mock.contexts.flatMap((element, call) =>
        element instanceof Element && element.textContent.startsWith('Not saved:')
          ? [scroll.mock.calls[call]?.[0]]
          : [],
      );
    const app = await openKeptApp(
      '/accounts',
      REOPENED.flatMap(({ seed }) => [...seed]),
    );
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(path);
    await screen.findByRole('dialog', { name: form });
    const input = await inside(form).findByLabelText(field);

    const saveByEnter = async () => {
      app.refuse();
      await app.user.type(input, 'x{Enter}');
      await app.settle();
      expect(line(form)).toHaveTextContent('1 change not saved. Retrying…');
    };
    const refuse = async () => {
      app.refuseForGood(() => 'Mine');
      await app.retry();
      await waitFor(() => {
        expect(line(form)).toHaveTextContent('Not saved: Mine.');
      });
    };

    await saveByEnter();
    expect(scroll.mock.contexts).not.toContain(line(form));
    expect(onReason()).toEqual([]);
    await refuse();
    expect(onReason()).toEqual([{ block: 'nearest' }]);
    expect(input).toHaveFocus();

    await saveByEnter();
    await refuse();
    expect(onReason()).toEqual([{ block: 'nearest' }, { block: 'nearest' }]);
    expect(input).toHaveFocus();
    expect(focused.at(-1)).toBe(input);
  });
});
