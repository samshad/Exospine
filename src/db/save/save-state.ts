export interface SaveState {
  /** This tab no longer writes (it lost or gave up the data). */
  stopped: boolean;
  status: 'idle' | 'busy' | 'failing';
  /** Changes made but not yet in the database. Mirrored to local storage. */
  unsavedCount: number;
  /**
   * A save failed or hung for 30 seconds, and changes are still unsaved. This is what
   * the banner shows; a change still going through its first try is not "unsaved" yet.
   */
  failedSinceIdle: boolean;
  /** Changes from an earlier session that never reached the database. */
  lostFromLastSession: number;
}
