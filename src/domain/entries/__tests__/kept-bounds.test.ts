import { describe, expect, it } from 'vitest';

import { boundsInMarks, type KeptBounds, readTypedMarks, stampBounds } from '../..';

const COMMA_DOT = { thousands: ',', decimal: '.' };
const DOT_COMMA = { thousands: '.', decimal: ',' };
const SPACE_COMMA = { thousands: ' ', decimal: ',' };

const kept = (minAmount: string, maxAmount = '', typedMarks?: KeptBounds['typedMarks']) => ({
  minAmount,
  maxAmount,
  ...(typedMarks === undefined ? {} : { typedMarks }),
});

describe('boundsInMarks, the reader of stored bounds', () => {
  it('reads with their own marks before the older ones', () => {
    expect(boundsInMarks(kept('50,00', '1.234,50', DOT_COMMA), COMMA_DOT, SPACE_COMMA)).toEqual(
      kept('50.00', '1,234.50', COMMA_DOT),
    );
  });

  it('reads bounds without marks with the older ones', () => {
    expect(boundsInMarks(kept('50,00'), COMMA_DOT, DOT_COMMA)).toEqual(
      kept('50.00', '', COMMA_DOT),
    );
  });

  it('leaves the texts as they are when the marks are those of today', () => {
    expect(boundsInMarks(kept(' 50,00', 'x'), COMMA_DOT, COMMA_DOT)).toEqual(
      kept(' 50,00', 'x', COMMA_DOT),
    );
  });

  it('gives blank bounds without marks', () => {
    expect('typedMarks' in boundsInMarks(kept('', ' ', DOT_COMMA), COMMA_DOT, DOT_COMMA)).toBe(
      false,
    );
    expect('typedMarks' in boundsInMarks(kept(''), COMMA_DOT, DOT_COMMA)).toBe(false);
  });

  it('keeps everything beside the bounds', () => {
    expect(boundsInMarks({ ...kept('5'), search: 'a' }, COMMA_DOT, DOT_COMMA).search).toBe('a');
  });
});

describe('stampBounds, for bounds in the marks of today', () => {
  it('never changes a text', () => {
    for (const text of ['50,00', '50.00', '1.234,50', ' 5 ', 'x']) {
      for (const own of [undefined, COMMA_DOT, SPACE_COMMA]) {
        expect(stampBounds(kept(text, text, own), DOT_COMMA)).toEqual(kept(text, text, DOT_COMMA));
      }
    }
  });

  it('leaves the marks out when both bounds are blank', () => {
    expect('typedMarks' in stampBounds(kept('', '', COMMA_DOT), DOT_COMMA)).toBe(false);
  });
});

describe.each([
  ['the filter of a report', (rateText: string) => ({ tax: { kind: 'rate', rateText } })],
  ['its tab session', (rateText: string) => ({ rateText })],
])('the typed tax rate in %s', (_name, rate) => {
  it('gets marks as the only typed text, and keeps its text', () => {
    expect(stampBounds({ ...kept(''), ...rate('7,5') }, DOT_COMMA)).toEqual({
      ...kept('', '', DOT_COMMA),
      ...rate('7,5'),
    });
  });

  it('gets none while it is empty', () => {
    for (const text of ['', ' ']) {
      const typed = { ...kept('', '', COMMA_DOT), ...rate(text) };
      expect('typedMarks' in stampBounds(typed, DOT_COMMA)).toBe(false);
      expect('typedMarks' in boundsInMarks(typed, DOT_COMMA, COMMA_DOT)).toBe(false);
    }
  });

  it('is read by the rule of rates, with its own marks or the older ones', () => {
    const read = (text: string, own?: KeptBounds['typedMarks']) =>
      boundsInMarks({ ...kept('1.5', '', own), ...rate(text) }, DOT_COMMA, COMMA_DOT);
    expect(read('7.5')).toEqual({ ...kept('1,5', '', DOT_COMMA), ...rate('7,5') });
    expect(read('7.5', COMMA_DOT)).toEqual({ ...kept('1,5', '', DOT_COMMA), ...rate('7,5') });
    expect(read('1,5')).toEqual({ ...kept('1,5', '', DOT_COMMA), ...rate('1/5') });
  });
});

it('leaves a tax choice that is no rate as it is', () => {
  const typed = { ...kept('1.5'), tax: { kind: 'with' } };
  expect(boundsInMarks(typed, DOT_COMMA, COMMA_DOT)).toEqual({
    ...kept('1,5', '', DOT_COMMA),
    tax: { kind: 'with' },
  });
});

describe('readTypedMarks', () => {
  it('reads marks a person can choose', () => {
    expect(readTypedMarks({ ...DOT_COMMA, more: 1 })).toEqual(DOT_COMMA);
    expect(readTypedMarks({ thousands: '', decimal: ',' })).toEqual({
      thousands: '',
      decimal: ',',
    });
  });

  it.each([
    undefined,
    null,
    ',.',
    [',', '.'],
    { decimal: '.' },
    { decimal: 1, thousands: ',' },
    { decimal: '.', thousands: '.' },
    { decimal: '', thousands: ',' },
    { decimal: '/', thousands: ',' },
  ])('reads %j as missing', (raw) => {
    expect(readTypedMarks(raw)).toBeUndefined();
  });
});
