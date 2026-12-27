/**
 * Real Microsoft Edge / protected loopback application acceptance.
 * Uses one explicitly selected existing playwright-core installation.
 * No Python, package install, browser download, global PATH change, or real profile data.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reserveEvidence, sourceIdentity } from './qualify.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(import.meta.url);
export const CHECK_NAMES = Object.freeze([
    'actual-http-start-demo', 'persisted-demo-points', 'real-review-transaction',
    'reload-persistence', 'earned-state-distinct', 'mobile-no-document-overflow',
    'no-runtime-page-errors',
]);

export function parseArguments(args) {
    const allowed = new Set(['--out', '--expected-head', '--playwright-module', '--expected-playwright-version', '--channel']);
    if (args.length === 1 && args[0] === '--help') return { help: true };
    const values = {};
    for (let i = 0; i < args.length; i += 2) {
        const name = args[i], value = args[i + 1];
        if (!allowed.has(name) || typeof value !== 'string' || !value || value.startsWith('--') || Object.hasOwn(values, name)) {
            throw new Error('INVALID_ACCEPTANCE_ARGUMENTS');
        }
        values[name] = value;
    }
    if (Object.keys(values).length !== allowed.size || ![...allowed].every(name => Object.hasOwn(values, name))) {
        throw new Error('REQUIRED_ACCEPTANCE_ARGUMENT_MISSING');
    }
    if (!/^[a-f0-9]{40}$/.test(values['--expected-head'])) throw new Error('EXACT_HEAD_REQUIRED');
    if (!/^\d+\.\d+\.\d+$/.test(values['--expected-playwright-version'])) throw new Error('EXACT_PLAYWRIGHT_VERSION_REQUIRED');
    if (values['--channel'] !== 'msedge') throw new Error('ONLY_INSTALLED_MS_EDGE_ADMITTED');
    if (![values['--out'], values['--playwright-module']].every(isAbsolute)) throw new Error('ABSOLUTE_PATH_REQUIRED');
    return {
        out: values['--out'], expectedHead: values['--expected-head'],
        moduleDir: values['--playwright-module'], expectedVersion: values['--expected-playwright-version'],
        channel: 'msedge',
    };
}

export function validatePlaywrightPackage(moduleDir, expectedVersion) {
    const file = join(resolve(moduleDir), 'package.json');
    const item = lstatSync(file);
    if (!item.isFile() || item.isSymbolicLink() || item.size > 256 * 1024) throw new Error('UNSAFE_PLAYWRIGHT_MANIFEST');
    const bytes = readFileSync(file);
    const manifest = JSON.parse(bytes.toString('utf8'));
    if (manifest.name !== 'playwright-core' || manifest.version !== expectedVersion) {
        throw new Error('PLAYWRIGHT_PACKAGE_IDENTITY_MISMATCH');
    }
    return { name: manifest.name, version: manifest.version,
        manifest_sha256: createHash('sha256').update(bytes).digest('hex') };
}

export function redactDiagnostic(message, token = '', url = '') {
    let text = String(message ?? '');
    if (token) text = text.replaceAll(token, '[SESSION_TOKEN]');
    if (url) text = text.replaceAll(url, '[PRIVATE_SESSION_URL]');
    text = text.replace(/#session=[a-f0-9]{64}/gi, '#session=[SESSION_TOKEN]');
    text = text.replace(/(https?:\/\/127\.0\.0\.1:\d+)(?:\/[^\s]*)?/gi, '[LOCAL_LOOPBACK]');
    text = text.replaceAll(homedir(), '[HOME]');
    return text.slice(0, 2000);
}

export function classifyFailure(phase, message) {
    if (phase === 'prerequisites') return 'BLOCKED';
    if (phase === 'edge-launch' && /executable doesn't exist|distribution.*not found|failed to launch|ERR_BLOCKED_BY_ADMINISTRATOR|browserType\.launch.*not installed/i.test(message)) {
        return 'BLOCKED';
    }
    return 'FAIL';
}

export async function run(options) {
    const out = reserveEvidence(root, options.out); // Fresh external evidence directory, never reused.
    const report = {
        format: 'nobodyworld.skill-progression.edge-node-acceptance', schema_version: 1,
        scope: 'actual-protected-loopback-application-browser', status: 'BLOCKED',
        started_at: new Date().toISOString(), finished_at: null,
        host_platform: process.platform, node: process.version, channel: 'msedge',
        playwright: null, browser: null, source: null, source_unchanged: false,
        checks: [], errors: [], cleanup: { browser: 'NOT_RUN', server: 'NOT_RUN' },
        windows_edge: 'NOT_RUN', native_installer: 'NOT_APPLICABLE',
        integrations: 'NOT_RUN', private_data: 'synthetic-only',
    };
    let before = null, server = null, browser = null, context = null;
    let phase = 'prerequisites';
    try {
        before = sourceIdentity(root, options.expectedHead);
        report.source = { head: before.head, tree: before.tree, digest: before.digest, files: before.files.length };
        if (process.platform !== 'win32') throw new Error('ACTUAL_WINDOWS_EDGE_REQUIRED');
        const major = Number(process.versions.node.split('.')[0]);
        if (!Number.isInteger(major) || major < 22) throw new Error('NODE_22_OR_NEWER_REQUIRED');
        report.playwright = validatePlaywrightPackage(options.moduleDir, options.expectedVersion);
        const library = require(resolve(options.moduleDir));
        if (!library?.chromium || typeof library.chromium.launch !== 'function') {
            throw new Error('PLAYWRIGHT_CHROMIUM_EXPORT_MISSING');
        }
        const { startServer } = await import('../runtime/server.js');
        server = await startServer({ dataDir: join(out, 'synthetic-data'), port: 0, root,
            runId: 'owned-edge-node-acceptance' });
        phase = 'edge-launch';
        browser = await library.chromium.launch({ channel: 'msedge', headless: true, timeout: 20_000 });
        report.browser = browser.version();
        context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: false });
        const page = await context.newPage();
        page.setDefaultTimeout(12_000);
        page.setDefaultNavigationTimeout(15_000);
        const runtimeErrors = [];
        page.on('pageerror', error => runtimeErrors.push(redactDiagnostic(error.message, server.token, server.url)));
        phase = 'journeys';

        const check = async (name, action) => {
            await action();
            report.checks.push({ name, status: 'PASS' });
        };
        await page.goto(server.url, { waitUntil: 'networkidle', timeout: 15_000 });
        await check('actual-http-start-demo', async () => {
            await page.getByRole('button', { name: 'Explore a synthetic demo', exact: true }).click();
            await page.getByRole('heading', { name: 'Your progression', exact: true }).waitFor();
            // A pending-count badge must not change the button's accessible name.
            // Screen readers receive the count through its separate description.
            const review = page.getByRole('navigation', { name: 'Main navigation' })
                .getByRole('button', { name: 'Activity & review', exact: true });
            await review.waitFor();
            const describedBy = await review.getAttribute('aria-describedby');
            assert.equal(describedBy, 'activity-review-pending-description');
            const count = (await page.locator('#activity-review-pending-description').textContent())?.trim() ?? '';
            assert.match(count, /^[1-9]\d* pending reviews$/);
        });
        await check('persisted-demo-points', async () => {
            assert.equal((await page.locator('.track-heading strong').first().innerText()).trim(), '80 XP');
        });
        await check('real-review-transaction', async () => {
            await page.getByRole('navigation').getByRole('button', { name: 'Activity & review', exact: true }).click();
            await page.getByRole('button', { name: 'pending', exact: true }).click();
            await page.getByRole('button', { name: 'Inspect' }).first().click();
            await page.getByRole('button', { name: 'Review claim', exact: true }).click();
            await page.getByLabel('Review basis').selectOption('performance');
            await page.getByLabel('Reason', { exact: true }).fill('Controlled browser qualification review; synthetic person only.');
            await page.getByRole('button', { name: 'Record review', exact: true }).click();
            await page.locator('dialog').waitFor({ state: 'detached' });
        });
        await check('reload-persistence', async () => {
            await page.getByRole('navigation').getByRole('button', { name: 'Overview', exact: true }).click();
            assert.equal((await page.locator('.track-heading strong').first().innerText()).trim(), '110 XP');
            await page.reload({ waitUntil: 'networkidle' });
            await page.getByRole('heading', { name: 'Your progression' }).waitFor();
            assert.equal((await page.locator('.track-heading strong').first().innerText()).trim(), '110 XP');
        });
        await check('earned-state-distinct', async () => {
            await page.getByRole('navigation').getByRole('button', { name: 'Achievements', exact: true }).click();
            await page.getByRole('button', { name: 'Earned', exact: true }).click();
            assert.equal(await page.locator('.badge-card').count(), 3);
        });
        await check('mobile-no-document-overflow', async () => {
            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForFunction(() => {
                const side = document.querySelector('.sidebar');
                return Boolean(side && side.getBoundingClientRect().right <= 1);
            });
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            await page.screenshot({ path: join(out, 'actual-mobile.png'), fullPage: true });
            assert.ok(statSync(join(out, 'actual-mobile.png')).size > 0);
        });
        await check('no-runtime-page-errors', async () => assert.deepEqual(runtimeErrors, []));
        assert.deepEqual(report.checks.map(c => c.name), CHECK_NAMES);
        report.status = 'PASS';
    } catch (error) {
        report.status = classifyFailure(phase, error.message);
        report.errors.push({ phase, message: redactDiagnostic(error.message, server?.token, server?.url) });
    } finally {
        if (context) {
            try { await context.close(); }
            catch (e) { report.errors.push({ phase: 'cleanup-context', message: redactDiagnostic(e.message, server?.token, server?.url) }); report.status = 'FAIL'; }
        }
        if (browser) {
            try { await browser.close(); report.cleanup.browser = 'PASS'; }
            catch (e) { report.errors.push({ phase: 'cleanup-browser', message: redactDiagnostic(e.message, server?.token, server?.url) }); report.cleanup.browser = 'FAIL'; report.status = 'FAIL'; }
        }
        if (server) {
            try {
                // Only this call's owned server socket connections are closed.
                server.server.closeAllConnections();
                await server.close();
                report.cleanup.server = 'PASS';
            } catch (e) {
                report.cleanup.server = 'FAIL';
                report.status = 'FAIL';
                report.errors.push({ phase: 'cleanup-server', message: redactDiagnostic(e.message, server.token, server.url) });
            }
        }
        if (before) {
            try { const after = sourceIdentity(root, options.expectedHead); report.source_unchanged = before.digest === after.digest; }
            catch (error) { report.errors.push({ phase: 'source-postcondition', message: redactDiagnostic(error.message) }); }
            if (!report.source_unchanged) report.status = 'FAIL';
        }
        if (report.status === 'PASS' && (report.cleanup.browser !== 'PASS' || report.cleanup.server !== 'PASS' || report.checks.length !== CHECK_NAMES.length || report.errors.length)) {
            report.status = 'FAIL';
        }
        report.windows_edge = process.platform === 'win32' && phase !== 'prerequisites' ? report.status : 'NOT_RUN';
        report.finished_at = new Date().toISOString();
        writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
        console.log(JSON.stringify({ status: report.status, scope: report.scope, checks_passed: report.checks.length,
            cleanup: report.cleanup, windows_edge: report.windows_edge, evidence: out }));
    }
    return report.status === 'PASS' ? 0 : report.status === 'BLOCKED' ? 2 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const options = parseArguments(process.argv.slice(2));
        if (options.help) console.log('node scripts/browser-accept-node.mjs --out FRESH_ABSOLUTE_DIR --expected-head EXACT_SHA --playwright-module EXISTING_ABSOLUTE_DIR --expected-playwright-version EXACT_VERSION --channel msedge');
        else process.exitCode = await run(options);
    } catch (error) {
        console.error(JSON.stringify({ status: 'BLOCKED', error: redactDiagnostic(error.message) }));
        process.exitCode = 2;
    }
}
