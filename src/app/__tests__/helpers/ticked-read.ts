/** The read of the ticked rows, and no other: the list and a write go on. `asked` counts it. */
export function tickedRowsRead() {
  const match = /WHERE\s+e\.id\s+IN\s*\([?,\s]*\)\s+OR\s+e\.transfer_group\s+IN/;
  const asked: string[] = [];
  match.test = (sql: string) => {
    const hit = RegExp.prototype.exec.call(match, sql) !== null;
    if (hit) asked.push(sql);
    return hit;
  };
  return { match, asked };
}
