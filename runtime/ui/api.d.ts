export declare class ApiError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function setSession(value: string): void;
export declare function request<T>(path: string, body: unknown, raw?: boolean): Promise<T>;
export declare function command<T = unknown>(name: string, args?: Record<string, unknown>, options?: Record<string, unknown>): Promise<T>;
export declare function download(name: string, data: unknown): void;
export declare function readFile(file: File, max?: number): Promise<string>;
export declare function explain(error: unknown): string;
/** Keep import text intact until the server's duplicate-key-rejecting parser sees it. */
export declare function rawCommand<T = unknown>(name: string, argsText: string, options?: Record<string, unknown>): Promise<T>;
