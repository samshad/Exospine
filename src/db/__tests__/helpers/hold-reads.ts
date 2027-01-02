import type { ReadClient } from '../../client/db-client';

/** Holds every read holding `match` until `open`, or for good. `held.count` counts them. */
export function holdReads(client: ReadClient, match: string) {
  const query = client.query.bind(client);
  let open: () => void = () => undefined;
  const gate = new Promise<void>((go) => (open = go));
  const held = { count: 0 };
  client.query = async (sql, params) => {
    if (sql.includes(match)) {
      held.count += 1;
      await gate;
    }
    return query(sql, params);
  };
  return { held, open };
}
