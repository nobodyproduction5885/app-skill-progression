import { createHash } from 'node:crypto';
import { AppError, ensure } from './errors.js';
export const LIMITS = Object.freeze({ jsonBytes: 4 * 1024 * 1024, activityBytes: 1024 * 1024, depth: 16, entries: 1000, evidence: 64, assetBytes: 1024 * 1024, imageDimension: 1024 });
/** Strict JSON, rejecting duplicate keys rather than accepting JSON.parse's last value. */
export function parseBoundedJson(input: string | Uint8Array, maxBytes: number = LIMITS.jsonBytes): unknown {
    const bytes = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
    ensure(bytes.length <= maxBytes, 'INPUT_TOO_LARGE', `Input exceeds ${maxBytes} bytes.`);
    let text: string;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    catch {
        throw new AppError('INVALID_UTF8', 'Input must be valid UTF-8.');
    }
    let p = 0;
    const fail = (message: string): never => { throw new AppError('INVALID_JSON', `${message} At character ${p}.`); };
    const ws = () => { while (p < text.length && /[\t\r\n ]/.test(text[p]!))
        p++; };
    function string(): string {
        const start = p++;
        let escaped = false;
        while (p < text.length) {
            const c = text[p++]!;
            if (escaped) {
                escaped = false;
                continue;
            }
            if (c === '\\') {
                escaped = true;
                continue;
            }
            if (c === '"') {
                let value: unknown;
                try {
                    value = JSON.parse(text.slice(start, p));
                }
                catch {
                    return fail('Invalid JSON string.');
                }
                ensure(typeof value === 'string', 'INVALID_JSON', 'Expected a string.');
                ensure(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value), 'INVALID_UNICODE', 'Unpaired Unicode surrogates are not accepted.');
                return value;
            }
        }
        return fail('Unterminated string.');
    }
    function value(depth: number): unknown {
        ensure(depth <= LIMITS.depth, 'INPUT_TOO_DEEP', 'JSON nesting exceeds the product limit.');
        ws();
        const c = text[p];
        if (c === '"')
            return string();
        if (c === '{') {
            p++;
            ws();
            const result: Record<string, unknown> = {};
            const keys = new Set<string>();
            if (text[p] === '}') {
                p++;
                return result;
            }
            for (;;) {
                ws();
                if (text[p] !== '"')
                    return fail('Expected a property name.');
                const key = string();
                ensure(!keys.has(key), 'DUPLICATE_KEY', 'Duplicate JSON properties are not accepted.');
                ensure(!['__proto__', 'prototype', 'constructor'].includes(key), 'UNSAFE_KEY', 'Unsafe object property.');
                keys.add(key);
                ws();
                if (text[p++] !== ':')
                    return fail('Expected a colon.');
                result[key] = value(depth + 1);
                ws();
                if (text[p] === '}') {
                    p++;
                    return result;
                }
                if (text[p++] !== ',')
                    return fail('Expected a comma.');
            }
        }
        if (c === '[') {
            p++;
            ws();
            const result: unknown[] = [];
            if (text[p] === ']') {
                p++;
                return result;
            }
            for (;;) {
                ensure(result.length < 10000, 'TOO_MANY_ITEMS', 'An array exceeds the hard parser limit.');
                result.push(value(depth + 1));
                ws();
                if (text[p] === ']') {
                    p++;
                    return result;
                }
                if (text[p++] !== ',')
                    return fail('Expected a comma.');
            }
        }
        for (const [token, v] of [['true', true], ['false', false], ['null', null]] as const) {
            if (text.startsWith(token, p)) {
                p += token.length;
                return v;
            }
        }
        const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(p));
        if (number) {
            p += number[0].length;
            const v = Number(number[0]);
            ensure(Number.isFinite(v) && (!Number.isInteger(v) || Number.isSafeInteger(v)), 'INVALID_NUMBER', 'Numbers must be finite and integer values safely representable.');
            return v;
        }
        return fail('Expected a JSON value.');
    }
    const result = value(0);
    ws();
    if (p !== text.length)
        fail('Unexpected trailing content.');
    return result;
}
export function canonical(value: unknown): string {
    if (value === null || typeof value === 'string' || typeof value === 'boolean')
        return JSON.stringify(value);
    if (typeof value === 'number') {
        ensure(Number.isFinite(value), 'INVALID_NUMBER', 'Non-finite number.');
        return JSON.stringify(value);
    }
    if (Array.isArray(value))
        return `[${value.map(canonical).join(',')}]`;
    ensure(typeof value === 'object' && value !== null, 'INVALID_VALUE', 'Unsupported JSON value.');
    return `{${Object.keys(value).sort().filter(k => (value as Record<string, unknown>)[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`).join(',')}}`;
}
export function sha256(value: string | Uint8Array): string { return createHash('sha256').update(value).digest('hex'); }
export function digest(value: unknown): string { return sha256(canonical(value)); }
