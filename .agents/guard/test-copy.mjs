// For tests: a copy of the guard and the hooks in a temp folder, with its own config and orders, so that
// a test depends on no setting of the Owner and writes nothing into the real project.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

const AGENTS = join(dirname(fileURLToPath(import.meta.url)), '..');

/** `write(path, text)` puts a file in the copy; `config(change)` edits its settings. */
export function testCopy() {
  const root = mkdtempSync(join(tmpdir(), 'guard-copy-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['guard', 'hooks', 'workflow.config.json']) {
    cpSync(join(AGENTS, name), join(root, '.agents', name), { recursive: true });
  }
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  /** What Orca would say is running: `[{ role, startedBy }]`. */
  const live = (agents) => write('.agents/guard/live.mjs', `export const liveAgents = () => ${JSON.stringify(agents)};\n`);
  live([]);
  const settings = readFileSync(join(AGENTS, 'workflow.config.json'), 'utf8');
  const config = (change) => {
    const next = JSON.parse(settings);
    change(next);
    write('.agents/workflow.config.json', JSON.stringify(next, null, 2));
  };
  const order = (slug, issue, status) => {
    if (issue) write(`.tmp/sub-boss-man/${slug}/order.md`, `Issue: #${issue}\nOwner's words: run it with a Sub Boss Man\n`);
    if (status) write(`.tmp/sub-boss-man/${slug}/state.md`, `Status: ${status}\n\nNext step: tests.\n`);
  };
  const env = { ...process.env, CLAUDE_PROJECT_DIR: root };
  delete env.EXOSPINE_WORKFLOW_OWNER;
  return { root, env, write, config, order, live, guard: join(root, '.agents', 'guard'), hooks: join(root, '.agents', 'hooks') };
}
