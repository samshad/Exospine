import { describe, expect, expectTypeOf, it } from 'vitest';
import { type CivilDate } from '../civil-date';
import { msUntilMidnight, todayIn, utcMillis, type UtcMillis } from '../instant';

describe('todayIn', () => {
  const instant = utcMillis(Date.UTC(2026, 2, 4, 1, 0, 0)); // 2026-03-04 01:00 UTC

  it('gives 3 March in Halifax and 4 March in Dhaka for the same instant', () => {
    expect(todayIn(instant, 'America/Halifax')).toBe('2026-03-03');
    expect(todayIn(instant, 'Asia/Dhaka')).toBe('2026-03-04');
  });

  it('gives two different days one second either side of midnight', () => {
    const midnight = Date.UTC(2026, 2, 4, 0, 0, 0);
    expect(todayIn(utcMillis(midnight - 1000), 'UTC')).toBe('2026-03-03');
    expect(todayIn(utcMillis(midnight + 1000), 'UTC')).toBe('2026-03-04');
    expect(todayIn(utcMillis(midnight), 'UTC')).toBe('2026-03-04');
  });

  it('follows local midnight in a non-UTC zone', () => {
    // Dhaka is UTC+6, so local midnight is 18:00 UTC the day before.
    const dhakaMidnight = Date.UTC(2026, 2, 3, 18, 0, 0);
    expect(todayIn(utcMillis(dhakaMidnight - 1000), 'Asia/Dhaka')).toBe('2026-03-03');
    expect(todayIn(utcMillis(dhakaMidnight), 'Asia/Dhaka')).toBe('2026-03-04');
  });
});

describe('UtcMillis and CivilDate are distinct types', () => {
  it('cannot be assigned to one another (checked by the compiler)', () => {
    expectTypeOf<UtcMillis>().not.toExtend<CivilDate>();
    expectTypeOf<CivilDate>().not.toExtend<UtcMillis>();
    expectTypeOf<number>().not.toExtend<UtcMillis>();
    expectTypeOf<string>().not.toExtend<CivilDate>();
  });
});

describe('msUntilMidnight', () => {
  it('counts to the next local midnight, to the millisecond', () => {
    // 2026-01-02 03:59:58.250Z is 23:59:58.250 on the 1st in Halifax (UTC-4).
    const now = utcMillis(Date.parse('2026-01-02T03:59:58.250Z'));
    expect(msUntilMidnight(now, 'America/Halifax')).toBe(1750);
    expect(msUntilMidnight(utcMillis(Date.UTC(2026, 2, 4, 0, 0, 0)), 'UTC')).toBe(86_400_000);
  });

  it('returns wall-clock time (23 h by the wall clock, not the real 22 h) on a spring-forward day in Halifax', () => {
    // Halifax jumps 02:00 to 03:00 on 2026-03-08, local midnight is 04:00Z.
    const midnight = utcMillis(Date.parse('2026-03-08T04:00:00Z'));
    expect(msUntilMidnight(midnight, 'America/Halifax')).toBe(86_400_000);
    const oneAm = utcMillis(Date.parse('2026-03-08T05:00:00Z')); // 01:00 local
    expect(msUntilMidnight(oneAm, 'America/Halifax')).toBe(86_400_000 - 3_600_000);
  });

  it('follows the wall clock, not the offset, after the DST jump', () => {
    const afterJump = utcMillis(Date.parse('2026-03-08T07:00:00Z')); // 04:00 ADT
    expect(msUntilMidnight(afterJump, 'America/Halifax')).toBe(20 * 3_600_000);
  });
});
