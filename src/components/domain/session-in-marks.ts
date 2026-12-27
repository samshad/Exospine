import { boundsInMarks, type KeptBounds, type NumberMarks, readTypedMarks } from '@/domain';

/**
 * The bounds of a session out of the tab's storage, in the marks of today with the same amounts.
 * Stored marks nobody can choose read as missing, so they never cost the session.
 */
export function sessionInMarks<T extends KeptBounds>(
  session: T,
  today: NumberMarks,
  older: NumberMarks,
): T {
  const typedMarks = readTypedMarks(session.typedMarks);
  return boundsInMarks({ ...session, typedMarks }, today, older);
}
