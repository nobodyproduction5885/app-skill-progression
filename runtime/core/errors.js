/** Stable domain failures. Messages are safe to expose; raw IO/SQL errors are not. */
export class AppError extends Error {
    code;
    exitCode;
    constructor(code, message, exitCode = 2) {
        super(message);
        this.code = code;
        this.exitCode = exitCode;
        this.name = 'AppError';
    }
}
export function ensure(condition, code, message, exitCode = 2) {
    if (!condition)
        throw new AppError(code, message, exitCode);
}
export function publicError(error) {
    return error instanceof AppError
        ? { code: error.code, message: error.message }
        : { code: 'INTERNAL_ERROR', message: 'The operation failed. No success is implied; inspect local diagnostics.' };
}
