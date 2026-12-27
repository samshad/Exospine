import { describe, expect, it } from 'vitest';
import { taxChipChoices, type TaxPick } from '../..';
import { COMMA, POINT, record, snapshot } from './entry-tax-fixtures';

const HST = record('hst', 'Nova Scotia HST', 'HST', 14_000);
const GST = record('gst', 'GST', 'GST', 5000, { isDefault: true });
const QST = record('qst', 'Quebec QST', 'QST', 14_975);
const RATES = [HST, QST, GST];

const labels = (pick: TaxPick, rates = RATES) =>
  taxChipChoices(rates, pick, POINT).map((c) => c.label);
const pressedKeys = (pick: TaxPick, rates = RATES) =>
  taxChipChoices(rates, pick, POINT)
    .filter((c) => c.pressed)
    .map((c) => c.key);
const own = (thousandths: number, label: string, id: string | null): TaxPick => ({
  kind: 'rate',
  rate: snapshot(thousandths, label, id),
});

describe('taxChipChoices', () => {
  it('lists the default first, then A to Z, then No tax and Custom %', () => {
    expect(labels({ kind: 'none' })).toEqual([
      'GST 5%',
      'HST 14%',
      'QST 14.975%',
      'No tax',
      'Custom %',
    ]);
  });

  it('writes the rate with the person marks', () => {
    expect(taxChipChoices(RATES, { kind: 'none' }, COMMA).map((c) => c.label)).toContain(
      'QST 14,975%',
    );
  });

  it('gives a live chip the snapshot of its rate as its pick', () => {
    const chip = taxChipChoices(RATES, { kind: 'none' }, POINT).find((c) => c.key === 'hst');
    expect(chip?.pick).toEqual(own(14_000, 'HST', 'hst'));
  });

  it('presses the matching live chip, No tax or Custom %', () => {
    expect(pressedKeys(own(14_000, 'HST', 'hst'))).toEqual(['hst']);
    expect(pressedKeys({ kind: 'none' })).toEqual(['none']);
    expect(pressedKeys({ kind: 'custom', rateText: '13' })).toEqual(['custom']);
  });

  it('presses none for a start pick or a hand-only pick', () => {
    expect(pressedKeys({ kind: 'hand-only' })).toEqual([]);
    expect(pressedKeys({ kind: 'start', origin: 'plain' })).toEqual([]);
  });

  it('keeps the Custom pick as it is on its own chip', () => {
    const pick: TaxPick = { kind: 'custom', rateText: '13' };
    const chip = taxChipChoices(RATES, pick, POINT).find((c) => c.key === 'custom');
    expect(chip?.pick).toBe(pick);
  });

  it('puts the snapshot chip first for an archived rate', () => {
    const archived = record('old', 'Old', 'OLD', 7000, { isArchived: true });
    const pick = own(7000, 'OLD', 'old');
    expect(labels(pick, [...RATES, archived])[0]).toBe('OLD 7%');
    expect(pressedKeys(pick, [...RATES, archived])).toEqual(['snapshot']);
  });

  it('puts the snapshot chip first for a gone rate', () => {
    const pick = own(7000, 'OLD', 'gone');
    expect(taxChipChoices(RATES, pick, POINT)[0]).toMatchObject({
      key: 'snapshot',
      label: 'OLD 7%',
      pick,
    });
  });

  it('puts the snapshot chip first for a rate with no id', () => {
    expect(taxChipChoices(RATES, own(14_000, 'HST', null), POINT)[0]?.key).toBe('snapshot');
  });

  it('offers both the snapshot and the live rate after the rate was edited', () => {
    const pick = own(13_000, 'HST', 'hst');
    const chips = taxChipChoices(RATES, pick, POINT);
    expect(chips.slice(0, 3).map((c) => [c.key, c.label, c.pressed])).toEqual([
      ['snapshot', 'HST 13%', true],
      ['gst', 'GST 5%', false],
      ['hst', 'HST 14%', false],
    ]);
    expect(new Set(chips.map((c) => c.key)).size).toBe(chips.length);
  });

  it('treats an edited label as an edited rate', () => {
    expect(taxChipChoices(RATES, own(14_000, 'Tax', 'hst'), POINT)[0]?.key).toBe('snapshot');
  });

  it('lists only No tax and Custom % with no rates', () => {
    expect(labels({ kind: 'none' }, [])).toEqual(['No tax', 'Custom %']);
  });
});
