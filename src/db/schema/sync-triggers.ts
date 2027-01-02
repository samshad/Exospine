/**
 * The three Sync triggers of one synced table. Applied migrations rest on this output, so it must
 * never change, not in one byte: a later form of the triggers is a new function.
 */

/**
 * Raises `seq` and notes the item as changed, with `auto` 0. No `OR REPLACE` or `OR IGNORE`:
 * inside a trigger the conflict rule of the outer statement wins.
 */
function note(table: string, item: string, when = '1'): string {
  return `
    UPDATE sync_state SET value = CAST(value AS INTEGER) + 1 WHERE key = 'seq' AND ${when};
    INSERT INTO sync_state (key, value) SELECT 'seq', '1'
      WHERE NOT EXISTS (SELECT 1 FROM sync_state WHERE key = 'seq') AND ${when};
    DELETE FROM sync_changes WHERE table_name = '${table}' AND item_key = ${item} AND ${when};
    INSERT INTO sync_changes (table_name, item_key, seq, auto)
      SELECT '${table}', ${item}, CAST(value AS INTEGER), 0 FROM sync_state
      WHERE key = 'seq' AND ${when};`;
}

function trigger(table: string, event: 'INSERT' | 'UPDATE' | 'DELETE', body: string): string {
  return `CREATE TRIGGER sync_${table}_${event.toLowerCase()} AFTER ${event} ON ${table}
    WHEN EXISTS (SELECT 1 FROM sync_state WHERE key = 'recording')
    BEGIN${body}
    END`;
}

/**
 * The statements that make a change of `table` wait for upload. `item` gives the key of the row's
 * item from `NEW` or `OLD`; a change of that key marks the old item and the new one.
 */
export function syncTriggers(table: string, item: (row: string) => string): string[] {
  return [
    trigger(table, 'INSERT', note(table, item('NEW'))),
    trigger(
      table,
      'UPDATE',
      note(table, item('OLD'), `${item('OLD')} IS NOT ${item('NEW')}`) + note(table, item('NEW')),
    ),
    trigger(table, 'DELETE', note(table, item('OLD'))),
  ];
}
