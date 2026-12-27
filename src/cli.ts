import { describeIntegration } from './core/exchange.js';
import { resolve, dirname, isAbsolute } from 'node:path';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Application, COMMANDS } from './core/application.js';
import { Storage } from './core/storage.js';
import { AppError, ensure, publicError } from './core/errors.js';
import { canonical, parseBoundedJson } from './core/json.js';
import { readJson, writeNew } from './adapters/io.js';
import { catalog, record } from './core/validation.js';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extras = { 'backup.export': 'Create a consistent private, all-profile SQLite backup.', 'backup.restore': 'Validate and restore into a fresh explicit directory; never replace active data.', 'backup.validate': 'Preview backup container and target; full SQLite readback needs a fresh restore.' };
const argv = process.argv.slice(2);
const json = argv.includes('--json');
let store: Storage | undefined, temporary: string | undefined;
function print(value: unknown) { process.stdout.write(JSON.stringify(value, null, json ? undefined : 2) + '\n'); }
try {
    if (argv.includes('--help') || argv.length === 0) {
        const help = { format: 'nobodyworld.skill-progression.cli-help', schema_version: 1, usage: 'node runtime/cli.js <area> <action> --data-dir ABSOLUTE_PATH [--profile-id ID] [--file JSON_FILE] [--json] [--dry-run] [--idempotency-key KEY]', commands: Object.fromEntries([...Object.entries(COMMANDS).map(([k, v]) => [k, { description: v.description, required: v.required, optional: v.optional, mutates: v.write }]), ...Object.entries(extras).map(([k, v]) => [k, { description: v }])]), flags: { '--args-file': 'Read a strict JSON argument object. Imported values do not become commands.', '--file': 'Catalog, activity, issuer, replacement, snapshot or backup document; - reads bounded stdin.', '--out': 'New explicit output file, or a new restore directory. Existing paths are refused.', '--dry-run': 'Roll back domain effects. A missing store is previewed in a disposable synthetic store.', '--source-attested': 'Explicit local-operator source attestation, not a field trusted from an imported activity.', '--json': 'One versioned JSON envelope on stdout; diagnostics on stderr.' }, exit_codes: { 0: 'success (inspect pending/ineligible outcomes)', 2: 'invalid input or runtime error', 3: 'consent, admission or prerequisite missing', 4: 'identity/revision/integrity conflict', 5: 'store busy; retry same key' } };
        print(help);
    }
    else if (argv.includes('--version'))
        print({ schema_version: 1, version: '0.1.0' });
    else {
        const words: string[] = [];
        const flags: Record<string, string | boolean> = {};
        for (let i = 0; i < argv.length; i++) {
            const token = argv[i]!;
            if (token.startsWith('--')) {
                const key = token.slice(2).replaceAll('-', '_');
                ensure(!Object.hasOwn(flags, key), 'DUPLICATE_FLAG', 'A CLI flag was supplied more than once.');
                if (['json', 'dry_run', 'source_attested', 'synthetic', 'consent', 'include_name', 'reassess'].includes(key))
                    flags[key] = true;
                else {
                    const value = argv[++i];
                    ensure(value !== undefined && !value.startsWith('--'), 'MISSING_ARGUMENT', `Flag ${token} needs a value.`);
                    flags[key] = value;
                }
            }
            else
                words.push(token);
        }
        const command = words.join('.');
        ensure(COMMANDS[command] || Object.hasOwn(extras, command), 'UNKNOWN_COMMAND', 'Unknown command. Use --help.');
        const file = flags.file as string | undefined, out = flags.out as string | undefined, dry = flags.dry_run === true;
        const reserved = ['data_dir', 'file', 'out', 'args_file', 'json', 'dry_run', 'idempotency_key'];
        const a: Record<string, unknown> = flags.args_file ? record(readJson(flags.args_file as string), 'CLI arguments') : {};
        for (const [key, value] of Object.entries(flags)) {
            if (reserved.includes(key))
                continue;
            ensure(!Object.hasOwn(a, key), 'DUPLICATE_ARGUMENT', 'Arguments cannot be silently overridden.');
            a[key] = ['version', 'expected_revision', 'offset', 'limit'].includes(key) ? Number(value) : ['scopes', 'track_ids'].includes(key) ? String(value).split(',').filter(Boolean) : key === 'expires_at' && value === 'null' ? null : value;
        }
        if (command === 'integration.describe') {
            ensure(!file && !out && Object.keys(a).length === 0, 'UNKNOWN_FIELD', 'Interface discovery takes no documents, output path or profile arguments.');
            print({ format: 'nobodyworld.skill-progression.result', schema_version: 1, ok: true, command, result: describeIntegration() });
        }
        else if (command === 'backup.restore' || command === 'backup.validate') {
            ensure(file && out, 'MISSING_ARGUMENT', 'Backup restore/validation requires --file and a new --out directory.');
            ensure(Object.keys(a).length === 0, 'UNKNOWN_FIELD', 'Unsupported backup flag.');
            const result = Storage.restore(readJson(file, 48 * 1024 * 1024), resolve(out), dry || command === 'backup.validate');
            print({ format: 'nobodyworld.skill-progression.result', schema_version: 1, ok: true, command, result });
        }
        else {
            const data = flags.data_dir as string | undefined;
            ensure(data && isAbsolute(data), 'DATA_LOCATION_REQUIRED', 'Use --data-dir with an explicit absolute path.');
            let target = data;
            if (dry && !existsSync(resolve(data, 'progression.sqlite3'))) {
                temporary = mkdtempSync(resolve(tmpdir(), 'skill-progression-preview-'));
                target = temporary;
            }
            store = new Storage(target);
            const app = new Application(store, catalog(parseBoundedJson(readFileSync(resolve(root, 'examples/starter.catalog.json')))));
            let result: unknown;
            if (command === 'backup.export') {
                ensure(Object.keys(a).length === 0, 'UNKNOWN_FIELD', 'Unsupported backup flag.');
                result = dry ? { dry_run: true, contains: 'all-profiles-private', backup_created: false } : store.backup();
            }
            else {
                if (file) {
                    const slot = command.startsWith('catalog.') ? 'catalog' : command === 'issuer.configure' ? 'issuer' : command === 'activity.submit' ? 'activity' : command === 'activity.correct' ? 'replacement' : command.startsWith('mastery.') || command.startsWith('snapshot.') ? 'snapshot' : null;
                    ensure(slot, 'UNSUPPORTED_FILE_ARGUMENT', 'This command does not accept --file.');
                    ensure(!Object.hasOwn(a, slot), 'DUPLICATE_ARGUMENT', 'Document was supplied twice.');
                    a[slot] = readJson(file);
                }
                result = app.execute(command, a, { dryRun: dry, idempotencyKey: flags.idempotency_key as string | undefined });
            }
            if (out) {
                ensure(!dry, 'DRY_RUN_OUTPUT', 'Dry-run does not write exports.');
                result = writeNew(out, JSON.stringify(result, null, 2) + '\n');
            }
            print({ format: 'nobodyworld.skill-progression.result', schema_version: 1, ok: true, command, result });
        }
    }
}
catch (error) {
    const e = publicError(error);
    print({ format: 'nobodyworld.skill-progression.result', schema_version: 1, ok: false, error: e });
    process.stderr.write(`${e.code}: ${e.message}\n`);
    process.exitCode = error instanceof AppError ? error.exitCode : 2;
}
finally {
    store?.close();
    if (temporary)
        rmSync(temporary, { recursive: true, force: false });
}
