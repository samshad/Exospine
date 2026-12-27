/** A form whose waiting save is refused for good says why, with the lasting message (#700). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { NEW_FORMS, REOPENED } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const why = (name: string) =>
  `Not saved: ${name}. Its account no longer exists. Please check it and try again.`;

const inside = (form: string) => within(screen.getByRole('dialog', { name: form }));
const line = (form: string) => inside(form).getByRole('status');

async function open(path: string, form: string, field: string) {
  const app = await openKeptApp(
    '/accounts',
    REOPENED.flatMap(({ seed }) => [...seed]),
  );
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go(path);
  await screen.findByRole('dialog', { name: form });
  await inside(form).findByLabelText(field);
  return app;
}

/** Saves what was typed while storage fails; the retry then refuses it for good. */
async function saveThenRefuse(form: string, another?: string) {
  const app = opened;
  if (app === undefined) throw new Error('Open a form first.');
  app.refuse();
  await app.user.click(inside(form).getByRole('button', { name: 'Save' }));
  await app.settle();
  if (another !== undefined) {
    await app.write('another', { sql: 'DELETE FROM entries WHERE id = ?', params: [another] });
  }
  app.refuseForGood((params) => (params.includes(another) ? 'Elsewhere' : 'Mine'));
  await app.retry();
  await waitFor(() => {
    expect(line(form)).toHaveTextContent(why('Mine'));
  });
}

describe.each(REOPENED)('$form, refused after it waited', ({ form, path, field }) => {
  it('says why where it said that it waits, until the next change', async () => {
    const app = await open(path, form, field);
    await app.user.type(inside(form).getByLabelText(field), 'x');
    await saveThenRefuse(form, 'elsewhere');

    expect(line(form)).not.toHaveTextContent('Elsewhere');
    const banner = within(screen.getByRole('group', { name: 'Changes not saved', hidden: true }));
    expect(banner.getByText(why('Mine'))).toBeInTheDocument();
    expect(banner.getByText(why('Elsewhere'))).toBeInTheDocument();

    await app.user.type(inside(form).getByLabelText(field), 'y');
    expect(line(form)).toBeEmptyDOMElement();
  });
});

describe('A new Budget, refused after it waited', () => {
  const [, budget] = NEW_FORMS;

  it('says why until the next Save', async () => {
    const app = await open(budget.path, budget.form, budget.field);
    await app.user.type(inside(budget.form).getByLabelText(budget.field), 'Travel');
    await app.user.type(inside(budget.form).getByLabelText(budget.amount), '50');
    await saveThenRefuse(budget.form);

    app.refuse();
    await app.user.click(inside(budget.form).getByRole('button', { name: 'Save' }));
    await app.settle();
    expect(line(budget.form)).toHaveTextContent('1 change not saved. Retrying…');
    expect(line(budget.form)).not.toHaveTextContent('Not saved:');
  });
});

/** The Account form has no Delete. */
describe.each(REOPENED.filter(({ form }) => form !== 'Edit account'))(
  '$form, a Save and then a Delete refused',
  ({ form, path, field }) => {
    it('does not say the sentence of the Save again', async () => {
      const app = await open(path, form, field);
      await app.user.type(inside(form).getByLabelText(field), 'x');
      await saveThenRefuse(form);

      app.refuse();
      await app.user.click(inside(form).getByRole('button', { name: 'Delete' }));
      await app.settle();
      app.refuseForGood(() => 'Mine');
      await app.retry();

      expect(app.unsaved()).toBe(0);
      expect(line(form)).toBeEmptyDOMElement();
    });
  },
);

describe.each(REOPENED)('$form, saved again after a refusal', ({ form, path, field }) => {
  it('takes the reason away while that Save is on its way', async () => {
    const app = await open(path, form, field);
    await app.user.type(inside(form).getByLabelText(field), 'x');
    await saveThenRefuse(form);

    const release = app.hold();
    await app.user.click(inside(form).getByRole('button', { name: 'Save' }));
    await app.settle();
    expect(line(form)).toBeEmptyDOMElement();
    release();
    await app.settle();
  });
});
