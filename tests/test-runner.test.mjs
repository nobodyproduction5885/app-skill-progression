import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runOne, selectFiles, classifyResult } from '../scripts/test.mjs';

test('file selection rejects unknown, traversal and ambiguous input', () => {
    const allowed = ['alpha.test.mjs', 'beta.test.mjs'];
    assert.deepEqual(selectFiles([], allowed), allowed);
    assert.deepEqual(selectFiles(['--file', 'beta.test.mjs'], allowed), ['beta.test.mjs']);
    for (const args of [['--file', '../alpha.test.mjs'], ['--file', 'missing.test.mjs'], ['--file'], ['--other', 'alpha.test.mjs']]) {
        assert.throws(() => selectFiles(args, allowed), /TEST_FILE_NOT_ADMITTED/);
    }
});

test('one real passing test file returns authentic child totals', t => {
    const parent = mkdtempSync(join(tmpdir(), 'sp-test-runner-pass-'));
    t.after(() => rmSync(parent, { recursive: true, force: true }));
    const target = join(parent, 'passing.test.mjs');
    writeFileSync(target, "import test from 'node:test';test('controlled passing case',()=>{});\n");
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const result = runOne(target, { cwd: parent, timeoutMs: 20_000, env });
    assert.equal(result.status, 'PASS', result.stderr);
    assert.equal(result.counts.tests, 1);
    assert.equal(result.counts.pass, 1);
    assert.equal(result.counts.fail, 0);
    assert.equal(result.exit_code, 0);
});

test('one real failing test file never returns successful status', t => {
    const parent = mkdtempSync(join(tmpdir(), 'sp-test-runner-fail-'));
    t.after(() => rmSync(parent, { recursive: true, force: true }));
    const target = join(parent, 'failing.test.mjs');
    writeFileSync(target, "import test from 'node:test';test('controlled failing case',()=>{throw Error('controlled failure')});\n");
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const result = runOne(target, { cwd: parent, timeoutMs: 20_000, env });
    assert.equal(result.status, 'FAIL');
    assert.equal(result.counts.tests, 1);
    assert.equal(result.counts.fail, 1);
    assert.notEqual(result.exit_code, 0);
});

test('timeout, missing totals and skipped coverage cannot report PASS', () => {
    assert.equal(classifyResult({ error: { code: 'ETIMEDOUT' }, status: null }, null), 'BLOCKED');
    assert.equal(classifyResult({ status: 0 }, null), 'FAIL');
    assert.equal(classifyResult({ status: 0 }, { fail: 0, cancelled: 0, skipped: 1, todo: 0 }), 'BLOCKED');
});
