import { describe, expect, it } from 'vitest';
import type { Category, CategoryId } from '../../categories/category';
import { utcMillis } from '../../dates/instant';
import type { SavedTitle, SavedTitleId } from '../saved-title';
import { learnSavedTitle } from '../saved-title-learning';
import { matchSavedTitle, suggestSavedTitles } from '../saved-title-match';
import { findDuplicateSavedTitle, validateSavedTitle } from '../saved-title-validation';

const cat = (id: string, over: Partial<Category> = {}): Category => ({
  id: id as CategoryId,
  name: id,
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
  ...over,
});
const categories = [
  cat('food'),
  cat('fuel'),
  cat('old', { isArchived: true }),
  cat('cafe', { parentId: 'food' as CategoryId }),
  cat('oldsub', { parentId: 'food' as CategoryId, isArchived: true }),
];
const rule = (id: string, pattern: string, over: Partial<SavedTitle> = {}): SavedTitle => ({
  id: id as SavedTitleId,
  pattern,
  matchMode: 'contains',
  categoryId: 'food' as CategoryId,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(1),
  ...over,
});

describe('matchSavedTitle', () => {
  it('ignores case and spaces', () => {
    const r = matchSavedTitle('  SHELL station ', [rule('1', 'shell')], categories);
    expect(r).toEqual({ categoryId: 'food', subcategoryId: null });
  });
  it('Exact beats Contains', () => {
    const rules = [
      rule('1', 'shell station', { categoryId: 'fuel' as CategoryId }),
      rule('2', 'shell', { matchMode: 'exact' }),
    ];
    expect(matchSavedTitle('Shell', rules, categories)?.categoryId).toBe('food');
    expect(matchSavedTitle('Shell Station', rules, categories)?.categoryId).toBe('fuel');
  });
  it('exact needs the whole title', () => {
    expect(
      matchSavedTitle('shell x', [rule('1', 'shell', { matchMode: 'exact' })], categories),
    ).toBeNull();
  });
  it('longer Contains wins', () => {
    const rules = [
      rule('1', 'shell'),
      rule('2', 'shell express', { categoryId: 'fuel' as CategoryId }),
    ];
    expect(matchSavedTitle('Shell Express 12', rules, categories)?.categoryId).toBe('fuel');
  });
  it('ties go by sort order, then created time, then id', () => {
    const fuel = 'fuel' as CategoryId;
    expect(
      matchSavedTitle(
        'ab',
        [rule('1', 'ab', { sortOrder: 2 }), rule('2', 'ab', { sortOrder: 1, categoryId: fuel })],
        categories,
      )?.categoryId,
    ).toBe('fuel');
    expect(
      matchSavedTitle(
        'ab',
        [
          rule('1', 'ab', { createdAt: utcMillis(5) }),
          rule('2', 'ab', { createdAt: utcMillis(2), categoryId: fuel }),
        ],
        categories,
      )?.categoryId,
    ).toBe('fuel');
    expect(
      matchSavedTitle('ab', [rule('b', 'ab'), rule('a', 'ab', { categoryId: fuel })], categories)
        ?.categoryId,
    ).toBe('fuel');
  });
  it('skips an archived or missing Category', () => {
    const rules = [
      rule('1', 'shell', { categoryId: 'old' as CategoryId }),
      rule('2', 'sh', { categoryId: 'gone' as CategoryId }),
    ];
    expect(matchSavedTitle('shell', rules, categories)).toBeNull();
  });
  it('falls back to the main Category for an archived Subcategory', () => {
    const r = matchSavedTitle(
      'x',
      [rule('1', 'x', { subcategoryId: 'oldsub' as CategoryId })],
      categories,
    );
    expect(r).toEqual({ categoryId: 'food', subcategoryId: null });
    const ok = matchSavedTitle(
      'x',
      [rule('1', 'x', { subcategoryId: 'cafe' as CategoryId })],
      categories,
    );
    expect(ok?.subcategoryId).toBe('cafe');
  });
  it('blank title matches nothing', () => {
    expect(matchSavedTitle('  ', [rule('1', 'x')], categories)).toBeNull();
  });
});

