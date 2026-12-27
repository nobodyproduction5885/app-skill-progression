export class ApiError extends Error {
    constructor(readonly code: string, message: string) { super(message); }
}
const key = 'skill-progression.session.v1';
const fragment = new URLSearchParams(location.hash.slice(1));
const fromLink = fragment.get('session');
if (fromLink && /^[a-f0-9]{64}$/.test(fromLink)) {
    sessionStorage.setItem(key, fromLink);
    history.replaceState(null, '', location.pathname + location.search);
}
export function setSession(value: string) { if (!/^[a-f0-9]{64}$/.test(value))
    throw new Error('Enter the 64-character session token from this server.'); sessionStorage.setItem(key, value); }
export async function request<T>(path: string, body: unknown, raw = false): Promise<T> {
    const token = sessionStorage.getItem(key);
    if (!token)
        throw new ApiError('UNAUTHORIZED', 'Open the private session URL printed in the terminal that started this app.');
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-SP-Session': token }, body: raw ? String(body) : JSON.stringify(body) });
    const data = await response.json() as {
        ok: boolean;
        schema_version: number;
        result: T;
        error?: {
            code: string;
            message: string;
        };
    };
    if (!data.ok || data.schema_version !== 1)
        throw new ApiError(data.error?.code ?? 'REQUEST_FAILED', data.error?.message ?? 'The server did not return a supported successful response.');
    return data.result;
}
export async function command<T = unknown>(name: string, args: Record<string, unknown> = {}, options: Record<string, unknown> = {}): Promise<T> {
    const result = await request<T | {
        value: T;
        operation_key: string;
    }>('/api/command', { schema_version: 1, command: name, args, options });
    return result && typeof result === 'object' && 'operation_key' in result && 'value' in result ? (result as {
        value: T;
    }).value : result as T;
}
export function download(name: string, data: unknown) { const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export async function readFile(file: File, max = 4 * 1024 * 1024) { if (file.size > max)
    throw new Error(`File exceeds ${Math.round(max / 1024 / 1024)} MiB. Use a smaller, explicitly scoped file.`); return await file.text(); }
export function explain(error: unknown) { return error instanceof ApiError ? `${error.code}: ${error.message}` : error instanceof Error ? error.message : 'The operation failed. No success is implied.'; }
/** Keep import text intact until the server's duplicate-key-rejecting parser sees it. */
export async function rawCommand<T = unknown>(name: string, argsText: string, options: Record<string, unknown> = {}): Promise<T> {
    const envelope = `{"schema_version":1,"command":${JSON.stringify(name)},"args":${argsText},"options":${JSON.stringify(options)}}`;
    const result = await request<T | {
        value: T;
        operation_key: string;
    }>('/api/command', envelope, true);
    return result && typeof result === 'object' && 'operation_key' in result && 'value' in result ? (result as {
        value: T;
    }).value : result as T;
}
