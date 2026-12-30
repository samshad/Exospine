// @vitest-environment node
import { type EntryId, type MinorUnits, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { getEntry } from '../repositories/entries-repository';
import {
  payLoan,
  paymentLanded,
  readWaitingEntries,
} from '../repositories/loan-actions-repository';
import { entryStandsAs, holds } from '../repositories/loan-guards';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { ACCOUNT, AT_880, date, envAt, interestSeed, LOAN, openLoan } from './loan-action-setup';

const DUE = date('2027-01-10');

describe('A1c — Installment payment ids, stamps, and Boss-Man refinement #4', () => {
  it('names the payment <installmentId>_p and stamps after-source at installment.updatedAt + 1', async () => {
    const client = await openLoan();
    const first = (await readWaitingEntries(client, LOAN))[0];
    if (first === undefined) throw new Error('missing installment');

    const planned = await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: first.amount,
        date: DUE,
        today: DUE,
        accountId: null,
        paying: first.id,
        exact: true,
      },
      envAt(99_999, 'g1', 'after-source'),
    );
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;

    const created = planned.value.created[0];
    expect(created?.id).toBe(`${first.id}_p`);
    expect(created?.createdAt).toBe(Number(first.updatedAt) + 1);
    expect(created?.updatedAt).toBe(Number(first.updatedAt) + 1);
    expect(planned.value.paidMarker).toBeTruthy();

    await client.transaction(planned.value.statements);
    const stored = await getEntry(client, `${first.id}_p` as EntryId);
    expect(stored).toMatchObject({
      id: `${first.id}_p`,
      status: 'posted',
      createdAt: Number(first.updatedAt) + 1,
      updatedAt: Number(first.updatedAt) + 1,
    });
    expect(await paymentLanded(client, planned.value.undo, planned.value.paidMarker)).toBe(true);
    expect(await paymentLanded(client, planned.value.undo, 'wrong-marker-id')).toBe(false);
    await client.close();
  });

  it('raises payment stamp above existing <id>_p Delete Marker for both now and after-source', async () => {
    const client = await openLoan();
    const first = (await readWaitingEntries(client, LOAN))[0];
    if (first === undefined) throw new Error('missing installment');

    await client.transaction([
      insertMarkerStatement({
        id: 'old-m',
        tableName: 'entries',
        rowId: `${first.id}_p`,
        deletedAt: utcMillis(80_000),
      }),
    ]);

    const baseInput = {
      loanId: LOAN,
      seen: null,
      amount: first.amount,
      date: DUE,
      today: DUE,
      accountId: null,
      paying: first.id,
      exact: true,
    };

    const autoPlanned = await payLoan(client, baseInput, envAt(10_000, 'g2', 'after-source'));
    expect(autoPlanned.ok).toBe(true);
    if (autoPlanned.ok) {
      expect(autoPlanned.value.created[0]?.createdAt).toBe(80_001);
      expect(autoPlanned.value.created[0]?.updatedAt).toBe(80_001);
    }

    const pressPlanned = await payLoan(client, baseInput, envAt(10_000, 'g3', 'now'));
    expect(pressPlanned.ok).toBe(true);
    if (pressPlanned.ok) {
      expect(pressPlanned.value.created[0]?.createdAt).toBe(80_001);
      expect(pressPlanned.value.created[0]?.updatedAt).toBe(80_001);
    }
    await client.close();
  });

  it('Boss-Man #4: entryStandsAs requires matching amount and loan_interest_amount, not just id + created_at', async () => {
    const client = await openLoan(AT_880);
    await client.transaction(interestSeed());
    const first = (await readWaitingEntries(client, LOAN))[0];
    if (first === undefined) throw new Error('missing installment');

    const planned = await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: first.amount,
        interest: first.loanInterestAmount ?? 0,
        date: DUE,
        today: DUE,
        accountId: ACCOUNT,
        paying: first.id,
        exact: true,
      },
      envAt(50_000, 'g-int', 'now'),
    );
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    await client.transaction(planned.value.statements);

    const written = planned.value.created[0];
    if (written === undefined) throw new Error('missing created');
    expect(await holds(client, entryStandsAs(written))).toBe(true);
    expect(
      await holds(
        client,
        entryStandsAs({ ...written, amount: (Number(written.amount) + 100) as MinorUnits }),
      ),
    ).toBe(false);
    expect(
      await holds(
        client,
        entryStandsAs({
          ...written,
          loanInterestAmount: (Number(written.loanInterestAmount ?? 0) + 50) as MinorUnits,
        }),
      ),
    ).toBe(false);
    await client.close();
  });
});
