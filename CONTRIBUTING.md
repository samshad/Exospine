# Contributing to Exospine Finance

Thanks for your interest in contributing to Exospine Finance!

## Before You Start

- Read [`README.md`](README.md) for what Exospine does, its core money rules, and its layered architecture.
- **Own code only:** never copy or port code from other apps.

## Rules of the Code

Imports under `src/` point one way, and lint checks it:

| Folder                   | Holds                            | May import                                              |
| ------------------------ | -------------------------------- | ------------------------------------------------------- |
| `src/domain/`            | Pure types and money rules       | itself and `zod`; no browser or Node APIs               |
| `src/shared/`            | Generic helpers                  | `shared`                                                |
| `src/db/`                | SQLite, queries and hooks        | `db`, `domain`, `shared`                                |
| `src/components/ui/`     | Generic primitives               | `ui`, `shared`                                          |
| `src/components/domain/` | Money and domain blocks, no data | `components/domain`, `ui`, `domain`, `shared`           |
| `src/features/<name>/`   | One feature                      | `domain`, `db`, `shared`, both `components`, itself     |
| `src/app/`               | Shell, router and pages          | all of the above; a feature only through its `index.ts` |

- A feature never imports another. Only `src/db/` imports SQLite. Inside a feature, `hooks/` fetches, `model/` is pure TypeScript and `components/` only draws what it is given.
- Amounts are whole minor units (cents, yen) with a currency, stored unsigned; inflow or outflow carries the sign. No floating-point money math, and no converting between currencies.
- Accounting dates are `YYYY-MM-DD` with no time zone.
- Database migrations only add: never rename, retype or reuse a column.
- Older Backup files and the CSV format must stay readable.
- Every change comes with tests.

## Local Setup

Requirements:

- Node.js 26 or later (see [`.nvmrc`](.nvmrc))
- npm
- A current version of Chrome, Edge, Firefox, or Safari

```bash
git clone https://github.com/samshad/Exospine.git
cd Exospine
npm install
npm run dev
```

## Making Changes

1. Open an issue first (or comment on an existing one) before starting large features or architectural changes.
2. Branch from `master` with a descriptive branch name.
3. Keep changes focused and modular:
   - Business rules live once in `src/domain/`.
   - SQL queries and writes live once in `src/db/repositories/`.
   - Features under `src/features/` stay isolated and split into `hooks/`, `model/`, and `components/`.
   - Files follow the 250-line cap and strict TypeScript (no `any`, `@ts-ignore`, or `eslint-disable`).
4. Run the full verification gate before opening a Pull Request:

```bash
npm run check
```

For browser-level changes, also run:

```bash
npm run test:browser
```

5. Open a Pull Request targeting `master` and fill out the PR template.

## Reporting Bugs & Security Issues

- Use the [Bug Report](https://github.com/samshad/Exospine/issues/new?template=bug_report.yml) template for bugs. **Never attach real Backup files (`exospine-backup-*.json`) or real financial statements.**
- For security vulnerabilities, follow [`SECURITY.md`](SECURITY.md) instead of opening a public issue.

## Licence

By contributing, you agree that your contributions will be licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).
