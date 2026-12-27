import type { BookId, CategoryId, Entry, EntryId, FiledQuestion } from '@/domain';
import { DeclinedWriteError } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { askFiledReturn } from '../hooks/ask-filed-return';
import { FiledQuestionProvider } from '../hooks/filed-question-port';
import type { PlannedWrite } from '../hooks/planned-write';
import { useReadThenWrite } from '../hooks/read-then-write';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { bookSeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

/** A Posted Shop expense dated inside Q3 2026. */
const covered = testEntry({
  id: 'e1' as EntryId,
  bookId: 'shop' as BookId,
  occurredOn: testTaxFiling('q3').periodStart,
});

async function open({ filed = true } = {}): Promise<Database> {
  const database = await openBinDatabase();
  await database.tracker.write('entry:seed', [
    ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
    ...(filed ? [taxFilingStatement(testTaxFiling('q3'))] : []),
  ]);
  return database;
}

const statements = [
  { sql: "INSERT INTO device_preferences (key, value) VALUES ('written', '1')", params: [] },
];

const planned = (over: Partial<PlannedWrite<number>> = {}): PlannedWrite<number> => ({
  key: 'entry:e1',
  statements,
  result: 1,
  filed: { verb: 'delete', before: [covered], after: [], total: 1 },
  ...over,
});

const written = async (database: Database) =>
  (await database.client.query("SELECT key FROM device_preferences WHERE key = 'written'")).length;

/** A plan that names no rows for the guard, such as an Undo. */
const unfiled: PlannedWrite<number> = { key: 'entry:e1', statements, result: 1 };

const failFilingsRead = (database: Database) => database.client.query('DROP TABLE tax_filings');

const yes = () => vi.fn<(question: FiledQuestion) => Promise<boolean>>().mockResolvedValue(true);

describe('the shared write step and filed returns (rule 6)', () => {
  it('writes a plan with no filed part without reading the filings', async () => {
    const database = await open();
    await failFilingsRead(database);
    const ask = yes();
    const plan = vi.fn(() => Promise.resolve(unfiled));
    await expect(askFiledReturn(database.client, ask, plan)).resolves.toMatchObject({ result: 1 });
    expect(plan).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
  });

  it('fails when the filings cannot be read', async () => {
    const database = await open();
    await failFilingsRead(database);
    const ask = yes();
    await expect(
      askFiledReturn(database.client, ask, () => Promise.resolve(planned())),
    ).rejects.toThrow(/tax_filings/);
    expect(ask).not.toHaveBeenCalled();
  });

  it('fails when the filings cannot be read after the answer', async () => {
    const database = await open();
    let calls = 0;
    await expect(
      askFiledReturn(database.client, yes(), async () => {
        calls += 1;
        if (calls === 2) await failFilingsRead(database);
        return planned();
      }),
    ).rejects.toThrow(/tax_filings/);
    expect(calls).toBe(2);
  });

  /** A CSV import of one covered row, with what the write adds beside it. */
  async function asksAboutImport(
    row: Entry,
    added: Partial<NonNullable<PlannedWrite<number>['filed']>>,
  ) {
    const database = await open();
    const ask = yes();
    const filed = { verb: 'import' as const, before: [], after: [row], total: 1, ...added };
    await askFiledReturn(database.client, ask, () => Promise.resolve(planned({ filed })));
    expect(ask).toHaveBeenCalledTimes(1);
  }

  it('asks about an Entry in a Book the write adds', async () => {
    const bookId = 'new-book' as BookId;
    const books = [testBook({ id: bookId, name: 'New' })];
    await asksAboutImport({ ...covered, bookId }, { books });
  });

  it('asks about an Entry with a Category the write adds', async () => {
    const categoryId = 'new-category' as CategoryId;
    const categories = [testCategory({ id: categoryId, name: 'New' })];
    await asksAboutImport({ ...covered, categoryId }, { categories });
  });

  it('writes the first plan when no filing is on record', async () => {
    const database = await open({ filed: false });
    const plan = vi.fn(() => Promise.resolve(planned()));
    await askFiledReturn(database.client, yes(), plan);
    expect(plan).toHaveBeenCalledTimes(1);
  });

  it('asks, then writes the plan made after the answer', async () => {
    const database = await open();
    const ask = yes();
    let calls = 0;
    const result = await askFiledReturn(database.client, ask, () => {
      calls += 1;
      expect(ask).toHaveBeenCalledTimes(calls - 1);
      return Promise.resolve(planned({ result: calls }));
    });
    expect(result.result).toBe(2);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0].text).toBe(
      'This entry is dated inside Q3 2026, which you already filed. Deleting it changes that return.',
    );
  });

  it('asks again for a filing that appears between the two plans', async () => {
    const database = await open();
    const ask = vi.fn(async () => {
      if (ask.mock.calls.length === 1) {
        await database.tracker.write('entry:later', [
          taxFilingStatement(testTaxFiling('q3-again')),
        ]);
      }
      return true;
    });
    await askFiledReturn(database.client, ask, () => Promise.resolve(planned()));
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('stops on "Go back" to the second question', async () => {
    const database = await open();
    let calls = 0;
    const touched = planned();
    const plan = () => {
      calls += 1;
      // Nothing is covered at first; the fresh rows are.
      return Promise.resolve(
        calls === 1
          ? planned({ filed: { verb: 'delete', after: [], total: 1, before: [] } })
          : touched,
      );
    };
    await expect(
      askFiledReturn(database.client, () => Promise.resolve(false), plan),
    ).rejects.toBeInstanceOf(DeclinedWriteError);
  });
});

describe('useReadThenWrite and filed returns', () => {
  const render = (database: Database, plan: PlannedWrite<number>) =>
    renderHook(() => useReadThenWrite<null, number>(() => Promise.resolve(plan), []), {
      wrapper: wrapperFor(database),
    }).result;

  it('writes the plan made after the answer', async () => {
    const database = await open();
    const ask = yes();
    let calls = 0;
    const plan = () => {
      calls += 1;
      const sql = `INSERT INTO device_preferences (key, value) VALUES ('written-${String(calls)}', '1')`;
      return Promise.resolve(planned({ result: calls, statements: [{ sql, params: [] }] }));
    };
    const Wrapper = wrapperFor(database);
    const hook = renderHook(() => useReadThenWrite<null, number>(plan, []), {
      wrapper: ({ children }) => (
        <Wrapper>
          <FiledQuestionProvider value={ask}>{children}</FiledQuestionProvider>
        </Wrapper>
      ),
    }).result;
    await act(() => expect(hook.current.mutateAsync(null)).resolves.toBe(2));
    expect(ask).toHaveBeenCalledTimes(1);
    const rows = await database.client.query(
      "SELECT key FROM device_preferences WHERE key LIKE 'written-%'",
    );
    expect(rows).toEqual([{ key: 'written-2' }]);
  });

  it('writes nothing when nobody can ask', async () => {
    const database = await open();
    const hook = render(database, planned());
    await act(() => expect(hook.current.mutateAsync(null)).rejects.toThrow('No screen can ask'));
    expect(await written(database)).toBe(0);
  });

  it('asks also when the plan has no statements', async () => {
    const database = await open();
    const hook = render(database, planned({ statements: [] }));
    await act(() => expect(hook.current.mutateAsync(null)).rejects.toThrow('No screen can ask'));
  });

  it('writes a plan that names no rows as before, with no one to ask', async () => {
    const database = await open();
    const hook = render(database, unfiled);
    await act(() => hook.current.mutateAsync(null));
    expect(await written(database)).toBe(1);
  });

  it.each(['a button', 'nothing'])(
    'hands the question what was focused before the write read anything: %s',
    async (focused) => {
      const database = await open();
      const ask = yes();
      const button = document.body.appendChild(document.createElement('button'));
      if (focused === 'a button') button.focus();
      const plan = () => {
        button.blur();
        return Promise.resolve(planned());
      };
      const Wrapper = wrapperFor(database);
      const hook = renderHook(() => useReadThenWrite<null, number>(plan, []), {
        wrapper: ({ children }) => (
          <Wrapper>
            <FiledQuestionProvider value={ask}>{children}</FiledQuestionProvider>
          </Wrapper>
        ),
      });
      await act(() => hook.result.current.mutateAsync(null));
      const opener = focused === 'a button' ? button : null;
      expect(ask).toHaveBeenCalledWith(expect.anything(), opener);
      button.remove();
    },
  );
});
