// Prints the public contract of a source file: its exported types, signatures and constants, never a body.
// For blind test writers, whom `guard/blind.mjs` keeps out of app code.
// Usage, from any folder: node "<main checkout>/.agents/contract.mjs" <file> [<file> ...]
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const files = process.argv.slice(2);
if (!files.length) {
  process.stderr.write('Usage: node .agents/contract.mjs <file> [<file> ...]\n');
  process.exitCode = 1;
}
for (const fileName of files) {
  const compilerOptions = { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ESNext };
  const { outputText } = ts.transpileDeclaration(readFileSync(fileName, 'utf8'), { fileName, compilerOptions });
  process.stdout.write(`// ${fileName}\n${outputText}\n`);
}
