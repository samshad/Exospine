// Tests for the main chunk module check, run with `node --test scripts`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mainModuleProblems } from './chunk-budget.mjs';

const WIRING = ['index.html', 'src/app/App.tsx', 'src/app/routes.ts'];

describe('mainModuleProblems', () => {
  it('fails on an eager feature model not in the baseline, naming it and its importer', () => {
    const id = 'src/features/budgets/model/x.ts';
    const problems = mainModuleProblems([...WIRING, id], [], { [id]: ['src/app/routes.ts'] });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /src\/features\/budgets\/model\/x\.ts/);
    assert.match(problems[0], /imported by src\/app\/routes\.ts/);
    assert.match(problems[0], /lazyNamed/);
  });

  it('passes a new lazy route: only its wiring is in the main chunk', () => {
    assert.deepEqual(mainModuleProblems(WIRING, []), []);
  });

  it('passes a guarded module that is in the baseline', () => {
    const id = 'src/features/entries/hooks/use-x.ts';
    assert.deepEqual(mainModuleProblems([...WIRING, id], [id]), []);
  });

  it('fails on a stale baseline entry', () => {
    const id = 'src/features/entries/components/Gone.tsx';
    const problems = mainModuleProblems(WIRING, [id]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /Gone\.tsx/);
    assert.match(problems[0], /Remove it from the baseline/);
  });

  it('flags a db repository module', () => {
    const id = 'src/db/repositories/new-repository.ts';
    const problems = mainModuleProblems([...WIRING, id], []);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /new-repository\.ts/);
  });

  it('ignores feature barrels, db hooks and domain modules', () => {
    const ids = ['src/features/budgets/index.ts', 'src/db/hooks/use-x.ts', 'src/domain/x.ts'];
    assert.deepEqual(mainModuleProblems([...WIRING, ...ids], []), []);
  });
});
