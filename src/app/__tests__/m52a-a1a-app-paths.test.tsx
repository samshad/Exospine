import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { type CivilDate, type EntryId, undoRefusedText, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { closed, editor, openSchedule, startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;

const AUTO_PAY_SUBS_OFF: Statement = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('autoPaySubscriptions', 'false', 1)",
  params: [],
};

const repeating = (id: string, over: Partial<ReturnType<typeof testEntry>> = {}) =>
  testEntry({
    id: id as EntryId,
    title: 'Rent',
    status: 'scheduled',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    scheduleKind: 'repeating',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: id,
    seriesOn: day('2026-12-10'),
    updatedAt: utcMillis(2_000),
    ...over,
  });

describe('A1a guardrail 6 UI paths through rendered app', () => {
  it('Pay all due creates <id>_n1 and Undo restores it', async () => {
    const app = openSchedule('/entries/scheduled', entrySeed([repeating('r1')]));
    await app.user.click(await screen.findByRole('button', { name: 'Pay all due' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        'r1:posted',
        'r1_n1:scheduled',
      ]);
    });
    await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        'r1:scheduled',
      ]);
    });
  });

  it('Pay subscriptions creates <id>_n1 and Undo restores it', async () => {
    const sub = repeating('s1', { title: 'Netflix', scheduleKind: 'subscription' });
    const app = openSchedule('/entries/subscriptions', [AUTO_PAY_SUBS_OFF, ...entrySeed([sub])]);
    await app.user.click(await screen.findByRole('button', { name: 'Pay Subscriptions' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        's1:posted',
        's1_n1:scheduled',
      ]);
    });
    await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        's1:scheduled',
      ]);
    });
  });

  it('Pay and Skip on a row create <id>_n1 and Undo restores', async () => {
    const app = openSchedule('/entries/scheduled', entrySeed([repeating('row1')]));
    await app.user.click(await screen.findByRole('button', { name: 'Pay now' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        'row1:posted',
        'row1_n1:scheduled',
      ]);
    });
    await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        'row1:scheduled',
      ]);
    });

    await app.user.click(await screen.findByRole('button', { name: 'Skip' }));
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        'row1:skipped',
        'row1_n1:scheduled',
      ]);
    });
  });

  it('Pay in editor creates <id>_n1 and held-back Undo shows unchanged toast (Boss-Man #3)', async () => {
    const app = openSchedule('/entries/e1', entrySeed([repeating('e1')]));
    const dialog = await editor('Edit entry');
    await app.user.click(within(dialog).getByRole('button', { name: 'Mark paid' }));
    await closed('Edit entry');
    await screen.findByText('Marked paid.');
    expect((await app.rows()).map((r) => r.id)).toEqual(['e1', 'e1_n1']);

    // Mutate the next row behind the screen so Undo is held back (changed since).
    await app.write("UPDATE entries SET updated_at = updated_at + 100 WHERE id = 'e1_n1'");
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(undoRefusedText('changed'))).toBeVisible();
    expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
      'e1:posted',
      'e1_n1:scheduled',
    ]);
  });

  it('Skip in editor creates <id>_n1', async () => {
    const app = openSchedule('/entries/e2', entrySeed([repeating('e2')]));
    const dialog = await editor('Edit entry');
    await app.user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    await closed('Edit entry');
    await vi.waitFor(async () => {
      expect((await app.rows()).map((r) => `${String(r.id)}:${String(r.status)}`)).toEqual([
        'e2:skipped',
        'e2_n1:scheduled',
      ]);
    });
  });

  it('Restore from Recently Deleted stamps the restored row above its Delete Marker', async () => {
    const app = openSchedule('/entries/del1', entrySeed([repeating('del1')]));
    const dialog = await editor('Edit entry');
    await app.user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Entry deleted')).toBeVisible();
    await closed('Edit entry');

    // Push the Delete Marker forward in time to prove Restore stamps strictly above it.
    const markers = await app.query(
      "SELECT deleted_at FROM delete_markers WHERE table_name = 'entries' AND row_id = 'del1'",
    );
    const futureMarker = Number(Date.now()) + 50_000;
    expect(markers.length).toBeGreaterThan(0);
    await app.write(
      `UPDATE delete_markers SET deleted_at = ${String(futureMarker)} WHERE row_id = 'del1'`,
    );
    await app.write(`UPDATE recently_deleted SET deleted_at = ${String(futureMarker)}`);

    await app.user.click(await screen.findByRole('link', { name: 'Recently Deleted' }));
    const item = await screen.findByRole('listitem', { name: 'Rent' });
    await app.user.click(within(item).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();

    const restored = await app.query("SELECT updated_at FROM entries WHERE id = 'del1'");
    expect(Number((restored[0] as { updated_at: number } | undefined)?.updated_at)).toBeGreaterThan(
      futureMarker,
    );
  });
});
