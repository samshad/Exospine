import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { searchForWorkspaceRoot } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { configDefaults, defineConfig } from 'vitest/config';

import { buildCode } from './scripts/build-code.ts';
import { mainModulesPlugin } from './scripts/main-modules-plugin.ts';

// Storage constraint (SQLite Web Worker):
// this app must never be cross-origin isolated. SQLite WASM uses the
// `opfs-sahpool` VFS inside a Web Worker precisely so that no isolation
// response headers are needed and Google OAuth popups keep working. Do not add
// `server.headers` / `preview.headers` that set such policies; ESLint rejects
// those header names anywhere in the repo.
// Addresses the service worker must never answer with the app shell.
// The login server's addresses, as in run_worker_first in wrangler.jsonc.
const NAVIGATE_FALLBACK_DENYLIST: RegExp[] = [/^\/auth\//];

// Test files that never touch the DOM run in plain Node (no jsdom setup per file). A new DOM-free folder joins by adding its glob here; a test here that comes to need the DOM moves out of these folders, never gets skipped.
const NODE_TEST_GLOBS = [
  'src/domain/**/*.test.{ts,tsx}',
  'src/**/model/**/*.test.{ts,tsx}',
  'servers/**/*.test.ts',
];

// An installed app keeps each file with the headers it came with. A new cache name whenever public/_headers changes makes it fetch every file again.
const HEADERS_HASH = createHash('sha256')
  .update(readFileSync(new URL('./public/_headers', import.meta.url)))
  .digest('hex')
  .slice(0, 8);

const { version } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as {
  version: string;
};

// Only the deploy job sets the variable; every other build shows `dev`.
const BUILD_CODE = buildCode(
  fileURLToPath(new URL('.', import.meta.url)),
  process.env.EXOSPINE_BUILD_CODE === 'commit',
);

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BUILD_CODE__: JSON.stringify(BUILD_CODE),
  },
  plugins: [
    react(),
    tailwindcss(),
    mainModulesPlugin(),
    VitePWA({
      injectRegister: false,
      registerType: 'prompt',
      manifest: false,
      devOptions: { enabled: false },
      workbox: {
        cacheId: `exospine-${HEADERS_HASH}`,
        globPatterns: ['**/*.{js,css,html,wasm,svg,ico,png}'],
        globIgnores: ['og-card.png', 'main-modules.json'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: NAVIGATE_FALLBACK_DENYLIST,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    // A size budget, not a fix: the editor dialogs load on first use (React.lazy in each feature's index.ts); pages stay in the main chunk. When this trips, lazy-load more on purpose before raising it.
    chunkSizeWarningLimit: 800,
    // Lazy pages fetch their shared JS chunks on open; the service worker precaches every JS file, so after the first visit that fetch is a local cache hit.
    modulePreload: {
      resolveDependencies: (_file, deps, { hostType }) =>
        hostType === 'html' ? deps : deps.filter((dep) => dep.endsWith('.css')),
    },
  },
  server: {
    fs: {
      // A dev server started in a git worktree under `.worktrees/` reads the main checkout's `node_modules` through a link; its real path lies outside the worktree, so allow it explicitly.
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        realpathSync(fileURLToPath(new URL('./node_modules', import.meta.url))),
      ],
    },
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  test: {
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    restoreMocks: true,
    // Slow CI machines need longer than the default 5 seconds for a cold or heavy test.
    testTimeout: 20_000,
    // One zone on every machine, so "today" and day boundaries never depend on where tests run.
    // The same zone as the fake device clock (src/test/mock-device-clock.ts).
    env: { TZ: 'America/Halifax' },
    projects: [
      { extends: true, test: { name: 'node', environment: 'node', include: NODE_TEST_GLOBS } },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: [...configDefaults.exclude, ...NODE_TEST_GLOBS],
        },
      },
    ],
  },
});
