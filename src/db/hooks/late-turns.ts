import type { ReadClient } from '../client/db-client';

/** Per open database: the last late plan. Each one reads what the one before it stored, so kept Restores and Undos that rest on the same rows (one Loan, the Categories) do not hold each other back over and over. */
const lastTurn = new WeakMap<ReadClient, Promise<void>>();

/** Waits for the late plans asked for before; the next one waits until `endTurn` is called. */
export async function takeTurn(client: ReadClient): Promise<() => void> {
  const before = lastTurn.get(client);
  let endTurn: () => void = () => undefined;
  lastTurn.set(
    client,
    new Promise((done) => {
      endTurn = done;
    }),
  );
  await before;
  return endTurn;
}
