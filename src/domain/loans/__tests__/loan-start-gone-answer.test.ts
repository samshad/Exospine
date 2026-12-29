/** #700: what `answerLoanEdit` says of a rename sent while the start row is gone. */
import { describe, expect, it } from 'vitest';

import { utcMillis } from '../..';
import { answerLoanEdit, checkLoanEdit } from '../loan-edit-check';
import { BOTH_MODES, goneRead, lists, wishFor } from './loan-start-gone-fixtures';

describe.each(BOTH_MODES)('answerLoanEdit while the start row is gone, %s', (_, make) => {
  const first = make();
  const wish = wishFor(first, { name: 'Till' });
  const read = goneRead(first);
  const written = checkLoanEdit(wish, read, lists());
  if (!written.ok) throw new Error(written.error.reason);
  const sent = { wish, first: read, written: written.value, ownMarker: false };

  it('says a rename that is stored has landed', () => {
    const now = goneRead(written.value, {}, { updatedAt: utcMillis(20) });
    expect(answerLoanEdit(sent, now, lists())).toEqual({ answer: 'landed' });
  });

  it('plans a rename that was held back', () => {
    expect(answerLoanEdit(sent, goneRead(first), lists())).toMatchObject({
      answer: 'plan',
      loan: { name: 'Till', principal: 20000 },
    });
  });
});
