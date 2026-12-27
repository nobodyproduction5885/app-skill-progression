import { inflateSync } from 'node:zlib';
import { AppError, ensure } from './errors.js';
import { LIMITS, sha256 } from './json.js';
import type { IconManifest } from './types.js';
import { icon as validateManifest } from './validation.js';
const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++)
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(bytes: Uint8Array) { let c = 0xffffffff; for (const b of bytes)
    c = table[(c ^ b) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** Only bounded, non-interlaced 8-bit RGB/RGBA PNG. No SVG/scripts/remote assets. */
export function validateIcon(m: IconManifest): Buffer {
    validateManifest(m);
    ensure(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(m.data_base64), 'INVALID_BASE64', 'Icon requires canonical base64.');
    const b = Buffer.from(m.data_base64, 'base64');
    ensure(b.length === m.bytes && b.length <= LIMITS.assetBytes && b.toString('base64') === m.data_base64, 'ICON_SIZE', 'Icon bytes/encoding mismatch.');
    ensure(sha256(b) === m.sha256, 'ICON_INTEGRITY', 'Icon digest mismatch.');
    ensure(b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'UNSAFE_ASSET', 'Only PNG raster assets are accepted.');
    let p = 8, ihdr = false, end = false, channels = 0, seenData = false;
    const chunks: Buffer[] = [];
    while (p + 12 <= b.length) {
        const n = b.readUInt32BE(p), t = b.subarray(p + 4, p + 8).toString('ascii');
        ensure(n <= LIMITS.assetBytes && p + n + 12 <= b.length, 'INVALID_PNG', 'PNG chunk is truncated.');
        const data = b.subarray(p + 8, p + 8 + n);
        ensure(crc(b.subarray(p + 4, p + 8 + n)) === b.readUInt32BE(p + 8 + n), 'INVALID_PNG', 'PNG checksum mismatch.');
        if (t === 'IHDR') {
            ensure(!ihdr && p === 8 && n === 13, 'INVALID_PNG', 'Invalid PNG header.');
            ensure(data.readUInt32BE(0) === m.width && data.readUInt32BE(4) === m.height && m.width <= 1024 && m.height <= 1024, 'ICON_DIMENSIONS', 'Image dimensions mismatch.');
            ensure(data[8] === 8 && (data[9] === 2 || data[9] === 6) && data[10] === 0 && data[11] === 0 && data[12] === 0, 'UNSUPPORTED_PNG', 'Use non-interlaced 8-bit RGB or RGBA PNG.');
            channels = data[9] === 6 ? 4 : 3;
            ihdr = true;
        }
        else if (t === 'IDAT') {
            ensure(ihdr && !end, 'INVALID_PNG', 'Data before header or after end.');
            chunks.push(data);
            seenData = true;
        }
        else if (t === 'IEND') {
            ensure(ihdr && seenData && n === 0 && !end, 'INVALID_PNG', 'Invalid image end.');
            end = true;
        }
        else
            ensure(['sRGB', 'gAMA', 'cHRM', 'pHYs'].includes(t) && !end, 'UNSAFE_ASSET', 'PNG ancillary text, embedded profiles or executable/unknown chunks are refused.');
        p += n + 12;
        if (end)
            break;
    }
    ensure(end && p === b.length, 'INVALID_PNG', 'PNG has missing end or trailing data.');
    const expected = (m.width * channels + 1) * m.height;
    let raw: Buffer;
    try {
        raw = inflateSync(Buffer.concat(chunks), { maxOutputLength: expected });
    }
    catch {
        throw new AppError('INVALID_PNG', 'Invalid bounded PNG compression.');
    }
    ensure(raw.length === expected, 'INVALID_PNG', 'Decoded image size mismatch.');
    for (let y = 0; y < m.height; y++)
        ensure(raw[y * (m.width * channels + 1)]! <= 4, 'INVALID_PNG', 'Invalid PNG scanline filter.');
    return b;
}
