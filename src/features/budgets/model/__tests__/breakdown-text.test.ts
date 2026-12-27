import { describe, expect, it } from 'vitest';

import { entriesText, showEmptyText } from '../breakdown-text';

describe('breakdown texts', () => {
  it('counts entries and empty categories in the singular and plural', () => {
    expect(entriesText(0)).toBe('No entries');
    expect(entriesText(1)).toBe('1 entry');
    expect(entriesText(5)).toBe('5 entries');
    expect(showEmptyText(1)).toBe('Show 1 empty category with limits');
    expect(showEmptyText(3)).toBe('Show 3 empty categories with limits');
  });
});
