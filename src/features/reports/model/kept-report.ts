import {
  boundsInMarks,
  type CustomReportState,
  type NumberMarks,
  parseCustomReportStateText,
} from '@/domain';

/** A stored report state with its bounds in today's marks (ADR 0047). */
export const stateInMarks = (
  state: CustomReportState,
  today: NumberMarks,
  older: NumberMarks,
): CustomReportState => ({ ...state, filter: boundsInMarks(state.filter, today, older) });

/** The same for a state kept as text; null when there is none or it does not read. */
export function stateTextInMarks(
  text: string | null | undefined,
  today: NumberMarks,
  older: NumberMarks,
): CustomReportState | null {
  const state = parseCustomReportStateText(text);
  return state && stateInMarks(state, today, older);
}
