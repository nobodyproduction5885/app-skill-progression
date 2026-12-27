import type { Activity, Catalog, Definition, IconManifest, Snapshot } from './types.js';
export declare function record(v: unknown, name?: string): Record<string, unknown>;
export declare function keys(v: Record<string, unknown>, required: string[], optional?: string[]): void;
export declare function text(v: unknown, name: string, max?: number, empty?: boolean): string;
export declare function id(v: unknown, name?: string): string;
export declare function integer(v: unknown, name: string, min?: number, max?: number): number;
export declare function bool(v: unknown, name: string): boolean;
export declare function choice<const T extends string>(v: unknown, values: readonly T[], name: string): T;
export declare function array(v: unknown, name: string, max?: number): unknown[];
export declare function stringArray(v: unknown, name: string, max?: number): string[];
export declare function timestamp(v: unknown, name: string): string;
export declare function ref(v: unknown): {
    authority: string;
    id: string;
};
export declare function hash(v: unknown): string;
export declare function facts(v: unknown): Record<string, string | number | boolean>;
export declare function icon(v: unknown): IconManifest;
export declare function definition(v: unknown, issuer: string): Definition;
export declare function catalog(v: unknown): Catalog;
export declare function activity(v: unknown): Activity;
/** Snapshot integrity is a content check, not issuer authentication. */
export declare function snapshot(v: unknown): Snapshot;
