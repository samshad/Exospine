import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNT_ID, parseAccountId } from '../account';

describe('parseAccountId', () => {
  it('accepts a non-empty id and keeps it as it is', () => {
    expect(parseAccountId('default')).toEqual({ ok: true, value: DEFAULT_ACCOUNT_ID });
    expect(parseAccountId('a-7')).toEqual({ ok: true, value: 'a-7' });
  });

  it.each(['', ' ', ' a', 'a ', '\ta'])('rejects %j', (raw) => {
    expect(parseAccountId(raw)).toEqual({ ok: false, error: 'invalid-account-id' });
  });
});
