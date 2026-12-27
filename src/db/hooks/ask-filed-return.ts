import { filedQuestion, type TaxFilingId, touchedFilings } from '@/domain';
import { DeclinedWriteError } from '@/shared/lib/retrying-save';

import type { ReadClient } from '../client/db-client';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import type { FiledQuestionPort } from './filed-question-port';
import type { PlannedWrite } from './planned-write';

/**
 * The plan to write, after asking about any filed return it would change (ADR 0046). `plan` reads
 * fresh rows on each call: with a filing on record it runs twice, so what is written was planned
 * after the answer, and the second plan asks again only for a filing not yet shown. "Go back"
 * throws `DeclinedWriteError`; a failed read of the filings rejects, so nothing is written.
 */
export async function askFiledReturn<Output>(
  client: ReadClient,
  ask: FiledQuestionPort,
  plan: () => Promise<PlannedWrite<Output>>,
  opener: Element | null = null,
): Promise<PlannedWrite<Output>> {
  const shown = new Set<TaxFilingId>();
  const askAbout = async ({ filed }: PlannedWrite<Output>): Promise<void> => {
    if (filed === undefined) return;
    const [filings, storedBooks, storedCategories] = await Promise.all([
      listTaxFilings(client),
      listBooks(client),
      listCategories(client),
    ]);
    const books = [...storedBooks, ...(filed.books ?? [])];
    const categories = [...storedCategories, ...(filed.categories ?? [])];
    const { before, after, financed } = filed;
    const touch = touchedFilings({
      before,
      after,
      filings,
      books,
      categories,
      ...(financed && { financed }),
    });
    if (touch === null || touch.filings.every((filing) => shown.has(filing.id))) return;
    if (!(await ask(filedQuestion(filed.verb, touch, { total: filed.total, books }), opener))) {
      throw new DeclinedWriteError();
    }
    for (const filing of touch.filings) shown.add(filing.id);
  };

  const first = await plan();
  if (first.filed === undefined || (await listTaxFilings(client)).length === 0) return first;
  await askAbout(first);
  const second = await plan();
  await askAbout(second);
  return second;
}
