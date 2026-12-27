// Second half of the contract map check (see check-domain-contract-map.mjs): names exported by
// `src/shared/lib/<file>` and `src/db/repositories/<file>` that two or more features import
// (`src/features/<name>/`; `src/app/` is not a feature) must be backticked somewhere in
// docs/ROADMAP.md. Returns sorted "<module>: <name>" entries; repositories reach features through
// the `@/db` barrel, so barrel re-exports from `./repositories/<file>` are followed.
import { existsSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

const clauseRe = /(import|export)\s+(?:type\s+)?\{([^}]*)\}\s*(?:from\s*['"]([^'"]+)['"])?/g;

function items(list) {
  return list
    .split(',')
    .map((item) => item.trim().replace(/^type\s+/, ''))
    .filter(Boolean)
    .map((item) => {
      const [from, to] = item.split(/\s+as\s+/);
      return { from, to: to ?? from };
    });
}

/** Every name a source text exports by declaration or in an `export { ... }` list. */
export function exportedNames(text) {
  const declared = text.matchAll(
    /^export\s+(?:declare\s+)?(?:async\s+)?(?:function\*?|const|let|type|interface|class|enum)\s+([A-Za-z_$][\w$]*)/gm,
  );
  const lists = text.matchAll(/^export\s+(?:type\s+)?\{([^}]*)\}/gm);
  return [
    ...[...declared].map(([, name]) => name),
    ...[...lists].flatMap(([, list]) => items(list).map(({ to }) => to)),
  ];
}

function barrelSources(root) {
  const path = join(root, 'src', 'db', 'index.ts');
  const sources = new Map(); // barrel name -> { module: "db/repositories/<file>", name }
  if (!existsSync(path)) return sources;
  for (const [, kind, list, from] of readFileSync(path, 'utf8').matchAll(clauseRe)) {
    const file = kind === 'export' ? from?.match(/^\.\/repositories\/([^/]+)$/)?.[1] : undefined;
    if (file)
      for (const { from: name, to } of items(list))
        sources.set(to, { module: `db/repositories/${file}`, name });
  }
  return sources;
}

export function sharedGaps(root, roadmap, sourceFiles) {
  const barrel = barrelSources(root);
  const featuresDir = join(root, 'src', 'features') + sep;
  const users = new Map(); // "<module>: <name>" -> Set of features
  const note = (key, feature) => {
    if (!users.has(key)) users.set(key, new Set());
    users.get(key).add(feature);
  };
  for (const file of sourceFiles) {
    if (!file.startsWith(featuresDir)) continue;
    const feature = file.slice(featuresDir.length).split(sep)[0];
    for (const [, , list, from] of readFileSync(file, 'utf8').matchAll(clauseRe)) {
      const lib = from?.match(/^@\/shared\/lib\/([^/]+)$/)?.[1];
      const repo = from?.match(/^@\/db\/repositories\/([^/]+)$/)?.[1];
      for (const { from: name } of items(list)) {
        if (lib) note(`shared/lib/${lib}: ${name}`, feature);
        else if (repo) note(`db/repositories/${repo}: ${name}`, feature);
        else if (from === '@/db' && barrel.has(name))
          note(`${barrel.get(name).module}: ${barrel.get(name).name}`, feature);
      }
    }
  }
  const named = new Set(
    [...roadmap.matchAll(/`([^`]+)`/g)].flatMap((m) => m[1].match(/[A-Za-z_$][\w$]*/g) ?? []),
  );
  return [...users]
    .filter(([key, features]) => features.size >= 2 && !named.has(key.split(': ')[1]))
    .map(([key]) => key)
    .sort();
}
