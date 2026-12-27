import { describe, expect, it } from 'vitest';

import { closedToast } from '../close-account';

describe('the closed toast (#705)', () => {
  it('says nothing of Books when none changed', () => {
    expect(closedToast('Shop Visa')).toBe('Closed Shop Visa.');
    expect(closedToast('Shop Visa', null)).toBe('Closed Shop Visa.');
  });

  it('names the one Book the entries are now in', () => {
    expect(closedToast('Shop Visa', { count: 1, bookName: 'Side' })).toBe(
      'Closed Shop Visa. 1 upcoming entry is now in Side.',
    );
    expect(closedToast('Shop Visa', { count: 3, bookName: 'Side' })).toBe(
      'Closed Shop Visa. 3 upcoming entries are now in Side.',
    );
  });

  it('says only how many changed when they went to more than one Book', () => {
    expect(closedToast('Shop Visa', { count: 3, bookName: null })).toBe(
      'Closed Shop Visa. 3 upcoming entries changed Book.',
    );
  });
});
