import { describe, expect, it } from 'vitest';

import { entryDescription, NO_CATEGORY_LABEL } from '../entry';

describe('entryDescription', () => {
  it('prefers the title', () => {
    expect(entryDescription({ title: 'Coffee' }, 'Food')).toBe('Coffee');
  });

  it('falls back to the Category name', () => {
    expect(entryDescription({ title: '' }, 'Food')).toBe('Food');
  });

  it('says "No category" with neither', () => {
    expect(entryDescription({ title: '' }, null)).toBe(NO_CATEGORY_LABEL);
    expect(NO_CATEGORY_LABEL).toBe('No category');
  });
});
