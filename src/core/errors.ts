/** Stable domain failures. Messages are safe to expose; raw IO/SQL errors are not. */
export class AppError extends Error {
    constructor(public readonly code: string, message: string, public readonly exitCode = 2) {
        super(message);
        this.name = 'AppError';
    }
}
export function ensure(condition: unknown, code: string, message: string, exitCode = 2): asserts condition {
    if (!condition)
        throw new AppError(code, message, exitCode);
}
export function publicError(error: unknown) {
    return error instanceof AppError
        ? { code: error.code, message: error.message }
        : { code: 'INTERNAL_ERROR', message: 'The operation failed. No success is implied; inspect local diagnostics.' };
}
