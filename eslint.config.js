import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Architectural layers. Each `src/` folder is one
 * element type; a file outside these folders is rejected by
 * `boundaries/no-unknown-files`.
 */
const ELEMENTS = [
  { type: 'domain', pattern: 'src/domain', partialMatch: false },
  { type: 'db', pattern: 'src/db', partialMatch: false },
  { type: 'shared', pattern: 'src/shared', partialMatch: false },
  { type: 'ui', pattern: 'src/components/ui', partialMatch: false },
  { type: 'domain-ui', pattern: 'src/components/domain', partialMatch: false },
  { type: 'feature', pattern: 'src/features/*', partialMatch: false, capture: ['feature'] },
  { type: 'app', pattern: 'src/app', partialMatch: false },
  { type: 'test-support', pattern: 'src/test', partialMatch: false },
];

/** Container / ViewModel / View roles inside a feature, plus test files. */
const FILES = [
  { category: 'test', pattern: ['src/**/__tests__/**', 'src/**/*.test.{ts,tsx}'], exclusive: true },
  { category: 'feature-container', pattern: 'src/features/*/hooks/**' },
  { category: 'feature-model', pattern: 'src/features/*/model/**' },
  { category: 'feature-view', pattern: 'src/features/*/components/**' },
  { category: 'feature-page', pattern: 'src/features/*/*.tsx' },
];

const el = (...types) => ({ element: { types: { anyOf: types } } });
const external = (...source) => ({ module: { origin: 'external', source } });
const sameFeature = {
  element: { type: 'feature', captured: { feature: '{{ from.element.captured.feature }}' } },
};

const REACT_STACK = [
  'react',
  'react-dom',
  'react-router',
  '@tanstack/*',
  'zustand',
  'sonner',
  'radix-ui',
  'lucide-react',
];
const SQLITE = ['@sqlite.org/*'];

/**
 * Import policies. The default is "disallow"; later policies override earlier
 * ones, so the allow-list comes first and the hard bans last.
 */
const POLICIES = [
  // npm packages and Node built-ins are allowed unless banned below.
  { allow: { to: { module: { origin: ['external', 'core'] } } } },

  // Layer allow-list.
  { from: el('domain'), allow: { to: el('domain') } },
  { from: el('shared'), allow: { to: el('shared') } },
  { from: el('db'), allow: { to: el('db', 'domain', 'shared') } },
  { from: el('ui'), allow: { to: el('ui', 'shared') } },
  { from: el('domain-ui'), allow: { to: el('domain-ui', 'ui', 'domain', 'shared') } },
  {
    from: el('feature'),
    allow: { to: [el('domain', 'db', 'shared', 'ui', 'domain-ui'), sameFeature] },
  },
  { from: el('app'), allow: { to: el('app', 'domain', 'db', 'shared', 'ui', 'domain-ui') } },
  {
    from: el('app'),
    allow: { to: { element: { type: 'feature', fileInternalPath: 'index.ts' } } },
    message: 'The app layer may import a feature only through its public index.ts.',
  },
  { from: el('test-support'), allow: { to: el('test-support', 'shared') } },
  // Tests may also use the shared test helpers.
  { from: { file: { categories: 'test' } }, allow: { to: el('test-support') } },

  // Hard bans.
  {
    from: el('domain'),
    disallow: { to: { module: { origin: ['external', 'core'] } } },
    message:
      'src/domain is pure TypeScript: no React, DOM, SQLite or Node imports (only zod and vitest).',
  },
  { from: el('domain'), allow: { to: external('zod') } },
  { from: { ...el('domain'), file: { categories: 'test' } }, allow: { to: external('vitest') } },
  {
    from: el('domain', 'shared', 'ui', 'domain-ui', 'feature', 'app', 'test-support'),
    disallow: { to: external(...SQLITE) },
    message: 'Only src/db may import SQLite WASM, and only inside its Web Worker.',
  },
  {
    from: el('ui', 'domain-ui'),
    disallow: { to: external('@tanstack/react-query') },
    message: 'Presentation components receive data through props; they never fetch.',
  },
  {
    from: el('feature'),
    disallow: { to: external('@tanstack/react-query') },
    message:
      'Features read and write through the named src/db hooks; query keys and caching stay in src/db.',
  },
  {
    from: { file: { categories: 'feature-view' } },
    disallow: { to: [el('db'), { file: { categories: 'feature-container' } }] },
    message:
      'A feature View (components/) receives data and callbacks as props: no src/db or hooks/ imports.',
  },
  {
    from: { file: { categories: 'feature-model' } },
    disallow: {
      to: [
        el('db', 'ui', 'domain-ui'),
        external(...REACT_STACK),
        { file: { categories: ['feature-container', 'feature-view'] } },
      ],
    },
    message:
      'A feature ViewModel (model/) is pure TypeScript: no React, UI, database, hooks/ or components/ imports.',
  },
  {
    from: { file: { categories: 'feature-page' } },
    disallow: { to: el('db') },
    message:
      'A feature page (a file at the feature root) composes hooks/, model/ and components/: it reads data through its hooks/, never src/db.',
  },
  {
    from: { file: { categories: ['feature-container', 'feature-model', 'feature-view'] } },
    disallow: { to: { file: { categories: 'feature-page' } } },
    message:
      'Only a feature page or the feature index.ts imports a feature page; hooks/, model/ and components/ never do.',
  },
];

