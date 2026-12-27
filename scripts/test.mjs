/** Bounded, source-owned Node test campaign with per-file fault localization. */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const testRoot = join(root, 'tests');
const FILE_TIMEOUT_MS = 90_000;
const CAMPAIGN_TIMEOUT_MS = 360_000;
const countKeys = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'];

function tapCounts(content) {
    const counts = {};
    for (const key of countKeys) {
        const matches = [...content.matchAll(new RegExp(`^# ${key} (\\d+)\\r?$`, 'gm'))];
        if (matches.length !== 1) throw new Error('MISSING_OR_AMBIGUOUS_TEST_SUMMARY');
        counts[key] = Number(matches[0][1]);
    }
    if (counts.tests < 1 || counts.pass + counts.fail + counts.cancelled + counts.skipped + counts.todo !== counts.tests) {
        throw new Error('INVALID_TEST_TOTAL');
    }
    return counts;
}

export function selectFiles(args, names) {
    if (args.length === 0) return names;
    if (args.length !== 2 || args[0] !== '--file' || !names.includes(args[1])) {
        throw new Error('TEST_FILE_NOT_ADMITTED: use --file EXACT_DISCOVERED_FILENAME.test.mjs');
    }
    return [args[1]];
}

export function classifyResult(run, counts) {
    if (run.error) return 'BLOCKED';
    if (run.status !== 0 || !counts || counts.fail || counts.cancelled) return 'FAIL';
    if (counts.skipped || counts.todo) return 'BLOCKED';
    return 'PASS';
}

export function runOne(file, { cwd = root, timeoutMs = FILE_TIMEOUT_MS, env = process.env } = {}) {
    const start = Date.now();
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], {
        cwd, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024,
        windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let counts = null;
    try { counts = tapCounts(run.stdout ?? ''); } catch { /* No complete count is not a pass. */ }
    const status = classifyResult(run, counts);
    return { status, counts, exit_code: run.status, signal: run.signal ?? null,
        error_code: run.error?.code ?? null, duration_ms: Date.now() - start,
        stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

function reportOutput(name, result) {
    for (const [kind, content] of [['stdout', result.stdout], ['stderr', result.stderr]]) {
        const output = kind === 'stderr' ? process.stderr : process.stdout;
        for (const line of content.split(/\r?\n/)) {
            if (line) output.write(`[${name} ${kind}] ${line}\n`);
        }
    }
    const { stdout, stderr, ...receipt } = result;
    console.log(`TEST_FILE_RESULT ${JSON.stringify({ file: name, ...receipt })}`);
}

export function main(args = process.argv.slice(2)) {
    const names = readdirSync(testRoot).filter(name => name.endsWith('.test.mjs')).sort();
    if (names.length === 0) throw new Error('NO_TEST_FILES');
    if (args.length === 1 && args[0] === '--list') { console.log(names.join('\n')); return 0; }
    const selected = selectFiles(args, names), started = Date.now();
    const totals = Object.fromEntries(countKeys.map(key => [key, 0]));
    for (const name of selected) {
        const remaining = CAMPAIGN_TIMEOUT_MS - (Date.now() - started);
        if (remaining <= 0) {
            console.error(JSON.stringify({ status: 'BLOCKED', code: 'TEST_CAMPAIGN_TIME_LIMIT', next_file: name }));
            return 2;
        }
        console.log(`TEST_FILE_START ${name}`);
        const result = runOne(join(testRoot, name), { timeoutMs: Math.min(FILE_TIMEOUT_MS, remaining) });
        reportOutput(name, result);
        if (result.status !== 'PASS') {
            console.error(JSON.stringify({ status: result.status, code: result.error_code === 'ETIMEDOUT' ? 'TEST_FILE_TIMEOUT' : 'TEST_FILE_NOT_PASS',
                file: name, exit_code: result.exit_code, error_code: result.error_code,
                tests: result.counts, process_cleanup: result.error_code === 'ETIMEDOUT' ? 'UNKNOWN; inspect owned descendants' : 'NOT_PROVEN' }));
            return result.status === 'BLOCKED' ? 2 : 1;
        }
        for (const key of countKeys) totals[key] += result.counts[key];
    }
    // Exactly one unprefixed summary. The qualifier parses these actual child-reported counts.
    for (const key of countKeys) console.log(`# ${key} ${totals[key]}`);
    console.log(JSON.stringify({ status: 'PASS', scope: selected.length === names.length ? 'full-node-test-campaign' : 'focused-node-test-file',
        executed_files: selected.length, total_files: names.length, elapsed_ms: Date.now() - started }));
    return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try { process.exitCode = main(); }
    catch (error) { console.error(JSON.stringify({ status: 'BLOCKED', code: error.message })); process.exitCode = 2; }
}
