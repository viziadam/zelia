/**
 * Production configuration check: `pnpm check:env` (uses the process environment) or
 * `pnpm check:env .env` (reads that file). Exits with 1 when something required is wrong.
 */
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { checkProductionEnv } from '../src/domain/env-check';

const file = process.argv[2];
const env = file ? parseEnv(readFileSync(file, 'utf8')) : process.env;
const findings = checkProductionEnv(env);
for (const f of findings) {
  console.log(`${f.level === 'error' ? 'ERROR  ' : 'warning'} ${f.key}: ${f.message}`);
}
const errors = findings.filter((f) => f.level === 'error').length;
console.log(
  errors ? `\n${errors} error(s): fix .env before deploying.` : '\n.env looks good for production.',
);
process.exit(errors ? 1 : 0);
