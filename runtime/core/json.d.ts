export declare const LIMITS: Readonly<{
    jsonBytes: number;
    activityBytes: number;
    depth: 16;
    entries: 1000;
    evidence: 64;
    assetBytes: number;
    imageDimension: 1024;
}>;
/** Strict JSON, rejecting duplicate keys rather than accepting JSON.parse's last value. */
export declare function parseBoundedJson(input: string | Uint8Array, maxBytes?: number): unknown;
export declare function canonical(value: unknown): string;
export declare function sha256(value: string | Uint8Array): string;
export declare function digest(value: unknown): string;
