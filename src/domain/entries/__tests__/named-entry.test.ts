import { describe, expect, it } from 'vitest';

import { namedEntryBuilder, parseAccountId, parseCategoryId } from '../..';
import { account, category, standardEntry } from '../../__tests__/standard-entry-fixtures';

const food = category('food', { name: 'Food' });
const coffee = category('coffee', { name: 'Coffee', parentId: food.id });

describe('namedEntryBuilder', () => {
  it('adds the Account label and the Category path to each Entry', () => {
    const named = namedEntryBuilder([account({ last4: '1234' })], [food, coffee]);
    const entry = standardEntry({ subcategoryId: coffee.id });
    expect(named(entry)).toEqual({
      entry,
      accountName: 'Cash \u2022\u20221234',
      categoryName: 'Food › Coffee',
    });
  });

  it('says "Unknown account" and has no Category name when they are not loaded', () => {
    const accountId = parseAccountId('gone');
    const categoryId = parseCategoryId('gone');
    if (!accountId.ok || !categoryId.ok) throw new Error('bad test id');
    const entry = standardEntry({ accountId: accountId.value, categoryId: categoryId.value });
    expect(namedEntryBuilder([account()], [food])(entry)).toMatchObject({
      accountName: 'Unknown account',
      categoryName: null,
    });
  });
});
