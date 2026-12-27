import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AppError, ensure } from './errors.js';
import { canonical, digest, parseBoundedJson, sha256 } from './json.js';
export const APPLICATION_ID = 0x53505247;
export const SCHEMA_VERSION = 1;
const SQL = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE profiles (id TEXT PRIMARY KEY, label TEXT NOT NULL, synthetic INTEGER NOT NULL CHECK(synthetic IN(0,1)), created_at TEXT NOT NULL);
CREATE TABLE bindings (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), authority TEXT NOT NULL, external_id TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN('active','replaced')), reason TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE UNIQUE INDEX binding_identity ON bindings(authority,external_id) WHERE state='active';
CREATE UNIQUE INDEX binding_profile_authority ON bindings(profile_id,authority) WHERE state='active';
CREATE TABLE issuers (id TEXT PRIMARY KEY, body TEXT NOT NULL, revision INTEGER NOT NULL);
CREATE TABLE catalogs (id TEXT PRIMARY KEY, issuer_id TEXT NOT NULL, revision INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(issuer_id,revision));
CREATE TABLE definitions (id TEXT NOT NULL, version INTEGER NOT NULL, issuer_id TEXT NOT NULL, body TEXT NOT NULL, digest TEXT NOT NULL, admitted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(id,version));
CREATE TABLE icons (id TEXT NOT NULL, version INTEGER NOT NULL, sha256 TEXT NOT NULL, manifest TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(id,version));
CREATE TABLE definition_icons (definition_id TEXT NOT NULL, definition_version INTEGER NOT NULL, icon_id TEXT NOT NULL, icon_version INTEGER NOT NULL, PRIMARY KEY(definition_id,definition_version));
CREATE TABLE activities (key TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), revision INTEGER NOT NULL, digest TEXT NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, effective_review TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE activity_revisions (activity_key TEXT NOT NULL REFERENCES activities(key), revision INTEGER NOT NULL, body TEXT NOT NULL, digest TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(activity_key,revision));
CREATE TABLE deliveries (id TEXT PRIMARY KEY, delivery_key TEXT NOT NULL UNIQUE, profile_id TEXT NOT NULL REFERENCES profiles(id), activity_key TEXT NOT NULL REFERENCES activities(key), payload_digest TEXT NOT NULL, outcome TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX delivery_subject ON deliveries(profile_id,created_at,id);
CREATE TABLE reviews (id TEXT PRIMARY KEY, activity_key TEXT NOT NULL REFERENCES activities(key), revision INTEGER NOT NULL, decision TEXT NOT NULL, review_kind TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE slots (key TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), activity_key TEXT NOT NULL REFERENCES activities(key), rule_id TEXT NOT NULL, active_effect TEXT, UNIQUE(profile_id,activity_key,rule_id));
CREATE TABLE effects (id TEXT PRIMARY KEY, slot_key TEXT NOT NULL REFERENCES slots(key), profile_id TEXT NOT NULL REFERENCES profiles(id), activity_key TEXT NOT NULL REFERENCES activities(key), rule_id TEXT NOT NULL, rule_version INTEGER NOT NULL, source_revision INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN('grant','reversal')), points INTEGER NOT NULL, track_id TEXT NOT NULL, track_version INTEGER NOT NULL, reverses TEXT UNIQUE REFERENCES effects(id), reason TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX effect_subject ON effects(profile_id,created_at,id);
CREATE TABLE effect_dependencies (effect_id TEXT NOT NULL REFERENCES effects(id), prerequisite_id TEXT NOT NULL REFERENCES effects(id), PRIMARY KEY(effect_id,prerequisite_id));
CREATE TABLE track_pins (profile_id TEXT NOT NULL REFERENCES profiles(id), track_id TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(profile_id,track_id));
CREATE TABLE corrections (id TEXT PRIMARY KEY, activity_key TEXT NOT NULL REFERENCES activities(key), from_revision INTEGER NOT NULL, to_revision INTEGER NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE shares (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), body TEXT NOT NULL, revoked_at TEXT);
CREATE TABLE mastery_snapshots (id TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), subject_id TEXT NOT NULL, body TEXT NOT NULL, observed_at TEXT NOT NULL, source_revision TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE received_snapshots (id TEXT PRIMARY KEY, body TEXT NOT NULL, imported_at TEXT NOT NULL);
CREATE TABLE operations (key TEXT PRIMARY KEY, digest TEXT NOT NULL, result TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, profile_id TEXT, kind TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL);
`;
export type Row = Record<string, unknown>;
export function ordinaryPath(path: string, allowMissing = true): string {
    ensure(isAbsolute(path), 'ABSOLUTE_PATH_REQUIRED', 'Use an explicit absolute data/output location.');
    const full = resolve(path);
    let p = full;
    for (;;) {
        if (existsSync(p))
            ensure(!lstatSync(p).isSymbolicLink(), 'UNSAFE_PATH', 'Symbolic-link/reparse targets are not accepted.');
        else
            ensure(allowMissing, 'PATH_NOT_FOUND', 'Required path is missing.');
        const parent = dirname(p);
        if (parent === p)
            break;
        p = parent;
    }
    return full;
}
function schemaFingerprint(db: DatabaseSync): string {
    return digest(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
}
let expectedFingerprint: string | undefined;
function expectedSchema(): string {
    if (!expectedFingerprint) {
        const d = new DatabaseSync(':memory:');
        d.exec(SQL);
        expectedFingerprint = schemaFingerprint(d);
        d.close();
    }
    return expectedFingerprint;
}
export class Storage {
    readonly db: DatabaseSync;
    readonly root: string;
    readonly file: string;
    constructor(root: string, readonly now: () => string = () => new Date().toISOString()) {
        this.root = ordinaryPath(root);
        this.file = join(this.root, 'progression.sqlite3');
        ordinaryPath(this.file);
        if (existsSync(this.file)) {
            ensure(lstatSync(this.file).isFile(), 'UNSAFE_PATH', 'Data file is not an ordinary file.');
            const check = new DatabaseSync(this.file, { readOnly: true });
            try {
                const version = Number(check.prepare('PRAGMA user_version').get()?.user_version);
                ensure(version === SCHEMA_VERSION, 'UNSUPPORTED_DATABASE_SCHEMA', 'Database schema is unsupported; no migration or downgrade was attempted.', 4);
                ensure(check.prepare('PRAGMA application_id').get()?.application_id === APPLICATION_ID, 'WRONG_DATABASE', 'This is not a Skill Progression database.', 4);
                ensure(schemaFingerprint(check) === expectedSchema(), 'DATABASE_SCHEMA_MISMATCH', 'Database schema differs from the application-owned contract.', 4);
            }
            finally {
                check.close();
            }
        }
        else {
            mkdirSync(this.root, { recursive: true, mode: 0o700 });
            ordinaryPath(this.root, false);
        }
        this.db = new DatabaseSync(this.file);
        this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
        if (this.db.prepare('PRAGMA user_version').get()?.user_version === 0) {
            this.db.exec('BEGIN IMMEDIATE;');
            try {
                this.db.exec(SQL);
                this.db.exec(`PRAGMA application_id=${APPLICATION_ID}; PRAGMA user_version=${SCHEMA_VERSION};`);
                this.db.prepare('INSERT INTO meta VALUES(?,?)').run('revision', '0');
                this.db.prepare('INSERT INTO meta VALUES(?,?)').run('updated_at', this.now());
                this.db.exec('COMMIT;');
            }
            catch (e) {
                this.db.exec('ROLLBACK;');
                this.db.close();
                throw e;
            }
        }
        this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
    }
    one<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined { return this.db.prepare(sql).get(...params) as T | undefined; }
    all<T = Row>(sql: string, ...params: SQLInputValue[]): T[] { return this.db.prepare(sql).all(...params) as T[]; }
    run(sql: string, ...params: SQLInputValue[]) { return this.db.prepare(sql).run(...params); }
    transaction<T>(fn: () => T, dryRun = false): T {
        try {
            this.db.exec('BEGIN IMMEDIATE;');
        }
        catch {
            throw new AppError('STORE_BUSY', 'The store is in use. Retry the same idempotency key after the other operation finishes.', 5);
        }
        try {
            const value = fn();
            this.db.exec(dryRun ? 'ROLLBACK;' : 'COMMIT;');
            return value;
        }
        catch (e) {
            this.db.exec('ROLLBACK;');
            throw e;
        }
    }
    readTransaction<T>(fn: () => T): T { this.db.exec('BEGIN;'); try {
        const v = fn();
        this.db.exec('COMMIT;');
        return v;
    }
    catch (e) {
        this.db.exec('ROLLBACK;');
        throw e;
    } }
    revision() { return Number(this.one<{
        value: string;
    }>('SELECT value FROM meta WHERE key=?', 'revision')!.value); }
    asOf() { return this.one<{
        value: string;
    }>('SELECT value FROM meta WHERE key=?', 'updated_at')!.value; }
    touch() { this.run('UPDATE meta SET value=? WHERE key=?', String(this.revision() + 1), 'revision'); this.run('UPDATE meta SET value=? WHERE key=?', this.now(), 'updated_at'); }
    audit(kind: string, detail: unknown, profile?: string) { this.run('INSERT INTO audit(profile_id,kind,detail,created_at) VALUES(?,?,?,?)', profile ?? null, kind, canonical(detail), this.now()); }
    close() { this.db.close(); }
    backup() {
        const tmp = join(this.root, `.backup-${randomUUID()}.sqlite3`);
        ensure(!existsSync(tmp), 'OUTPUT_EXISTS', 'Backup temporary destination already exists.');
        try {
            this.db.prepare('VACUUM INTO ?').run(tmp);
            const bytes = readFileSync(tmp);
            ensure(bytes.length <= 32 * 1024 * 1024, 'BACKUP_TOO_LARGE', 'Backup exceeds this edition’s 32 MiB limit; use owner-controlled offline SQLite backup instead.');
            return { format: 'nobodyworld.skill-progression.backup', schema_version: 1, database_schema: SCHEMA_VERSION, sha256: sha256(bytes), bytes: bytes.length, created_at: this.now(), contains: 'all-profiles-private' as const, database_base64: bytes.toString('base64') };
        }
        finally {
            if (existsSync(tmp))
                rmSync(tmp);
        }
    }
    static restore(input: unknown, target: string, dryRun = false) {
        ensure(typeof input === 'object' && input !== null && !Array.isArray(input), 'INVALID_BACKUP', 'Invalid backup envelope.');
        const b = input as Record<string, unknown>;
        ensure(Object.keys(b).every(x => ['format', 'schema_version', 'database_schema', 'sha256', 'bytes', 'created_at', 'contains', 'database_base64'].includes(x)), 'INVALID_BACKUP', 'Unsupported backup field.');
        ensure(b.format === 'nobodyworld.skill-progression.backup' && b.schema_version === 1 && b.database_schema === SCHEMA_VERSION && b.contains === 'all-profiles-private', 'INVALID_BACKUP', 'Unsupported backup format/schema.');
        ensure(typeof b.database_base64 === 'string' && b.database_base64.length <= Math.ceil(32 * 1024 * 1024 / 3) * 4, 'INVALID_BACKUP', 'Backup payload exceeds its limit.');
        const bytes = Buffer.from(b.database_base64, 'base64');
        ensure(bytes.length === b.bytes && bytes.length <= 32 * 1024 * 1024 && bytes.toString('base64') === b.database_base64 && sha256(bytes) === b.sha256, 'BACKUP_INTEGRITY', 'Backup bytes/digest do not match.');
        ensure(bytes.subarray(0, 16).equals(Buffer.from('SQLite format 3\0')), 'INVALID_BACKUP', 'Expected a SQLite database.');
        const out = ordinaryPath(target);
        ensure(!existsSync(out), 'OUTPUT_EXISTS', 'Restore only targets a new directory. Existing data is never overwritten.');
        if (dryRun)
            return { status: 'preview', container_integrity: 'PASS', database_validation: 'NOT_RUN', reason: 'Full SQLite validation runs only in a newly reserved restore directory.', bytes: bytes.length };
        mkdirSync(out, { recursive: false, mode: 0o700 });
        const file = join(out, 'progression.sqlite3');
        writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
        // Failure preserves this isolated target for inspection; it never becomes the active store.
        const s = new Storage(out);
        try {
            ensure(s.one('PRAGMA integrity_check')?.integrity_check === 'ok', 'BACKUP_DATABASE_INVALID', 'SQLite integrity check failed.');
            ensure(s.all('PRAGMA foreign_key_check').length === 0, 'BACKUP_DATABASE_INVALID', 'Foreign-key check failed.');
            return { status: 'restored', profiles: Number(s.one('SELECT COUNT(*) n FROM profiles')?.n), state_revision: s.revision(), activation: 'not-automatic', data_dir: realpathSync(out) };
        }
        finally {
            s.close();
        }
    }
}