/** Host globals src/domain may still use: pure string codecs that every JavaScript runtime has. `URLSearchParams` writes and reads the Entry Filter address. */
const DOMAIN_GLOBALS = new Set(['URLSearchParams']);

const LAZY_BAN = {
  name: 'react',
  importNames: ['lazy'],
  message:
    'Make a lazy page with lazyNamed from src/shared/lib/lazy-page, so app tests preload it.',
};

const BANNED_HEADERS = /Cross-Origin-(Embedder|Opener)-Policy/i;

const BASE_RESTRICTED_SYNTAX = [
  {
    selector: `Literal[value=${String(BANNED_HEADERS)}]`,
    message: 'Never set cross-origin isolation headers: they break Google OAuth popups.',
  },
  {
    selector: 'JSXAttribute[name.name="className"] > JSXExpressionContainer > TemplateLiteral',
    message: 'Build className with cn() from the shared helper, not a template literal.',
  },
];

const SESSION_STORAGE_MESSAGE =
  "Keep a page's session part through historySession, so Clear This Device can empty it.";

const DATE_MESSAGE =
  'Show dates through src/domain/dates/date-display.ts and read the device clock through src/shared/lib/device-clock.ts.';
const DATE_RESTRICTED_SYNTAX = [
  { selector: 'NewExpression[callee.name="Date"]', message: DATE_MESSAGE },
  {
    selector: 'CallExpression[callee.object.name="Date"][callee.property.name="now"]',
    message: DATE_MESSAGE,
  },
  {
    selector: 'NewExpression[callee.object.name="Intl"][callee.property.name="DateTimeFormat"]',
    message: DATE_MESSAGE,
  },
  {
    selector: 'CallExpression[callee.object.name="Intl"][callee.property.name="DateTimeFormat"]',
    message: DATE_MESSAGE,
  },
];
const LAST_DATE_SYNTAX = [
  {
    selector: "BinaryExpression[operator=/^[!=]==$/] > Identifier[name='LAST_CIVIL_DATE']",
    message:
      'Use isOpenEndedPeriod (src/domain/budgets/period.ts), not an inline LAST_CIVIL_DATE comparison.',
  },
];
// The all-Books scope is written once (src/domain/books/book-scope.ts); tests may spell it out.
const BOOK_SCOPE_SYNTAX = [
  {
    selector:
      "ObjectExpression[properties.length=1]:not(VariableDeclarator[id.name='ALL_BOOKS_SCOPE'] > ObjectExpression) > Property[key.name='kind']:matches([value.value='all'], [value.expression.value='all'])",
    message: 'Use ALL_BOOKS_SCOPE from @/domain, not a new { kind: "all" } object.',
  },
];
// A screen's load state is typed once (src/shared/lib/load-status.ts); child selectors keep a union of objects legal.
const LOAD_STATUS_SYNTAX = [
  {
    selector:
      "TSUnionType:has(> TSLiteralType[literal.value='loading']):has(> TSLiteralType[literal.value='error'])",
    message: 'Use LoadStatus / loadState from @/shared/lib/load-status.',
  },
];

