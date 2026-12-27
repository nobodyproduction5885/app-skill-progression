import { Storage } from './storage.js';
import { Identity } from './identity.js';
export declare const MASTERY: Readonly<{
    source: "unavailable";
    accepted: "unavailable";
    qualification: "https://example.invalid/demo";
}>;
export declare function validateMastery(input: unknown): Record<string, unknown>;
export declare class Mastery {
    readonly s: Storage;
    readonly ids: Identity;
    constructor(s: Storage, ids: Identity);
    import(profile: string, input: unknown, observedAt: string, sourceRevision: string, consent: boolean): {
        id: string;
        duplicate: boolean;
        mode: string;
        assessment_authority: string;
        warning: string;
    };
    latest(profile: string): {
        body: Record<string, unknown>;
        mapping_current: boolean;
        freshness: string;
        runtime_qualification: string;
        id: string;
        observed_at: string;
        source_revision: string;
        subject_id: string;
    } | null;
    request(profile: string): {
        format: string;
        schema_version: number;
        operation: string;
        authority: string;
        tool: string;
        arguments: {
            subject_id: unknown;
            include_evidence_refs: boolean;
        };
        execution_authorized: boolean;
        scope: string;
        qualification: Readonly<{
            source: "unavailable";
            accepted: "unavailable";
            qualification: "https://example.invalid/demo";
        }>;
        write_policy: string;
    };
}
