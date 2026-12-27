import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { COMMANDS } from '../runtime/core/application.js';
import { describeIntegration } from '../runtime/core/exchange.js';
import { fixture, root, throwsCode } from './helpers.mjs';

test('interface discovery is deterministic, read-only and independent of personal state', t => {
    const f = fixture(t); const before = f.s.revision();
    const first = f.exec('integration.describe');
    assert.equal(f.s.revision(), before);
    f.exec('profile.create', { label: 'PRIVATE-SUBJECT-NOT-ADVERTISED' });
    assert.deepEqual(f.exec('integration.describe'), first);
    assert.equal(JSON.stringify(first).includes('PRIVATE-SUBJECT'), false);
    assert.equal(first.personal_data, false);
    assert.equal(first.execution_authorized, false);
    assert.deepEqual(first, describeIntegration());
});
test('every advertised command exists; advertising never declares foreign adapters implemented', () => {
    const doc = describeIntegration();
    for (const entry of doc.interfaces) for (const command of entry.commands) assert.ok(Object.hasOwn(COMMANDS, command), command);
    assert.equal(doc.foreign_adapters.length, 3);
    assert.ok(doc.foreign_adapters.every(a => a.status === 'not-implemented'));
});
test('CLI interface discovery works without a database and ignores no hidden profile argument', t => {
    const f = fixture(t); const absent = join(f.parent, 'not-created');
    const result = spawnSync(process.execPath, [join(root, 'runtime/cli.js'), 'integration', 'describe', '--data-dir', absent, '--json'], { encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).result, describeIntegration());
    assert.equal(existsSync(absent), false);
    const noData = spawnSync(process.execPath, [join(root, 'runtime/cli.js'), 'integration', 'describe', '--json'], { encoding: 'utf8', timeout: 10000 });
    assert.equal(noData.status, 0, noData.stderr);
    const wrong = spawnSync(process.execPath, [join(root, 'runtime/cli.js'), 'integration', 'describe', '--profile-id', 'someone', '--json'], { encoding: 'utf8', timeout: 10000 });
    assert.notEqual(wrong.status, 0);
});
test('foreign Inventory/Recipes payloads remain rejected instead of relabeled as native activity', t => {
    const f = fixture(t);
    for (const foreign of [{ schema: 'inventory.activity/v1', subject: 'person' }, { format: 'electronic-recipes.exchange-request', version: 1 }]) {
        const revision = f.s.revision();
        assert.throws(() => f.exec('activity.submit', { profile_id: f.profile.id, activity: foreign }), throwsCode('MISSING_FIELD'));
        assert.equal(f.s.revision(), revision);
    }
});
