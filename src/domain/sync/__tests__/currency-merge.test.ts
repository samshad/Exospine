// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mergeDevices } from '../currency-merge';
import { derivedCurrencyId } from '../derived-ids';
import { namedFile, withData } from './helpers/files';
import { currencyRow, entryRow, markerRow } from './helpers/rows';

describe('currency-merge: Custom Currencies & refinement #9', () => {
  it('keeps smaller id with newer name/symbol when same code has same decimals, dropping other without a marker', () => {
    const local = withData({
      custom_currencies: [
        currencyRow({
          id: 'cc-b',
          code: 'XBT',
          name: 'Bitcoin New',
          symbol: '₿',
          exponent: 2,
          updated_at: 300,
        }),
      ],
    });
    const remote = withData({
      custom_currencies: [
        currencyRow({
          id: 'cc-a',
          code: 'XBT',
          name: 'Bitcoin Old',
          symbol: 'B',
          exponent: 2,
          updated_at: 100,
        }),
      ],
    });

    const res = mergeDevices(local, [namedFile('Phone', remote)], new Set(), 'Laptop');
    expect('kind' in res).toBe(false);
    if ('kind' in res) return;

    expect(res.data.custom_currencies).toHaveLength(1);
    expect(res.data.custom_currencies[0]).toMatchObject({
      id: 'cc-a',
      code: 'XBT',
      name: 'Bitcoin New',
      symbol: '₿',
      exponent: 2,
    });
    expect(res.data.delete_markers.filter((m) => m.table_name === 'custom_currencies')).toEqual([]);
  });

  it('returns currency-clash with code and devices when same code has different decimals', () => {
    const local = withData({
      custom_currencies: [currencyRow({ id: 'cc-a', code: 'XBT', exponent: 2, updated_at: 100 })],
    });
    const remote = withData({
      custom_currencies: [currencyRow({ id: 'cc-b', code: 'XBT', exponent: 8, updated_at: 200 })],
    });

    const res = mergeDevices(local, [namedFile('Phone', remote)], new Set(), 'Laptop');
    expect('kind' in res).toBe(true);
    if (!('kind' in res)) return;
    expect(res.kind).toBe('currency-clash');
    expect(res.code).toBe('XBT');
    expect([...res.devices].sort()).toEqual(['Laptop', 'Phone']);
  });

  it('refinement #9: clashes when same currency id has different decimals and losing side uses that code', () => {
    const local = withData({
      custom_currencies: [currencyRow({ id: 'cc-1', code: 'XBT', exponent: 2, updated_at: 100 })],
      entries: [entryRow({ id: 'e-1', currency: 'XBT', updated_at: 100 })],
    });
    const remote = withData({
      custom_currencies: [currencyRow({ id: 'cc-1', code: 'XBT', exponent: 4, updated_at: 300 })],
    });

    const res = mergeDevices(local, [namedFile('Phone', remote)], new Set(), 'Laptop');
    expect('kind' in res).toBe(true);
    if (!('kind' in res)) return;
    expect(res.kind).toBe('currency-clash');
    expect(res.code).toBe('XBT');
  });

  it('keeps a deleted Custom Currency stamped marker + 1 when a kept row still uses it', () => {
    const local = withData({
      custom_currencies: [currencyRow({ id: 'cc-1', code: 'XBT', updated_at: 100 })],
      entries: [entryRow({ id: 'e-1', currency: 'XBT', updated_at: 100 })],
    });
    const remote = withData({
      delete_markers: [markerRow('custom_currencies', 'cc-1', 500, 'm-cc1')],
    });

    const res = mergeDevices(local, [namedFile('Phone', remote)], new Set(), 'Laptop');
    expect('kind' in res).toBe(false);
    if ('kind' in res) return;

    const cc = res.data.custom_currencies.find((c) => c.id === 'cc-1');
    expect(cc).toBeDefined();
    expect(cc?.updated_at).toBe(501);
  });

  it('refinement #9: keeps old used currency under derived id when its id now holds another code', () => {
    const local = withData({
      custom_currencies: [
        currencyRow({ id: 'cc-1', code: 'OLD', name: 'Old Coin', exponent: 2, updated_at: 100 }),
      ],
      entries: [entryRow({ id: 'e-old', currency: 'OLD', updated_at: 100 })],
    });
    const remote = withData({
      custom_currencies: [
        currencyRow({ id: 'cc-1', code: 'NEW', name: 'New Coin', exponent: 2, updated_at: 300 }),
      ],
    });

    const res = mergeDevices(local, [namedFile('Phone', remote)], new Set(), 'Laptop');
    expect('kind' in res).toBe(false);
    if ('kind' in res) return;

    const newCur = res.data.custom_currencies.find((c) => c.code === 'NEW');
    const oldCur = res.data.custom_currencies.find((c) => c.code === 'OLD');
    expect(newCur?.id).toBe('cc-1');
    expect(oldCur?.id).toBe('cc-1_OLD');
    expect(oldCur?.name).toBe('Old Coin');
  });

  it('derivedCurrencyId uses <id>_<code> when valid shape and 40-char cleaned prefix + 16-hex hash otherwise', () => {
    expect(derivedCurrencyId('cc-1', 'XBT')).toBe('cc-1_XBT');
    // 60 + 1 + 3 = 64 chars is still valid shape
    expect(derivedCurrencyId('a'.repeat(60), 'XBT')).toBe(`${'a'.repeat(60)}_XBT`);

    // 61 + 1 + 3 = 65 chars exceeds 64 -> 40-char cleaned prefix + 16-hex hash
    const longId = 'a'.repeat(61);
    const hashed = derivedCurrencyId(longId, 'XBT');
    expect(hashed).toMatch(/^[A-Za-z0-9_-]{40}_[0-9a-f]{16}$/);
    expect(derivedCurrencyId(longId, 'XBT')).toBe(hashed);
    expect(derivedCurrencyId(longId, 'ETH')).not.toBe(hashed);

    // Invalid characters in id also trigger the cleaned-prefix + hash form
    const messy = derivedCurrencyId('bad id! with spaces', 'XBT');
    expect(messy).toMatch(/^[A-Za-z0-9_-]+_[0-9a-f]{16}$/);
  });
});
