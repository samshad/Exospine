// Which commands run the app's tests, and is it all of them? Used by the guard and by `../test-run.mjs`.
const ONLY_ASKS = /^(?:-h|--help|-v|--version|list|init)$/;
/** Options of Vitest whose next word is a value, not a test file. */
const TAKES_VALUE = /^(?:-t|--testNamePattern|-c|--config|-r|--root|--dir|--project|--reporter|--outputFile|--pool|--maxWorkers|--shard|--retry|--bail|--testTimeout|--environment)$/;
const EVERYTHING = /^(?:\.|(?:\.[\\/])?src)[\\/]?$/;

function vitestRun(args) {
  if (args.some((arg) => ONLY_ASKS.test(arg))) return null;
  const files = args.filter((arg, i) => !/^-/.test(arg) && !TAKES_VALUE.test(args[i - 1] ?? '') && !/^(?:run|watch|dev|related|bench)$/.test(arg));
  return { full: !files.length || files.some((file) => EVERYTHING.test(file)) };
}

/** `{ full }` for a command that runs tests, else null. `name` is the program, `args` its words. */
export function testRunOf(name, args) {
  if (name === 'vitest') return vitestRun(args);
  if (name === 'node') {
    const at = args.findIndex((arg) => !/^-/.test(arg));
    if (/(?:^|[\\/])scripts[\\/]check\.mjs$/.test(args[at] ?? '')) return { full: true };
    return /(?:^|[\\/])vitest\.mjs$/.test(args[at] ?? '') ? vitestRun(args.slice(at + 1)) : null;
  }
  if (name !== 'npm' && name !== 'npx') return null;
  const at = args.findIndex((arg, i) => !/^-/.test(arg) && !/^(?:--prefix|-C|-p|--package)$/.test(args[i - 1] ?? ''));
  const word = args[at];
  const rest = args.slice(at + 1).filter((arg) => arg !== '--');
  if (name === 'npx') return word === 'vitest' ? vitestRun(rest) : null;
  if (word === 'exec' || word === 'x') return testRunOf('npx', rest);
  if (/^(?:t|tst|test)$/.test(word ?? '')) return vitestRun(rest);
  if (!/^(?:run|run-script)$/.test(word ?? '')) return null;
  const script = rest.find((arg) => !/^-/.test(arg));
  if (script === 'check') return { full: true };
  return script === 'test' || script === 'test:watch' ? vitestRun(rest.slice(rest.indexOf(script) + 1)) : null;
}
