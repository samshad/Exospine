// PreToolUse hook (Bash, PowerShell): refuses the shell shapes Claude Code cannot parse.
// Those stop the run for a person's "Yes", and in a worker run nobody is there to answer.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const command = String(input.tool_input?.command ?? '');

const HEREDOC = /<<-?\s*['"]?[A-Za-z_]\w*['"]?/;
const INLINE_SCRIPT = /(^|[\s;&|(])(python3?|py|node)(\.exe)?\s+(-\w+\s+)*(-c|-e|-p|--eval|--print)\b/;
const DELETE = /(^|[\s;&|(])(rm|Remove-Item)(?=\s|$)/;
const CD = /(^|[\s;&|(])(cd|Set-Location|pushd|Push-Location)(?=\s|$)/;

/** Each delete segment: from `rm`/`Remove-Item` to the next command separator. */
function deleteSegments(text) {
  const segments = [];
  const re = new RegExp(DELETE.source, 'g');
  for (const match of text.matchAll(re)) {
    const rest = text.slice(match.index + match[0].length);
    segments.push(rest.split(/;|&&|\|\||\||\n/)[0]);
  }
  return segments;
}

function reason(text) {
  if (HEREDOC.test(text)) return 'a heredoc';
  if (INLINE_SCRIPT.test(text) && text.includes('\n')) return 'a multi-line inline script';
  if (!DELETE.test(text)) return null;
  if (CD.test(text)) return 'a delete combined with a directory change';
  if (deleteSegments(text).some((s) => /[*?$]/.test(s))) return 'a delete with a glob or a variable';
  return null;
}

const found = reason(command);
if (found) {
  process.stderr.write(
    `This command has ${found}, which stops the run for a person's approval. ` +
      'Edit files with the Edit or Write tool. Put a script or a message body in a file ' +
      'under `.tmp/` and pass the file (`node .tmp/x.mjs`, `git commit -F`, `gh ... --body-file`). ' +
      'Delete one plain absolute path per command, with no `cd`, glob or variable.\n',
  );
  process.exit(2);
}
