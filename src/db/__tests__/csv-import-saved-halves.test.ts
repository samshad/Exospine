// @vitest-environment jsdom
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { openApp } from './csv-import-setup';

const out = (goal = '') =>
  `out,Chequing,-100.00,CAD,2026-01-02,transfer,outflow,posted,tg-1,${goal}`;
const wrong = 'wrong,Savings,-100.00,CAD,2026-01-02,transfer,outflow,posted,tg-1,';
const right = (goal = '') => `in,Savings,100.00,CAD,2026-01-02,transfer,inflow,posted,tg-1,${goal}`;

describe('a second import of a saved Transfer (#693 item 18)', () => {
  it('refuses the half again that the first import refused', async () => {
    const app = await openApp();
    await app.save(app.plan(out(), wrong));
    await app.knows(1);

    const again = app.plan(out(), wrong);
    expect(again.counts).toMatchObject({ entriesToSave: 0, alreadyPresent: 1, rowsSkipped: 1 });
    await app.save(again);
    expect((await app.stored()).map((row) => row.id)).toEqual(['out']);
  });

  it('joins a half that fits, and leaves the saved one and its Goal alone', async () => {
    const app = await openApp();
    await app.save(app.plan(out('g1')));
    await app.knows(1);
    const before = await app.entry('out');

    await app.save(app.plan(out('g1'), right('g2')));
    await waitFor(async () => {
      expect(await app.stored()).toHaveLength(2);
    });
    expect(await app.entry('out')).toEqual(before);
    expect(await app.entry('in')).toMatchObject({ transferGroup: 'tg-1', goalId: null });
  });
});
