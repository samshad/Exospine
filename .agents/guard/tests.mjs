// Which commands run tests of the app, and is it a large run? Used by the guard and by `../test-run.mjs`.
//   { full }              unit tests; full when it is all of them
//   { full, browser }     Playwright tests, which share one local address; only a single test file is small
//   { full, walk }        a script of our own that drives a browser
import { readFileSync } from 'node:fs';
import { pathFrom } from './shell.mjs';

const ONLY_ASKS = /^(?:-h|--help|-v|-V|--version|--list|list|init)$/;
/** Options whose next word is a value, not a test file. */
const VITEST_VALUE = /^(?:-t|--testNamePattern|-c|--config|-r|--root|--dir|--project|--reporter|--outputFile|--pool|--maxWorkers|--shard|--retry|--bail|--testTimeout|--environment)$/;
const PLAYWRIGHT_VALUE = /^(?:-g|--grep|--grep-invert|-c|--config|--project|--reporter|--shard|-j|--workers|--retries|--repeat-each|--timeout|--global-timeout|--max-failures|--output|--trace)$/;
const EVERYTHING = /^(?:\.|(?:\.[\\/])?src)[\\/]?$/;
const DRIVES_BROWSER = /(?:from\s*|import\s*\(?\s*|require\(\s*)['"](?:@playwright\/test|playwright(?:-core)?)['"]/;

const filesIn = (args, takesValue) => args.filter((arg, i) => !/^-/.test(arg) && !takesValue.test(args[i - 1] ?? ''));

function vitestRun(args) {
  if (args.some((arg) => ONLY_ASKS.test(arg))) return null;
  const files = filesIn(args, VITEST_VALUE).filter((arg) => !/^(?:run|watch|dev|related|bench)$/.test(arg));
  return { full: !files.length || files.some((file) => EVERYTHING.test(file)) };
}

function playwrightRun(args) {
  if (args.some((arg) => ONLY_ASKS.test(arg))) return null;
  const files = filesIn(args, PLAYWRIGHT_VALUE);
  return { full: files.length !== 1 || !/\.(?:spec|test)\.ts(?::\d+)*$/.test(files[0]), browser: true };
}

function nodeRun(args, folder) {
  const at = args.findIndex((arg) => !/^-/.test(arg));
  const script = args[at] ?? '';
  if (/(?:^|[\\/])scripts[\\/]check\.mjs$/.test(script)) return { full: true };
  if (/(?:^|[\\/])vitest\.mjs$/.test(script)) return vitestRun(args.slice(at + 1));
  if (!/\.[cm]?[jt]s$/.test(script)) return null;
  try {
    return DRIVES_BROWSER.test(readFileSync(pathFrom(folder, script), 'utf8')) ? { full: true, walk: true } : null;
  } catch {
    return null; // Not there, or its folder is not known.
  }
}

const tool = (name, args) => {
  if (name === 'vitest') return vitestRun(args);
  return name === 'playwright' && args[0] === 'test' ? playwrightRun(args.slice(1)) : null;
};

/** What a command runs, or null when it runs no tests. `name` is the program, `args` its words. */
export function testRunOf(name, args, folder = process.cwd()) {
  if (name === 'node') return nodeRun(args, folder);
  if (name !== 'npm' && name !== 'npx') return tool(name, args);
  const at = args.findIndex((arg, i) => !/^-/.test(arg) && !/^(?:--prefix|-C|-p|--package)$/.test(args[i - 1] ?? ''));
  const word = args[at] ?? '';
  const rest = args.slice(at + 1).filter((arg) => arg !== '--');
  if (name === 'npx') return tool(word, rest);
  if (word === 'exec' || word === 'x') return testRunOf('npx', rest, folder);
  if (/^(?:t|tst|test)$/.test(word)) return vitestRun(rest);
  if (!/^(?:run|run-script)$/.test(word)) return null;
  const script = rest.find((arg) => !/^-/.test(arg));
  const given = rest.slice(rest.indexOf(script) + 1);
  if (script === 'check') return { full: true };
  if (script === 'test:browser') return playwrightRun(given);
  return script === 'test' || script === 'test:watch' ? vitestRun(given) : null;
}
