import { describe, expect, it } from 'vitest';
import { repairBackupLinks, type BackupData } from '../backup-schema';
import { backup, category, entry, expectRepair } from './backup-repair-data';

const base = backup().categories;
const withCategories = (...more: BackupData['categories']) => [...base, ...more];
const income = { kind: 'income' };
const salary = category('salary', null, income);
const past = category('past', null, { is_archived: 1 });

/** An Entry booked on the lost Subcategory `latte` under the given Category. */
const latteEntry = (id: string, category_id: string | null) =>
  entry(id, { category_id, subcategory_id: 'latte' });

/** An Entry that moved up to `latte` once it became a main Category. */
const movedEntry = (id: string) => entry(id, { category_id: 'latte', subcategory_id: null });

describe('a lost Subcategory whose Entries name one live main Category', () => {
  it.each([
    ['one Entry', ['e1']],
    ['several Entries', ['e1', 'e2', 'e3']],
  ])('goes under it, keeping the pair of %s and counting one', (_, ids) => {
    const entries = ids.map((id) => latteEntry(id, 'fun'));
    const input = backup({ categories: withCategories(category('latte', 'gone')), entries });
    expectRepair(input, { categories: withCategories(category('latte', 'fun')) }, 1);
  });

  it.each([
    ['income', 'fun', 'expense'],
    ['expense', 'salary', 'income'],
  ])('turns from %s to the Kind of the main Category %s', (from, main, to) => {
    const input = backup({
      categories: withCategories(salary, category('latte', 'gone', { kind: from })),
      entries: [latteEntry('e1', main)],
    });
    const moved = category('latte', main, { kind: to });
    expectRepair(input, { categories: withCategories(salary, moved) }, 1);
  });

  it('keeps its place in the list and every other field', () => {
    const looks = {
      name: 'Flat white',
      colour: 4,
      icon: 'cup',
      emoji: '☕',
      sort_order: 7,
      created_at: 11,
      updated_at: 22,
    };
    const around = (parent_id: string) => [category('latte', parent_id, looks), ...base];
    const input = backup({ categories: around('gone'), entries: [latteEntry('e1', 'food')] });
    expectRepair(input, { categories: around('food') }, 1);
  });

  it('goes under it when another Entry names an archived main Category', () => {
    const first = latteEntry('e1', 'fun');
    const input = backup({
      categories: withCategories(past, category('latte', 'gone')),
      entries: [first, latteEntry('e2', 'past')],
    });
    const { data } = repairBackupLinks(input);
    expect(data.categories).toEqual(withCategories(past, category('latte', 'fun')));
    expect(data.entries[0]).toEqual(first);
  });

  it('goes under it, and an Entry naming a missing Category takes that main too', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone')),
      entries: [latteEntry('e1', 'fun'), latteEntry('e2', 'gone')],
    });
    expectRepair(
      input,
      {
        categories: withCategories(category('latte', 'fun')),
        entries: [latteEntry('e1', 'fun'), latteEntry('e2', 'fun')],
      },
      2,
    );
  });

  it('goes under its own, apart from another one that lost the same main Category', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone'), category('mocha', 'gone')),
      entries: [
        latteEntry('e1', 'food'),
        entry('e2', { category_id: 'fun', subcategory_id: 'mocha' }),
      ],
    });
    const moved = withCategories(category('latte', 'food'), category('mocha', 'fun'));
    expectRepair(input, { categories: moved }, 2);
  });
});

describe('a lost Subcategory with no single live main Category named', () => {
  it('becomes a main Category of its own Kind when it has no Entry', () => {
    const input = backup({ categories: withCategories(category('latte', 'gone', income)) });
    const promoted = category('latte', null, income);
    expectRepair(input, { categories: withCategories(promoted) }, 1);
  });

  it('becomes a main Category of its own Kind when its Entry names no Category', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone', income)),
      entries: [latteEntry('e1', null)],
    });
    const promoted = category('latte', null, income);
    expectRepair(input, { categories: withCategories(promoted), entries: [movedEntry('e1')] }, 2);
  });

  it('becomes a main Category when two Entries name different ones, and both follow it', () => {
    const input = backup({
      categories: withCategories(category('latte', 'gone')),
      entries: [latteEntry('e1', 'food'), latteEntry('e2', 'fun')],
    });
    expectRepair(
      input,
      {
        categories: withCategories(category('latte')),
        entries: [movedEntry('e1'), movedEntry('e2')],
      },
      3,
    );
  });

  it.each([
    ['is archived', 'past'],
    ['is itself a Subcategory', 'coffee'],
  ])('becomes a main Category when the only one named %s', (_, category_id) => {
    const input = backup({
      categories: withCategories(past, category('latte', 'gone')),
      entries: [latteEntry('e1', category_id)],
    });
    const promoted = withCategories(past, category('latte'));
    expectRepair(input, { categories: promoted, entries: [movedEntry('e1')] }, 2);
  });
});
