/** Stable domain failures. Messages are safe to expose; raw IO/SQL errors are not. */
export declare class AppError extends Error {
    readonly code: string;
    readonly exitCode: number;
    constructor(code: string, message: string, exitCode?: number);
}
export declare function ensure(condition: unknown, code: string, message: string, exitCode?: number): asserts condition;
export declare function publicError(error: unknown): {
    code: string;
    message: string;
};