describe('suggestSavedTitles', () => {
  it('puts rules starting with the text first, then higher sort order, then id', () => {
    const rules = [
      rule('1', 'big shell', { sortOrder: 9 }),
      rule('2', 'shell a', { sortOrder: 1 }),
      rule('3', 'shell b', { sortOrder: 5 }),
      rule('4', 'shell c', { sortOrder: 5 }),
    ];
    expect(suggestSavedTitles(' SHELL', rules).map((r) => r.id)).toEqual(['3', '4', '2', '1']);
  });
  it('is empty for blank text', () => {
    expect(suggestSavedTitles('  ', [rule('1', 'a')])).toEqual([]);
  });
});

describe('learnSavedTitle', () => {
  const base = {
    title: ' Shell ',
    categoryId: 'fuel' as CategoryId,
    subcategoryId: null,
    previous: null,
    rules: [] as SavedTitle[],
    categories,
    id: 'new' as SavedTitleId,
    now: utcMillis(99),
  };
  it('creates a Contains rule after the others', () => {
    const r = learnSavedTitle({ ...base, rules: [rule('1', 'x', { sortOrder: 4 })] });
    expect(r?.action).toBe('create');
    expect(r?.title).toMatchObject({
      id: 'new',
      pattern: 'Shell',
      matchMode: 'contains',
      sortOrder: 5,
      createdAt: 99,
    });
  });
  it('updates the rule with the same pattern, keeping its mode', () => {
    const r = learnSavedTitle({ ...base, rules: [rule('1', 'shell', { matchMode: 'exact' })] });
    expect(r?.action).toBe('update');
    expect(r?.title).toMatchObject({ id: '1', matchMode: 'exact', categoryId: 'fuel' });
  });
  it('ignores blank titles and archived or missing Categories', () => {
    expect(learnSavedTitle({ ...base, title: ' ' })).toBeNull();
    expect(learnSavedTitle({ ...base, categoryId: 'old' as CategoryId })).toBeNull();
    expect(learnSavedTitle({ ...base, categoryId: 'gone' as CategoryId })).toBeNull();
  });
  it('an edit learns only if the title or Category changed', () => {
    const same = { title: 'shell', categoryId: 'fuel' as CategoryId };
    expect(learnSavedTitle({ ...base, previous: same })).toBeNull();
    expect(learnSavedTitle({ ...base, previous: { ...same, title: 'other' } })).not.toBeNull();
    expect(
      learnSavedTitle({ ...base, previous: { ...same, categoryId: 'food' as CategoryId } }),
    ).not.toBeNull();
  });
});

describe('validateSavedTitle', () => {
  const draft = {
    pattern: ' Shell ',
    matchMode: 'contains' as const,
    categoryId: 'food' as CategoryId | null,
    subcategoryId: null as CategoryId | null,
  };
  it('trims the pattern', () => {
    const r = validateSavedTitle(draft, categories);
    expect(r.ok && r.value.pattern).toBe('Shell');
  });
  it('reports problems in order', () => {
    const r = validateSavedTitle({ ...draft, pattern: ' ', categoryId: null }, categories);
    expect(!r.ok && r.error).toEqual(['pattern-required', 'category-required']);
  });
  it('needs a main Category', () => {
    const r = validateSavedTitle({ ...draft, categoryId: 'cafe' as CategoryId }, categories);
    expect(!r.ok && r.error).toEqual(['category-not-main']);
  });
  it('needs the Subcategory under the Category', () => {
    const bad = validateSavedTitle({ ...draft, subcategoryId: 'fuel' as CategoryId }, categories);
    expect(!bad.ok && bad.error).toEqual(['subcategory-not-in-category']);
    expect(
      validateSavedTitle({ ...draft, subcategoryId: 'cafe' as CategoryId }, categories).ok,
    ).toBe(true);
  });
});

describe('findDuplicateSavedTitle', () => {
  const rules = [rule('1', 'Shell')];
  it('finds the same pattern ignoring case and spaces', () => {
    expect(findDuplicateSavedTitle(' shell ', rules, null)?.id).toBe('1');
  });
  it('ignores the rule being edited', () => {
    expect(findDuplicateSavedTitle('shell', rules, '1' as SavedTitleId)).toBeNull();
  });
});
