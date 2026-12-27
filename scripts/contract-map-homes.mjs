// Third part of the contract map check (see check-domain-contract-map.mjs): a table row of
// docs/ROADMAP.md that writes a home, a backticked name or call with its file directly after it
// (`name` (`path.ts`)), must be right: a file under src/ ends with that path and exports the name.
// Returns one message per wrong home. A map with no readable home fails, so a changed way of
// writing them cannot switch the check off. Homes never go into the baseline.
// Two limits:
//  - in a list of names, only the name directly before the path is read;
//  - when several files end with the same path, the name passes if any of them exports it.
import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { exportedNames } from './contract-map-shared.mjs';

const homeRe = /`([A-Za-z_$][\w$]*)(?:\([^`]*\))?` \(`([\w./-]+\.tsx?)`/g;

export function homeFaults(root, roadmap, sourceFiles) {
  const files = sourceFiles.map((file) => ({
    file,
    path: `/${relative(root, file).split(sep).join('/')}`,
  }));
  const faults = [];
  let homes = 0;
  for (const [index, line] of roadmap.split(/\r?\n/).entries()) {
    if (!line.startsWith('|')) continue;
    for (const [, name, path] of line.matchAll(homeRe)) {
      homes += 1;
      const at = `docs/ROADMAP.md:${index + 1}: \`${name}\` (\`${path}\`)`;
      const hits = files.filter((entry) => entry.path.endsWith(`/${path}`));
      if (hits.length === 0) faults.push(`${at}: no file under src/ ends with this path`);
      else if (!hits.some(({ file }) => exportedNames(readFileSync(file, 'utf8')).includes(name)))
        faults.push(`${at}: this file does not export the name`);
    }
  }
  if (homes === 0)
    faults.push('docs/ROADMAP.md: no home (`name` (`path.ts`)) found in a table row: none checked');
  return faults;
}
