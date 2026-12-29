import { usePurgeExpired, useRecentlyDeleted, useRetention } from '@/db';
import { DEFAULT_RETENTION_DAYS } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useEffect, useRef } from 'react';

import { buildGroups, type DeletedRow } from '../model/deleted-groups';
import type { PageDialog, RecentlyDeletedPageData } from '../model/page-data';
import { useBinConfirms } from './use-bin-confirms';
import { useRestoreFlow } from './use-restore-flow';

/** Container for the page: purges expired items on open, lists the rest, and wires every action. */
export function useRecentlyDeletedPage(): RecentlyDeletedPageData {
  const retention = useRetention();
  const days = retention.data ?? DEFAULT_RETENTION_DAYS;
  const list = useRecentlyDeleted(days);
  const items = list.data ?? [];
  const purge = usePurgeExpired();
  const purged = useRef(false);
  const flow = useRestoreFlow(items);
  const confirms = useBinConfirms(items);

  // Expired items go on this Device as the page opens; no markers (every Device does the same).
  useEffect(() => {
    if (purged.current) return;
    purged.current = true;
    purge.mutate();
  }, [purge]);

  const groups = buildGroups(items, flow.accounts);
  const rows = groups.flatMap((group) => group.items);
  const rowOf = (id: string): DeletedRow | undefined => rows.find((row) => row.id === id);

  const dialog = ((): PageDialog | null => {
    const { step } = flow;
    if (step?.kind === 'refusal' && !step.withoutLoan)
      return { kind: 'refusal', refusal: step.refusal, onClose: flow.closeStep };
    if (step !== null) {
      const row = rowOf(step.itemId);
      if (row === undefined) return null;
      if (step.kind === 'refusal') {
        return {
          kind: 'refusal',
          refusal: step.refusal,
          onRestoreWithoutLoan: () => {
            flow.restoreLinkChoice(row.id, 'loan', 'without');
          },
          onClose: flow.closeStep,
        };
      }
      if (step.kind === 'link-in-bin') {
        return {
          kind: 'link-in-bin',
          noun: step.noun,
          name: step.name,
          onRestoreBoth: () => {
            flow.restoreLinkChoice(row.id, step.noun, 'both');
          },
          onRestoreWithout: () => {
            flow.restoreLinkChoice(row.id, step.noun, 'without');
          },
          onCancel: flow.closeStep,
        };
      }
      if (step.kind === 'contents') {
        return {
          kind: 'contents',
          row,
          onRestore: () => {
            flow.restoreOne(row.id);
          },
          onCancel: flow.closeStep,
        };
      }
      // Not the card's amount: it is null when the stored summary currency is unreadable.
      const currency = step.targets[0]?.currency;
      if (currency === undefined) return null;
      return {
        kind: 'closed-account',
        row,
        currency,
        targets: step.targets,
        preselect: step.preselect,
        onRestore: (accountId) => {
          flow.restoreOne(row.id, accountId);
        },
        onCancel: flow.closeStep,
      };
    }
    const { confirm } = confirms;
    if (confirm?.kind === 'empty') {
      return { kind: 'empty', onConfirm: confirms.confirmEmpty, onCancel: confirms.cancel };
    }
    const row = confirm === null ? undefined : rowOf(confirm.itemId);
    if (confirm?.kind === 'forever' && row !== undefined) {
      return {
        kind: 'forever',
        row,
        onConfirm: () => {
          confirms.confirmForever(row.id);
        },
        onCancel: confirms.cancel,
      };
    }
    return null;
  })();

  const queries = [list, retention];
  return {
    ...loadState(queries),
    days,
    groups,
    busy: flow.busy || confirms.busy,
    dialog,
    onRestore: (itemId) => {
      flow.restoreOne(itemId);
    },
    onRestoreAll: flow.restoreAll,
    onDeleteForever: (itemId) => {
      confirms.ask({ kind: 'forever', itemId });
    },
    onEmpty: () => {
      confirms.ask({ kind: 'empty' });
    },
    onOpenContents: flow.openContents,
  };
}
