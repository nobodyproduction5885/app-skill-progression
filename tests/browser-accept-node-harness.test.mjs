import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CHECK_NAMES, parseArguments, validatePlaywrightPackage, redactDiagnostic, classifyFailure,
} from '../scripts/browser-accept-node.mjs';

const FULL_SHA = 'a'.repeat(40);
function options(out, moduleDir) {
    return ['--out', out, '--expected-head', FULL_SHA, '--playwright-module', moduleDir,
        '--expected-playwright-version', '1.62.1', '--channel', 'msedge'];
}

test('Node Edge harness requires exact source, version, absolute paths and msedge', t => {
    const out = join(tmpdir(), 'external-evidence');
    const mod = join(tmpdir(), 'playwright-core');
    assert.deepEqual(parseArguments(options(out, mod)), {
        out, expectedHead: FULL_SHA, moduleDir: mod, expectedVersion: '1.62.1', channel: 'msedge',
    });
    assert.deepEqual(parseArguments(['--help']), { help: true });
    for (const args of [
        [], options(out, mod).slice(0, -2),
        [...options(out, mod), '--out', join(tmpdir(), 'second')],
        options(out, mod).map(s => s === 'msedge' ? 'chromium' : s),
        options(out, mod).map(s => s === FULL_SHA ? 'incorrect' : s),
        options(out, 'relative-module'), options('relative-evidence', mod),
    ]) {
        assert.throws(() => parseArguments(args));
    }
});

test('Node Edge harness accepts only explicit, exact-version playwright-core metadata', t => {
    const root = mkdtempSync(join(tmpdir(), 'sp-browser-node-module-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const dir = join(root, 'module'); mkdirSync(dir);
    const file = join(dir, 'package.json');
    writeFileSync(file, JSON.stringify({ name: 'playwright-core', version: '1.62.1' }));
    const accepted = validatePlaywrightPackage(dir, '1.62.1');
    assert.equal(accepted.name, 'playwright-core');
    assert.equal(accepted.version, '1.62.1');
    assert.match(accepted.manifest_sha256, /^[a-f0-9]{64}$/);
    assert.throws(() => validatePlaywrightPackage(dir, '1.63.0'), /IDENTITY_MISMATCH/);
    writeFileSync(file, JSON.stringify({ name: 'unrelated', version: '1.62.1' }));
    assert.throws(() => validatePlaywrightPackage(dir, '1.62.1'), /IDENTITY_MISMATCH/);
});

test('Node Edge harness redacts private session fragments and does not mask application failures', () => {
    const token = 'a'.repeat(64), url = 'http://127.0.0.1:31337/#session=' + token;
    const message = 'Navigation to ' + url + ' failed; secret=' + token;
    const sanitized = redactDiagnostic(message, token, url);
    assert.ok(!sanitized.includes(token));
    assert.ok(!sanitized.includes('127.0.0.1:31337'));
    assert.equal(classifyFailure('prerequisites', 'module missing'), 'BLOCKED');
    assert.equal(classifyFailure('edge-launch', "Executable doesn't exist"), 'BLOCKED');
    assert.equal(classifyFailure('journeys', "Expected 110 XP"), 'FAIL');
});

test('Node Edge harness declares the seven genuine browser journeys, not synthetic completion', () => {
    assert.equal(CHECK_NAMES.length, 7);
    assert.equal(new Set(CHECK_NAMES).size, 7);
    assert.ok(CHECK_NAMES.includes('real-review-transaction'));
    assert.ok(CHECK_NAMES.includes('no-runtime-page-errors'));
    // Structural guard: committed TSX and shipped runtime JS must preserve
    // stable navigation names and a separately described pending review count.
    // The actual accessible-name behavior is checked in the real Edge journey.
    const project = fileURLToPath(new URL('..', import.meta.url));
    const tsx = readFileSync(join(project, 'src/ui/app.tsx'), 'utf8');
    const compiled = readFileSync(join(project, 'runtime/ui/app.js'), 'utf8');
    assert.match(tsx, /aria-label=\{n\.label\}\s+aria-describedby=\{n\.id === 'activity'/);
    assert.match(compiled, /"aria-label": n\.label, "aria-describedby": n\.id === 'activity'/);
    for (const text of [tsx, compiled]) {
        assert.match(text, /activity-review-pending-description/);
        assert.match(text, / pending reviews/);
    }
});
