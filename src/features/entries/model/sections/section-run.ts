import type { Entry } from '@/domain';

import { SLOT_ROWS, type SectionForms, type SectionSlot } from './section-model';

interface Placed {
  readonly forms: SectionForms;
  readonly slot: SectionSlot;
  readonly row: number;
  readonly place: number;
}

const slotOrder = (slot: SectionSlot): number => SLOT_ROWS[slot][0] ?? 0;

/** The sections a form shows (its own or `both`), ordered by slot, then row, then place. */
export function sectionsForForm<S extends Placed>(
  sections: readonly S[],
  form: 'entry' | 'transfer',
): S[] {
  return sections
    .filter((section) => section.forms === form || section.forms === 'both')
    .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot) || a.row - b.row || a.place - b.place);
}

/**
 * The first failing control to focus: the lowest row first, core before a section on the same
 * row, core in its listed order, sections by place. Returns the core key or the section id.
 */
export function firstErrorFocus(
  core: readonly { key: string; row: number; failed: boolean }[],
  sections: readonly { id: string; row: number; place: number; failed: boolean }[],
): string | null {
  const candidates = [
    ...core.map((item, index) => ({
      target: item.key,
      row: item.row,
      group: 0,
      order: index,
      failed: item.failed,
    })),
    ...sections.map((item) => ({
      target: item.id,
      row: item.row,
      group: 1,
      order: item.place,
      failed: item.failed,
    })),
  ]
    .filter((item) => item.failed)
    .sort((a, b) => a.row - b.row || a.group - b.group || a.order - b.order);
  return candidates[0]?.target ?? null;
}

/** Lays each patch on the base (an Entry, or `{}`) in order; a later patch wins a field. */
export function layPatches<Base extends Partial<Entry>>(
  base: Base,
  patches: readonly Partial<Entry>[],
): Base {
  return patches.reduce<Base>((laid, patch) => ({ ...laid, ...patch }), base);
}
