// The Boss Man register: which sessions are Boss Man, for checks that see no tool call (`git-check.mjs`).
// The guard writes an entry when it sees a tool call of a proven Boss Man session, so a handoff needs
// no extra step: the new session enters itself. An entry is only a pointer. `isRegisteredBossMan`
// reads the transcript again, and the file name must hold the session id, so a forged line proves nothing.
// Keyed by session id and not by Orca tab: a tab's handle can change after a restart, and every
// program started in the tab inherits it. The tab is kept for people who read the file.
// The file lives in `.git/`: never committed, and shared by every worktree.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isBossManTranscript } from './session.mjs';

const FILE = fileURLToPath(new URL('../../.git/exospine-boss-man.json', import.meta.url));
const KEEP = 10;

function load() {
  try {
    return JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

const holdsSession = (transcript, session) =>
  Boolean(session) && String(transcript ?? '').includes(session);

export function registerBossMan({ session, transcript, tool }) {
  const entries = load();
  if (!holdsSession(transcript, session) || entries[session]?.transcript === transcript) return;
  const entry = { tool, transcript, tab: process.env.ORCA_TERMINAL_HANDLE ?? null, since: new Date().toISOString() };
  const kept = Object.entries(entries).filter(([id]) => id !== session).slice(1 - KEEP);
  const next = `${FILE}.${process.pid}`;
  writeFileSync(next, `${JSON.stringify(Object.fromEntries([...kept, [session, entry]]), null, 2)}\n`);
  renameSync(next, FILE);
}

export function isRegisteredBossMan(session) {
  const transcript = load()[session]?.transcript;
  return holdsSession(transcript, session) && isBossManTranscript(transcript);
}
