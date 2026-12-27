export declare function readBounded(path: string, max?: number): Buffer;
export declare function readJson(path: string, max?: number): unknown;
export declare function writeNew(path: string, data: Buffer | string): {
    written: boolean;
    bytes: number;
    sha256: string;
};
