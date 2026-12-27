import { describe, expect, it } from 'vitest';
import { planGroupRestore } from '../..';
import { chequing, ctx, entryItem, savings } from './fixtures';

describe('planGroupRestore', () => {
  it('skips and counts the conflict, restoring the rest', () => {
    const fine = entryItem({}, savings.id);
    const stuck = entryItem({}, chequing.id);
    const plan = planGroupRestore(
      [fine, stuck],
      ctx({ accounts: [{ ...chequing, isClosed: true }, savings] }),
    );
    expect(plan.restore).toEqual([fine]);
    expect(plan.kept).toHaveLength(1);
    expect(plan.kept[0]?.item).toBe(stuck);
    expect(plan.kept[0]?.check.kind).toBe('account-closed');
  });

  it('restores everything when nothing conflicts', () => {
    const items = [entryItem(), entryItem({}, savings.id)];
    expect(planGroupRestore(items, ctx())).toEqual({ restore: items, kept: [] });
  });
});
