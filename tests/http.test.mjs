import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../runtime/server.js';
import { root } from './helpers.mjs';

const REQUEST_TIMEOUT_MS = 8_000;

// The server owns an open SQLite database. On Windows, do not register directory
// removal before listener shutdown: a failing earlier after-hook can prevent
// subsequent teardown and leave a live server that never exits the test worker.
async function server(t) {
    const parent = mkdtempSync(join(tmpdir(), 'skill-progression-http-'));
    let s;
    try {
        s = await startServer({ dataDir: join(parent, 'data'), port: 0, root, runId: 'synthetic-http-tests' });
    } catch (error) {
        rmSync(parent, { recursive: true, force: true });
        throw error;
    }
    t.after(async () => {
        try { await s.close(); }
        finally { rmSync(parent, { recursive: true, force: true }); }
    });
    return s;
}

// Drain every response, including refused requests. fetch() resolving with a
// status does not mean the body was consumed or its connection became idle.
async function drainedFetch(url, options = {}) {
    const r = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    await r.arrayBuffer();
    return r;
}
async function call(s, name, args = {}, options = {}) {
    const r = await fetch(s.origin + '/api/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sp-session': s.token },
        body: JSON.stringify({ schema_version: 1, command: name, args, options }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return { status: r.status, body: await r.json() };
}

test('real loopback HTTP serves bundled UI with restrictive CSP and no remote assets', async t => {
    const s = await server(t);
    const r = await fetch(s.origin + '/', { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.match(html, /\/ui\/main.js/);
    assert.doesNotMatch(html, /https:\/\//);
    const js = await drainedFetch(s.origin + '/ui/main.js');
    assert.equal(js.status, 200);
});

test('HTTP rejects unauthenticated, cross-origin and cross-site requests', async t => {
    const s = await server(t);
    for (const headers of [
        { 'content-type': 'application/json' },
        { 'content-type': 'application/json', 'x-sp-session': s.token, origin: 'https://attacker.invalid' },
        { 'content-type': 'application/json', 'x-sp-session': s.token, 'sec-fetch-site': 'cross-site' },
    ]) {
        const r = await drainedFetch(s.origin + '/api/command', { method: 'POST', headers, body: '{}' });
        assert.equal(r.status, 403);
    }
});

test('HTTP refuses wrong Host header and does not disclose local data paths', async t => {
    const s = await server(t);
    const result = await new Promise((resolve, reject) => {
        const req = httpRequest(s.origin + '/', { headers: { Host: 'evil.invalid' } }, res => {
            let body = '';
            res.on('data', x => body += x);
            res.on('end', () => resolve({ status: res.statusCode, body }));
            res.on('error', reject);
        });
        req.setTimeout(REQUEST_TIMEOUT_MS, () => req.destroy(new Error('HTTP_REQUEST_TIMEOUT')));
        req.on('error', reject);
        req.end();
    });
    assert.equal(result.status, 403);
    assert.doesNotMatch(result.body, /progression\.sqlite|\/mnt\/|C:\\/);
});

test('HTTP static allowlist excludes source, databases, arbitrary paths and POST static routes', async t => {
    const s = await server(t);
    for (const path of ['/progression.sqlite3', '/src/core/storage.ts', '/assets/../package.json', '/ui/../../package.json']) {
        const r = await drainedFetch(s.origin + path);
        assert.equal(r.status, 404);
    }
    const r = await drainedFetch(s.origin + '/', { method: 'POST' });
    assert.notEqual(r.status, 200);
});

test('HTTP raw JSON duplicate keys are rejected rather than normalized by UI import', async t => {
    const s = await server(t);
    const r = await fetch(s.origin + '/api/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-sp-session': s.token },
        body: '{"schema_version":1,"command":"profile.create","args":{"label":"First","label":"Changed"}}',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const data = await r.json();
    assert.equal(r.status, 400);
    assert.equal(data.ok, false);
});

test('HTTP executes shared real persistence services and returns idempotent receipts', async t => {
    const s = await server(t);
    const first = await call(s, 'profile.create', { label: 'HTTP fixture', synthetic: true }, { idempotency_key: 'http-create' });
    assert.equal(first.status, 200);
    const again = await call(s, 'profile.create', { label: 'HTTP fixture', synthetic: true }, { idempotency_key: 'http-create' });
    assert.equal(again.body.result.replayed, true);
    const profiles = await call(s, 'profile.list');
    assert.equal(profiles.body.result.profiles.length, 1);
    assert.equal(s.app.execute('profile.list').profiles[0].id, first.body.result.value.id);
});

test('HTTP health is safe and API does not permit arbitrary command execution', async t => {
    const s = await server(t);
    const r = await fetch(s.origin + '/health', { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const b = await r.json();
    assert.equal(b.application, 'app-skill-progression');
    assert.equal(b.token, undefined);
    const bad = await call(s, 'shell.exec', { program: 'anything' });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'UNKNOWN_COMMAND');
});

test('port conflict does not terminate or replace the existing owned listener', async t => {
    const s = await server(t);
    const conflictRoot = mkdtempSync(join(tmpdir(), 'skill-progression-conflict-'));
    // Registered *after* server teardown, so the listener is closed before the
    // test fixture attempts to remove its own files on Windows.
    t.after(() => rmSync(conflictRoot, { recursive: true, force: true }));
    const port = Number(new URL(s.origin).port);
    const attempt = await startServer({ dataDir: join(conflictRoot, 'data'), port, root })
        .then(other => ({ other }), error => ({ error }));
    try { assert.equal(attempt.error?.code, 'LISTEN_FAILED'); }
    finally { if (attempt.other) await attempt.other.close(); }
    assert.equal((await drainedFetch(s.origin + '/health')).status, 200);
});
