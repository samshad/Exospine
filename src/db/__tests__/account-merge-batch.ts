import { mergeAccountStatements } from '../repositories/account-merge-statements';

/** The batch alone, for tests that send or look at it: a refused merge has none. */
export async function accountMergeBatch(...args: Parameters<typeof mergeAccountStatements>) {
  const built = await mergeAccountStatements(...args);
  return built.ok ? built.value : [];
}
