// Cross-platform test runner: cmd.exe does not expand shell globs on older Node versions.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!process.env.INTENTSUTRA_TEST_DATE) process.env.INTENTSUTRA_TEST_DATE = '2026-12-29T00:00:00.000Z';
if (!process.env.INTENTSUTRA_TEST_SEED) process.env.INTENTSUTRA_TEST_SEED = '20261122';
const files = fs.readdirSync(path.join(root, 'tests')).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('tests', f));
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...process.argv.slice(2), ...files], {cwd: root, stdio: 'inherit'});
process.exit(r.status ?? 1);
