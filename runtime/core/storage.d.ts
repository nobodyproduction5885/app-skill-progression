import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
export declare const APPLICATION_ID = 1397772871;
export declare const SCHEMA_VERSION = 1;
export type Row = Record<string, unknown>;
export declare function ordinaryPath(path: string, allowMissing?: boolean): string;
export declare class Storage {
    readonly now: () => string;
    readonly db: DatabaseSync;
    readonly root: string;
    readonly file: string;
    constructor(root: string, now?: () => string);
    one<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined;
    all<T = Row>(sql: string, ...params: SQLInputValue[]): T[];
    run(sql: string, ...params: SQLInputValue[]): import("node:sqlite").StatementResultingChanges;
    transaction<T>(fn: () => T, dryRun?: boolean): T;
    readTransaction<T>(fn: () => T): T;
    revision(): number;
    asOf(): string;
    touch(): void;
    audit(kind: string, detail: unknown, profile?: string): void;
    close(): void;
    backup(): {
        format: string;
        schema_version: number;
        database_schema: number;
        sha256: string;
        bytes: number;
        created_at: string;
        contains: "all-profiles-private";
        database_base64: string;
    };
    static restore(input: unknown, target: string, dryRun?: boolean): {
        status: string;
        container_integrity: string;
        database_validation: string;
        reason: string;
        bytes: number;
        profiles?: undefined;
        state_revision?: undefined;
        activation?: undefined;
        data_dir?: undefined;
    } | {
        status: string;
        profiles: number;
        state_revision: number;
        activation: string;
        data_dir: string;
        container_integrity?: undefined;
        database_validation?: undefined;
        reason?: undefined;
        bytes?: undefined;
    };
}
