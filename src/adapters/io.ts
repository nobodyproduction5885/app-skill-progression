import { closeSync, constants, existsSync, fstatSync, fsyncSync, openSync, readSync, writeSync } from 'node:fs';
import { resolve } from 'node:path';
import { ordinaryPath } from '../core/storage.js';
import { ensure } from '../core/errors.js';
import { parseBoundedJson, LIMITS, sha256 } from '../core/json.js';
export function readBounded(path: string, max = LIMITS.jsonBytes as number): Buffer {
    const filename = path === '-' ? null : ordinaryPath(resolve(path), false);
    const fd = filename === null ? 0 : openSync(filename, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
        if (filename !== null) {
            const stat = fstatSync(fd);
            ensure(stat.isFile() && stat.size <= max, 'INPUT_TOO_LARGE', 'Choose an ordinary file within the input limit.');
        }
        const parts: Buffer[] = [];
        let total = 0;
        for (;;) {
            const chunk = Buffer.alloc(Math.min(65536, max + 1 - total));
            const n = readSync(fd, chunk, 0, chunk.length, null);
            if (!n)
                break;
            total += n;
            ensure(total <= max, 'INPUT_TOO_LARGE', 'Input exceeds the product limit.');
            parts.push(chunk.subarray(0, n));
        }
        return Buffer.concat(parts);
    }
    finally {
        if (filename !== null)
            closeSync(fd);
    }
}
export function readJson(path: string, max = LIMITS.jsonBytes as number) { return parseBoundedJson(readBounded(path, max), max); }
export function writeNew(path: string, data: Buffer | string) { const filename = ordinaryPath(resolve(path)); ensure(!existsSync(filename), 'OUTPUT_EXISTS', 'Output already exists; no overwrite was performed.', 4); const bytes = typeof data === 'string' ? Buffer.from(data) : data; const fd = openSync(filename, 'wx', 0o600); try {
    let p = 0;
    while (p < bytes.length)
        p += writeSync(fd, bytes, p, bytes.length - p);
    fsyncSync(fd);
}
finally {
    closeSync(fd);
} return { written: true, bytes: bytes.length, sha256: sha256(bytes) }; }
