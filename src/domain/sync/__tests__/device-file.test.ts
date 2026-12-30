// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readDeviceFile } from '../device-file';
import { mergeData } from '../merge';
import { emptyData, envelopeJson, withData } from './helpers/files';
import { entryRow } from './helpers/rows';

const KNOWN = ['0001-init', '0520-sync-state'];

describe('readDeviceFile', () => {
  it('returns ok for a valid v1 envelope with known migrations', () => {
    const data = withData({ entries: [entryRow({ id: 'e-1', title: 'Lunch' })] });
    const res = readDeviceFile(envelopeJson(data, { migrations: KNOWN }), KNOWN);
    expect(res.kind).toBe('ok');
    if (res.kind !== 'ok') return;
    expect(res.file.data.entries).toHaveLength(1);
    expect(res.file.data.entries[0]?.title).toBe('Lunch');
    expect(res.file.columns.entries.has('title')).toBe(true);
  });

  it('returns newer when formatVersion is higher than supported', () => {
    const text = envelopeJson(emptyData(), { formatVersion: 2, migrations: KNOWN });
    const res = readDeviceFile(text, KNOWN);
    expect(res.kind).toBe('newer');
  });

  it('returns newer with highest found and supported numbers on unknown migration id', () => {
    const text = envelopeJson(emptyData(), {
      migrations: ['0001-init', '0520-sync-state', '0610-future', '0580-mid'],
    });
    const res = readDeviceFile(text, KNOWN);
    expect(res).toEqual({ kind: 'newer', found: 610, supported: 520 });
  });

  it('returns damaged for invalid JSON, non-object, bad envelope, or invalid rows', () => {
    expect(readDeviceFile('{bad json', KNOWN)).toEqual({ kind: 'damaged' });
    expect(readDeviceFile('null', KNOWN)).toEqual({ kind: 'damaged' });
    expect(readDeviceFile('[]', KNOWN)).toEqual({ kind: 'damaged' });
    expect(readDeviceFile(JSON.stringify({ formatVersion: 1 }), KNOWN)).toEqual({
      kind: 'damaged',
    });
    const badRow = envelopeJson({ ...emptyData(), entries: [{ id: 123 }] });
    expect(readDeviceFile(badRow, KNOWN)).toEqual({ kind: 'damaged' });
  });

  it('preserves only columns present in the file so merge keeps stored values for omitted columns', () => {
    const olderEntry = { ...entryRow({ id: 'e-1', title: 'Newer from old app', updated_at: 300 }) };
    const { tax_filing_id: _omitted, ...withoutFiling } = olderEntry;
    const brandNew = {
      ...entryRow({ id: 'e-2', title: 'Brand new from old app', updated_at: 300 }),
    };
    const { tax_filing_id: _omitted2, ...brandNewWithoutFiling } = brandNew;

    const rawData = { ...emptyData(), entries: [withoutFiling, brandNewWithoutFiling] };
    const parsed = readDeviceFile(envelopeJson(rawData, { migrations: ['0001-init'] }), KNOWN);
    expect(parsed.kind).toBe('ok');
    if (parsed.kind !== 'ok') return;

    expect(parsed.file.columns.entries.has('tax_filing_id')).toBe(false);
    expect(parsed.file.columns.entries.has('title')).toBe(true);

    const local = withData({
      entries: [
        entryRow({
          id: 'e-1',
          title: 'Older on new app',
          tax_filing_id: 'tf-keep-me',
          updated_at: 200,
        }),
      ],
    });

    const merged = mergeData(local, [parsed.file], new Set());
    const e1 = merged.data.entries.find((e) => e.id === 'e-1');
    const e2 = merged.data.entries.find((e) => e.id === 'e-2');
    expect(e1?.title).toBe('Newer from old app');
    expect(e1?.tax_filing_id).toBe('tf-keep-me');
    expect(e2?.title).toBe('Brand new from old app');
    expect(e2?.tax_filing_id).toBeNull();
  });
});
