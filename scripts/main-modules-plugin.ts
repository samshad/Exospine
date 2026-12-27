// Vite plugin (build only): writes the repo modules (node_modules and virtual
// ids left out) of the main entry chunk to dist/main-modules.json, so
// scripts/chunk-budget.mjs can tell which feature modules load at start. Ids
// are repo-relative, forward slashes, sorted. `importers` holds, for each
// module, one importer chain back toward the entry (nearest importer first),
// so a failure can say who pulled the module in.
import type { Plugin } from 'vite';

export function mainModulesPlugin(): Plugin {
  let base = process.cwd().replaceAll('\\', '/');
  const rel = (id: string): string | null => {
    const path = (id.split('?')[0] ?? id).replaceAll('\\', '/');
    if (!path.startsWith(`${base}/`) || path.includes('/node_modules/')) return null;
    return path.slice(base.length + 1);
  };
  return {
    name: 'exospine-main-modules',
    apply: 'build',
    configResolved(config) {
      base = config.root.replaceAll('\\', '/');
    },
    generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find(
        (item) =>
          item.type === 'chunk' && item.isEntry && item.facadeModuleId?.endsWith('index.html'),
      );
      if (entry?.type !== 'chunk') return;
      const inMain = new Set(entry.moduleIds);
      const chain = (id: string): string[] => {
        const path: string[] = [];
        const seen = new Set([id]);
        let current = id;
        while (path.length < 12) {
          const importers = this.getModuleInfo(current)?.importers ?? [];
          const next = importers.find((importer) => inMain.has(importer) && !seen.has(importer));
          if (!next) break;
          path.push(rel(next) ?? next);
          seen.add(next);
          current = next;
        }
        return path;
      };
      const own = entry.moduleIds.filter((id) => rel(id) !== null);
      const modules = own.map((id) => rel(id)).sort();
      const importers: Record<string, string[]> = {};
      for (const id of own) importers[rel(id) ?? id] = chain(id);
      this.emitFile({
        type: 'asset',
        fileName: 'main-modules.json',
        source: `${JSON.stringify({ modules, importers }, null, 2)}\n`,
      });
    },
  };
}
