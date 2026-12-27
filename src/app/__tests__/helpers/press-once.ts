import type { Statement } from '@/db';
import { act, screen } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';

/** Logs every row that is really stored, changed or deleted. */
const LOG: Statement[] = [
  { sql: 'CREATE TABLE seen (what TEXT)' },
  ...['INSERT', 'UPDATE', 'DELETE'].map((event) => ({
    sql: `CREATE TRIGGER see_${event} AFTER ${event} ON entries
      BEGIN INSERT INTO seen VALUES ('${event}'); END`,
  })),
  {
    sql: `CREATE TRIGGER see_bin AFTER INSERT ON recently_deleted
      BEGIN INSERT INTO seen VALUES ('BIN'); END`,
  },
];

export async function openCounted(path: string, seed: readonly Statement[]) {
  const app = await openKeptApp(path, [...seed, ...LOG]);
  const press = (name: string) => screen.findByRole('button', { name });
  return {
    ...app,
    press,
    stored: async (what: string) =>
      (await app.query(`SELECT what FROM seen WHERE what = '${what}'`)).length,
    waiting: async () =>
      (await app.query("SELECT id FROM entries WHERE status = 'scheduled'")).length,
  };
}
export type CountedApp = Awaited<ReturnType<typeof openCounted>>;

/**
 * As a real double click: the second press comes a moment after the first, before the button is
 * drawn disabled, and reads what is stored while the first write is still on its way. Two presses
 * in the very same moment do not show the fault of Respread: the Save Tracker then sends only one.
 */
export async function twiceOnTheWay(app: CountedApp, button: HTMLElement, gap = 3) {
  const land = app.hold();
  await act(async () => {
    button.click();
    for (let turn = 0; turn < gap; turn += 1) await Promise.resolve();
    expect(button).toBeEnabled();
    button.click();
  });
  await app.settle();
  land();
  await app.settle();
}