export default defineConfig([
  globalIgnores(['dist', '.wrangler', 'coverage', 'node_modules', '.tmp', '.worktrees', 'private']),

  {
    linterOptions: {
      // `eslint-disable` comments have no effect and are themselves reported.
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
  },

  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'max-lines': ['error', { max: 250, skipBlankLines: true, skipComments: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': true, 'ts-nocheck': true, 'ts-check': false },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-restricted-syntax': ['error', ...BASE_RESTRICTED_SYNTAX],
    },
  },

  // Date formatting and the device clock live in a few files; everything else goes through them.
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...BASE_RESTRICTED_SYNTAX,
        ...DATE_RESTRICTED_SYNTAX,
        ...LAST_DATE_SYNTAX,
        ...BOOK_SCOPE_SYNTAX,
        ...LOAD_STATUS_SYNTAX,
      ],
    },
  },
  // The one file that defines LoadStatus: every other entry of the block above stays.
  {
    files: ['src/shared/lib/load-status.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...BASE_RESTRICTED_SYNTAX,
        ...DATE_RESTRICTED_SYNTAX,
        ...LAST_DATE_SYNTAX,
        ...BOOK_SCOPE_SYNTAX,
      ],
    },
  },
  {
    files: [
      'src/domain/dates/instant.ts',
      'src/shared/lib/device-clock.ts',
      'src/shared/hooks/use-day-tick.ts',
      'src/test/**/*.{ts,tsx}',
      'src/**/*.test.{ts,tsx}',
      'src/**/__tests__/**/*.{ts,tsx}',
    ],
    rules: { 'no-restricted-syntax': ['error', ...BASE_RESTRICTED_SYNTAX] },
  },
  // The date and period modules own the open-ended end date, so they may compare it.
  {
    files: ['src/domain/dates/**/*.ts', 'src/domain/budgets/period.ts'],
    ignores: ['src/domain/dates/instant.ts', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...BASE_RESTRICTED_SYNTAX,
        ...DATE_RESTRICTED_SYNTAX,
        ...BOOK_SCOPE_SYNTAX,
        ...LOAD_STATUS_SYNTAX,
      ],
    },
  },

  // A db hook test gets its QueryClientProvider + DatabaseContext wrapper from one place.
  {
    files: ['src/db/__tests__/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...BASE_RESTRICTED_SYNTAX,
        {
          selector: [
            "JSXOpeningElement[name.name='QueryClientProvider']",
            "JSXOpeningElement[name.object.name='DatabaseContext'][name.property.name='Provider']",
            ":matches(CallExpression[callee.name='createElement'], CallExpression[callee.property.name='createElement']) > :matches(Identifier[name='QueryClientProvider'], MemberExpression[object.name='DatabaseContext'][property.name='Provider'])",
          ].join(', '),
          message:
            'Do not build a QueryClientProvider or DatabaseContext.Provider wrapper in a db test: use wrapperFor(database, queryClient?) from @/db/testing.',
        },
      ],
    },
  },

  // Every lazy page goes through lazyNamed, so one call in the app tests preloads them all.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/shared/lib/lazy-page.ts', 'src/components/ui/**'],
    rules: { 'no-restricted-imports': ['error', { paths: [LAZY_BAN] }] },
  },

  // Features read today through the ticking hooks so screens roll over at midnight,
  // and reach the database only through the named src/db hooks (SQL stays in repositories).
  {
    files: ['src/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [LAZY_BAN],
          patterns: [
            {
              regex: '(^|/)components/domain(/.*)?$',
              importNames: ['deviceToday'],
              message:
                'Read today with useDeviceToday() (screens) or useOpenedOnToday() (open forms) so it rolls over at midnight.',
            },
            {
              regex: '(^|/)db(/.*)?$',
              importNames: ['useDatabase'],
              message:
                'Use a named src/db hook. Missing one? Add a repository query and a hook in src/db.',
            },
          ],
        },
      ],
    },
  },

  // Layer boundaries for everything under src/.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': ELEMENTS,
      'boundaries/files': FILES,
      'import/resolver': { typescript: { project: './tsconfig.app.json' } },
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        { default: 'disallow', checkAllOrigins: true, checkInternals: true, policies: POLICIES },
      ],
      'boundaries/no-unknown-files': 'error',
      'boundaries/no-unknown-dependencies': 'error',
    },
  },

  // Session storage is reached through historySession, which Clear This Device can empty.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/shared/lib/history-session.ts',
      'src/db/snapshot/device-cleared.ts',
      'src/**/*.test.{ts,tsx}',
      'src/**/__tests__/**',
    ],
    rules: {
      'no-restricted-properties': [
        'error',
        ...['window', 'globalThis', 'self'].map((object) => ({
          object,
          property: 'sessionStorage',
          message: SESSION_STORAGE_MESSAGE,
        })),
      ],
      'no-restricted-globals': [
        'error',
        { name: 'sessionStorage', message: SESSION_STORAGE_MESSAGE },
      ],
    },
  },

  // The domain layer must not touch browser globals either. Every host global (browser, worker,
  // Node) is denied; the language built-ins (Intl included) stay allowed, plus the names below.
  {
    files: ['src/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...Object.keys({ ...globals.browser, ...globals.worker, ...globals.node })
          .filter((name) => !(name in globals.builtin) && !DOMAIN_GLOBALS.has(name))
          .map((name) => ({
            name,
            message: 'src/domain is pure TypeScript: no DOM, browser or Node APIs.',
          })),
      ],
    },
  },

  // Generated shadcn/ui primitives export variant helpers next to components.
  {
    files: ['src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // Tests may be longer than production files.
  {
    files: ['**/*.test.{ts,tsx}', '**/__tests__/**/*.{ts,tsx}'],
    rules: { 'max-lines': ['error', { max: 600, skipBlankLines: true, skipComments: true }] },
  },

  // A test clicks as a person does: user-event honours `pointer-events: none` (a toast under a
  // modal), where `fireEvent` clicks straight through it and passes on a screen nobody can use.
  // Every test runs every time: a focused, skipped or todo test hides the rest of the suite.
  {
    files: ['**/*.test.{ts,tsx}', '**/__tests__/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...['click', 'pointerDown'].map((property) => ({
          object: 'fireEvent',
          property,
          message: 'Click with user-event (`user.click`), which a test cannot click through.',
        })),
        ...['it', 'test', 'describe'].flatMap((object) =>
          ['only', 'skip', 'todo'].map((property) => ({
            object,
            property,
            message: 'Every test runs: write the test in full, or leave it out of the change.',
          })),
        ),
      ],
    },
  },

  // Tooling config files run in Node.
  {
    files: ['*.config.{js,ts}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },

  prettier,
]);
