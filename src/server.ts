import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, existsSync, lstatSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Application } from './core/application.js';
import { Storage } from './core/storage.js';
import { AppError, ensure, publicError } from './core/errors.js';
import { parseBoundedJson } from './core/json.js';
import { catalog, record, keys, bool, text } from './core/validation.js';
export interface ServerOptions {
    dataDir: string;
    port?: number;
    root?: string;
    token?: string;
    runId?: string;
}
function equal(a: string, b: string) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }
async function body(req: IncomingMessage, max: number) { const chunks: Buffer[] = []; let n = 0; for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    n += b.length;
    ensure(n <= max, 'INPUT_TOO_LARGE', 'Request body exceeds the product limit.');
    chunks.push(b);
} return parseBoundedJson(Buffer.concat(chunks), max); }
export async function startServer(options: ServerOptions) {
    const root = options.root ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const token = options.token ?? randomBytes(32).toString('hex');
    ensure(/^[a-f0-9]{64}$/.test(token), 'INVALID_SESSION', 'Session token must contain 32 random bytes.');
    const store = new Storage(options.dataDir), app = new Application(store, catalog(parseBoundedJson(readFileSync(join(root, 'examples/starter.catalog.json')))));
    let authority = '', origin = '', closed = false;
    const send = (res: ServerResponse, status: number, data: unknown) => { const bytes = Buffer.from(JSON.stringify(data)); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': bytes.length, 'Cache-Control': 'no-store' }); res.end(bytes); };
    function authenticate(req: IncomingMessage) { const supplied = req.headers['x-sp-session']; ensure(typeof supplied === 'string' && equal(supplied, token), 'UNAUTHORIZED', 'Open the local session URL printed by this server.', 3); }
    const server = createServer(async (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
        res.setHeader('X-Frame-Options', 'DENY');
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
        res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");
        try {
            ensure(req.headers.host === authority, 'INVALID_HOST', 'Only this exact loopback host is accepted.', 3);
            ensure(!req.headers.origin || req.headers.origin === origin, 'INVALID_ORIGIN', 'Cross-origin requests are refused.', 3);
            ensure(!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] !== 'cross-site', 'INVALID_ORIGIN', 'Cross-site requests are refused.', 3);
            const url = new URL(req.url ?? '/', origin), path = url.pathname;
            if (path === '/health' && req.method === 'GET') {
                send(res, 200, { ok: true, application: 'app-skill-progression', version: '0.1.0', run_id: options.runId ?? null });
                return;
            }
            if (path.startsWith('/api/')) {
                ensure(req.method === 'POST', 'METHOD_NOT_ALLOWED', 'API operations use POST.');
                authenticate(req);
                ensure((req.headers['content-type'] ?? '').split(';')[0] === 'application/json', 'CONTENT_TYPE', 'Use application/json.');
                if (path === '/api/session') {
                    await body(req, 1024);
                    res.setHeader('Set-Cookie', `sp_session=${token}; HttpOnly; SameSite=Strict; Path=/`);
                    send(res, 200, { schema_version: 1, ok: true, result: { connected: true } });
                    return;
                }
                const input = await body(req, path === '/api/restore' ? 48 * 1024 * 1024 : 4 * 1024 * 1024);
                if (path === '/api/command') {
                    const envelope = record(input);
                    keys(envelope, ['schema_version', 'command', 'args'], ['options']);
                    ensure(envelope.schema_version === 1, 'UNSUPPORTED_VERSION', 'Unsupported command envelope.');
                    const command = text(envelope.command, 'command', 80);
                    const opts = envelope.options === undefined ? {} : record(envelope.options);
                    keys(opts, [], ['dry_run', 'idempotency_key']);
                    if (opts.dry_run !== undefined)
                        bool(opts.dry_run, 'dry_run');
                    if (opts.idempotency_key !== undefined)
                        text(opts.idempotency_key, 'idempotency_key', 256);
                    const result = app.execute(command, envelope.args, { dryRun: opts.dry_run as boolean | undefined, idempotencyKey: opts.idempotency_key as string | undefined });
                    send(res, 200, { format: 'nobodyworld.skill-progression.result', schema_version: 1, ok: true, command, result });
                    return;
                }
                if (path === '/api/backup') {
                    const a = record(input);
                    keys(a, ['confirm_all_profiles']);
                    ensure(a.confirm_all_profiles === true, 'CONSENT_REQUIRED', 'Confirm that this backup contains every local profile.', 3);
                    send(res, 200, { schema_version: 1, ok: true, result: store.backup() });
                    return;
                }
                if (path === '/api/restore') {
                    const a = record(input);
                    keys(a, ['backup', 'target', 'dry_run']);
                    const result = Storage.restore(a.backup, text(a.target, 'target', 4096), bool(a.dry_run, 'dry_run'));
                    send(res, 200, { schema_version: 1, ok: true, result });
                    return;
                }
                if (path === '/api/shutdown') {
                    const a = record(input);
                    keys(a, ['confirm']);
                    ensure(a.confirm === true, 'CONSENT_REQUIRED', 'Explicit shutdown confirmation required.', 3);
                    send(res, 200, { schema_version: 1, ok: true, result: { stopping: true } });
                    setImmediate(() => void close());
                    return;
                }
                throw new AppError('NOT_FOUND', 'Unknown API route.');
            }
            ensure(req.method === 'GET' || req.method === 'HEAD', 'METHOD_NOT_ALLOWED', 'Static resources use GET or HEAD.');
            let file: string | undefined, mime = '';
            if (path === '/') {
                file = join(root, 'web/index.html');
                mime = 'text/html; charset=utf-8';
            }
            else if (path === '/style.css') {
                file = join(root, 'web/style.css');
                mime = 'text/css; charset=utf-8';
            }
            else if (/^\/ui\/[A-Za-z0-9_-]+\.js$/.test(path)) {
                file = join(root, 'runtime', path.slice(1));
                mime = 'text/javascript; charset=utf-8';
            }
            else if (/^\/vendor\/[A-Za-z0-9._-]+\.js$/.test(path)) {
                file = join(root, 'web', path.slice(1));
                mime = 'text/javascript; charset=utf-8';
            }
            else if (/^\/assets\/[a-z-]+\.png$/.test(path)) {
                file = join(root, 'web', path.slice(1));
                mime = 'image/png';
            }
            ensure(file && existsSync(file) && lstatSync(file).isFile() && !lstatSync(file).isSymbolicLink(), 'NOT_FOUND', 'Resource not found.');
            const bytes = readFileSync(file);
            res.writeHead(200, { 'Content-Type': mime, 'Content-Length': bytes.length, 'Cache-Control': 'no-store' });
            res.end(req.method === 'HEAD' ? undefined : bytes);
        }
        catch (error) {
            const e = publicError(error);
            const status = e.code === 'UNAUTHORIZED' || e.code === 'INVALID_ORIGIN' || e.code === 'INVALID_HOST' ? 403 : e.code === 'NOT_FOUND' ? 404 : e.code === 'INPUT_TOO_LARGE' ? 413 : 400;
            if (!res.headersSent)
                send(res, status, { format: 'nobodyworld.skill-progression.result', schema_version: 1, ok: false, error: e });
            else
                res.end();
            if (!(error instanceof AppError))
                process.stderr.write('Skill Progression: internal request failure; no success inferred.\n');
        }
    });
    server.requestTimeout = 15000;
    server.headersTimeout = 10000;
    server.maxHeadersCount = 40;
    async function close() { if (closed)
        return; closed = true; await new Promise<void>((done) => { server.close(() => done()); server.closeIdleConnections(); }); store.close(); }
    try {
        await new Promise<void>((yes, no) => { server.once('error', no); server.listen(options.port ?? 43127, '127.0.0.1', () => { server.removeListener('error', no); yes(); }); });
    }
    catch (e) {
        store.close();
        throw new AppError('LISTEN_FAILED', 'The selected loopback port is unavailable. Nothing was stopped or replaced.', 5);
    }
    const address = server.address();
    ensure(address && typeof address !== 'string', 'LISTEN_FAILED', 'No loopback listener.');
    authority = `127.0.0.1:${address.port}`;
    origin = `http://${authority}`;
    return { server, app, token, url: `${origin}/#session=${token}`, origin, close };
}
