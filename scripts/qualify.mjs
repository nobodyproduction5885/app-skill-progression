/** Exact-source engineering evidence. No installs, browser launch or real user data. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_LOG_BYTES = 16 * 1024 * 1024;
const sha256 = data => createHash('sha256').update(data).digest('hex');
function requireCondition(condition, code) { if (!condition) throw new Error(code); }
function git(root, args) {
    const result = spawnSync('git', ['--no-optional-locks', '-C', root, ...args], { encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024 });
    requireCondition(!result.error && result.status === 0, 'GIT_INSPECTION_BLOCKED');
    return result.stdout;
}
function ordinary(path) {
    for (let current = resolve(path); ; current = dirname(current)) {
        try { requireCondition(!lstatSync(current).isSymbolicLink(), 'REPARSE_PATH_REFUSED'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        if (dirname(current) === current) break;
    }
}
export function reserveEvidence(root, out) {
    requireCondition(isAbsolute(out), 'ABSOLUTE_EVIDENCE_PATH_REQUIRED');
    const target = resolve(out), rel = relative(resolve(root), target);
    requireCondition(rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel), 'EVIDENCE_MUST_BE_OUTSIDE_SOURCE');
    ordinary(target);
    requireCondition(!existsSync(target), 'EVIDENCE_ALREADY_EXISTS');
    requireCondition(lstatSync(dirname(target)).isDirectory(), 'EVIDENCE_PARENT_REQUIRED');
    mkdirSync(target, { mode: 0o700 });
    return target;
}
export function sourceIdentity(root, expectedHead) {
    requireCondition(/^[a-f0-9]{40}$/.test(expectedHead), 'EXACT_HEAD_REQUIRED');
    const head = git(root, ['rev-parse', 'HEAD']).trim();
    requireCondition(head === expectedHead, 'SOURCE_HEAD_MISMATCH');
    requireCondition(git(root, ['status', '--porcelain=v1', '--untracked-files=normal']).trim() === '', 'SOURCE_NOT_CLEAN');
    const files = git(root, ['ls-files', '-z']).split('\0').filter(Boolean).sort().map(path => {
        const file = join(root, path); ordinary(file);
        const stat = lstatSync(file);
        requireCondition(stat.isFile() && stat.size <= MAX_LOG_BYTES, 'UNSAFE_SOURCE_FILE');
        return { path, bytes: stat.size, sha256: sha256(readFileSync(file)) };
    });
    requireCondition(files.length > 0, 'EMPTY_SOURCE');
    return { head, tree: git(root, ['rev-parse', 'HEAD^{tree}']).trim(), files, digest: sha256(JSON.stringify(files)) };
}
export function tapCounts(text) {
    const result = {};
    for (const key of ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']) {
        const matches = [...text.matchAll(new RegExp(`^# ${key} (\\d+)\\r?$`, 'gm'))];
        requireCondition(matches.length === 1, 'MISSING_OR_AMBIGUOUS_TEST_SUMMARY');
        result[key] = Number(matches[0][1]);
    }
    requireCondition(result.tests > 0 && result.pass + result.fail + result.cancelled + result.skipped + result.todo === result.tests, 'INVALID_TEST_TOTAL');
    return result;
}
export function qualify(root, { out, expectedHead }) {
    const target = reserveEvidence(root, out);
    const report = { format: 'nobodyworld.skill-progression.qualification', schema_version: 1, status: 'BLOCKED', scope: 'exact-source-offline-engineering', started_at: new Date().toISOString(), node: process.version, platform: process.platform, architecture: process.arch, source: null, source_unchanged: false, tests: null, engineering: { status: 'NOT_RUN' }, browser: 'NOT_RUN', real_integrations: 'NOT_RUN', current_dependency_admission: 'NOT_RUN', logs: 'private-local; review before sharing' };
    let before;
    try {
        before = sourceIdentity(root, expectedHead);
        report.source = { head: before.head, tree: before.tree, digest: before.digest, files: before.files.length };
        writeFileSync(join(target, 'source-files.json'), JSON.stringify(before, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
        const stdout = openSync(join(target, 'engineering.stdout.private.log'), 'wx', 0o600);
        const stderr = openSync(join(target, 'engineering.stderr.private.log'), 'wx', 0o600);
        let child;
        try { child = spawnSync(process.execPath, [join(root, 'scripts/check.mjs')], { cwd: root, stdio: ['ignore', stdout, stderr], timeout: 530000 }); }
        finally { closeSync(stdout); closeSync(stderr); }
        report.engineering = { status: child.error || child.status === 2 ? 'BLOCKED' : child.status === 0 ? 'PASS' : 'FAIL', exit_code: child.status, signal: child.signal, error: child.error?.code ?? null };
        report.status = report.engineering.status;
        if (child.error) report.cleanup = 'UNKNOWN-after-interrupted-engineering; inspect run-owned descendants';
        const log = join(target, 'engineering.stdout.private.log');
        requireCondition(lstatSync(log).size <= MAX_LOG_BYTES, 'ENGINEERING_LOG_TOO_LARGE');
        const text = readFileSync(log, 'utf8');
        if (child.status === 0 && !child.error) {
            report.tests = tapCounts(text);
            requireCondition(report.tests.fail === 0 && report.tests.cancelled === 0, 'TEST_FAILURE_NOT_SUCCESS');
            const summaryLine = text.trim().split(/\r?\n/).at(-1);
            requireCondition(JSON.parse(summaryLine).status === 'PASS', 'ENGINEERING_SUMMARY_MISSING');
            // Skips/todos are visible missing coverage, never successful scenarios.
            if (report.tests.skipped || report.tests.todo) report.status = 'BLOCKED';
        } else {
            try { report.tests = tapCounts(text); } catch { /* A failed compile has no executed-test count. */ }
        }
    } catch (error) {
        report.error = error.message;
        if (report.engineering.status === 'PASS') report.status = 'FAIL';
    } finally {
        if (before) {
            try { const after = sourceIdentity(root, expectedHead); report.source_unchanged = before.digest === after.digest; }
            catch (error) { report.postcondition_error = error.message; }
            if (!report.source_unchanged) report.status = 'FAIL';
        }
        report.finished_at = new Date().toISOString();
        writeFileSync(join(target, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    }
    return report;
}
function main() {
    const args = process.argv.slice(2);
    if (args.length === 1 && args[0] === '--help') {
        console.log('node scripts/qualify.mjs --expected-head FULL_SHA --out ABSOLUTE_NEW_EXTERNAL_DIRECTORY [--json]\nRequires clean Git source and already installed offline dependencies. Runs the existing engineering check only. No installs, browser, real data or publication.'); return;
    }
    const options = {};
    for (let i = 0; i < args.length; i++) {
        const key = args[i];
        if (key === '--json') continue;
        requireCondition(['--expected-head', '--out'].includes(key) && args[i + 1] && !Object.hasOwn(options, key), 'INVALID_ARGUMENTS');
        options[key] = args[++i];
    }
    requireCondition(options['--expected-head'] && options['--out'], 'EXPECTED_HEAD_AND_OUT_REQUIRED');
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const report = qualify(root, { expectedHead: options['--expected-head'], out: options['--out'] });
    console.log(JSON.stringify(report));
    process.exitCode = report.status === 'PASS' ? 0 : report.status === 'BLOCKED' ? 2 : 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try { main(); } catch (error) { console.log(JSON.stringify({ status: 'BLOCKED', error: error.message, engineering: 'NOT_RUN' })); process.exitCode = 2; }
}
