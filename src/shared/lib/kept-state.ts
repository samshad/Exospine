/** What a dialog shows of its own write while the Save Tracker keeps it. */
export interface KeptState {
  /** The write waits in the Save Tracker: Save is off until it is saved or dropped. */
  readonly kept: boolean;
  /** Changes the Save Tracker still holds, for the line that says why Save is off. */
  readonly unsavedCount: number;
  /** Set once a save that waited was refused: the save keys whose lasting message it says. */
  readonly refusedKeys?: readonly string[] | undefined;
}
