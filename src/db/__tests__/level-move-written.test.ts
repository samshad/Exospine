import type { CategoryId } from '@/domain';
import { expect, it } from 'vitest';

import { testCategory } from '../testing/catalog-fixtures';
import { levelMoveWritten } from '../hooks/category-save-plan';

const id = (name: string) => name as CategoryId;
const main = (name: string) => testCategory({ id: id(name), name });
const bank = (under: string | null) =>
  testCategory({ id: id('bank'), name: 'Bank', parentId: under === null ? null : id(under) });
const OLD = main('old');
const NEW = main('new');
const THIRD = main('third');

it.each([
  ['stands under its new main Category', 'old', 'new', [OLD, NEW, bank('new')], true],
  ['stands under its old main Category', 'old', 'new', [OLD, NEW, bank('old')], false],
  ['old main was merged into a third one', 'old', 'new', [NEW, THIRD, bank('third')], false],
  ['old main was merged into the new one', 'old', 'new', [NEW, bank('new')], true],
  ['new main was merged after the move', 'old', 'new', [OLD, THIRD, bank('third')], true],
  ['new main was merged into the old one', 'old', 'new', [OLD, bank('old')], false],
  ['an earlier move put it there', 'old', 'new', [OLD, NEW, THIRD, bank('third')], false],
  ['both are gone: taken for written', 'old', 'new', [THIRD, bank('third')], true],
  ['became a main Category', 'old', null, [OLD, bank(null)], true],
  ['old main merged, not yet a main Category', 'old', null, [THIRD, bank('third')], false],
  ['is still a main Category', null, 'new', [NEW, bank(null)], false],
  ['was a main one, new main merged after', null, 'new', [THIRD, bank('third')], true],
  ['is gone', 'old', 'new', [OLD, NEW], false],
] as const)('%s', (_name, from, to, stored, written) => {
  const move = { id: id('bank'), from: from && id(from), to: to && id(to) };
  expect(levelMoveWritten(move, stored)).toBe(written);
});
