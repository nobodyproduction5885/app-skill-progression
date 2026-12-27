/** Engineering-only check; never relabels browser/native/latest-toolchain gates. */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
for (const [script, timeout] of [['build.mjs', 100_000], ['test.mjs', 390_000]]) {
    const started = Date.now();
    console.log(`ENGINEERING_STAGE_START ${script}`);
    const r = spawnSync(process.execPath, [resolve(root, 'scripts', script)], {
        cwd: root, stdio: 'inherit', timeout,
    });
    const status = r.error || r.status === 2 ? 'BLOCKED' : r.status === 0 ? 'PASS' : 'FAIL';
    console.log(`ENGINEERING_STAGE_RESULT ${JSON.stringify({ script, status, exit_code: r.status, error_code: r.error?.code ?? null, elapsed_ms: Date.now() - started })}`);
    if (status !== 'PASS') {
        console.error(JSON.stringify({ status, code: 'ENGINEERING_STAGE_NOT_PASS', script,
            exit_code: r.status, error_code: r.error?.code ?? null,
            process_cleanup: r.error?.code === 'ETIMEDOUT' ? 'UNKNOWN; inspect owned descendants' : 'NOT_PROVEN' }));
        process.exit(status === 'BLOCKED' || r.status === 2 ? 2 : 1);
    }
}
console.log(JSON.stringify({ status: 'PASS', scope: 'offline-engineering-and-real-headless-services',
    browser_navigation: 'separate-required-gate', windows_edge: 'NOT_RUN', current_toolchain: 'BLOCKED-unavailable-registry-artifacts' }));
