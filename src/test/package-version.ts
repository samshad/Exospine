/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The real version in package.json (ADR 0026), so no test types today's number. */
export const PACKAGE_VERSION = (
  JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as {
    version: string;
  }
).version;
