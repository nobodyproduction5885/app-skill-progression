export class ApiError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
const key = 'skill-progression.session.v1';
const fragment = new URLSearchParams(location.hash.slice(1));
const fromLink = fragment.get('session');
if (fromLink && /^[a-f0-9]{64}$/.test(fromLink)) {
    sessionStorage.setItem(key, fromLink);
    history.replaceState(null, '', location.pathname + location.search);
}
export function setSession(value) {
    if (!/^[a-f0-9]{64}$/.test(value))
        throw new Error('Enter the 64-character session token from this server.');
    sessionStorage.setItem(key, value);
}
export async function request(path, body, raw = false) {
    const token = sessionStorage.getItem(key);
    if (!token)
        throw new ApiError('UNAUTHORIZED', 'Open the private session URL printed in the terminal that started this app.');
    const response = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-SP-Session': token }, body: raw ? String(body) : JSON.stringify(body) });
    const data = await response.json();
    if (!data.ok || data.schema_version !== 1)
        throw new ApiError(data.error?.code ?? 'REQUEST_FAILED', data.error?.message ?? 'The server did not return a supported successful response.');
    return data.result;
}
export async function command(name, args = {}, options = {}) {
    const result = await request('/api/command', { schema_version: 1, command: name, args, options });
    return result && typeof result === 'object' && 'operation_key' in result && 'value' in result ? result.value : result;
}
export function download(name, data) { const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export async function readFile(file, max = 4 * 1024 * 1024) {
    if (file.size > max)
        throw new Error(`File exceeds ${Math.round(max / 1024 / 1024)} MiB. Use a smaller, explicitly scoped file.`);
    return await file.text();
}
export function explain(error) { return error instanceof ApiError ? `${error.code}: ${error.message}` : error instanceof Error ? error.message : 'The operation failed. No success is implied.'; }
/** Keep import text intact until the server's duplicate-key-rejecting parser sees it. */
export async function rawCommand(name, argsText, options = {}) {
    const envelope = `{"schema_version":1,"command":${JSON.stringify(name)},"args":${argsText},"options":${JSON.stringify(options)}}`;
    const result = await request('/api/command', envelope, true);
    return result && typeof result === 'object' && 'operation_key' in result && 'value' in result ? result.value : result;
}
