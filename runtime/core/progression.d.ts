import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { Catalogs } from './catalogs.js';
import type { Activity, Evaluation, Grant, ReviewState } from './types.js';
interface ActivityRow {
    key: string;
    profile_id: string;
    revision: number;
    digest: string;
    state: string;
    body: string;
    effective_review: ReviewState;
    created_at: string;
    updated_at: string;
}
export declare function activityKey(profile: string, a: Activity): string;
export declare class Progression {
    readonly s: Storage;
    readonly ids: Identity;
    readonly catalogs: Catalogs;
    constructor(s: Storage, ids: Identity, catalogs: Catalogs);
    row(profile: string, key: string): ActivityRow;
    get(profile: string, key: string): {
        body: Activity;
        deliveries: import("./storage.js").Row[];
        revisions: import("./storage.js").Row[];
        reviews: import("./storage.js").Row[];
        corrections: import("./storage.js").Row[];
        effects: Grant[];
        key: string;
        profile_id: string;
        revision: number;
        digest: string;
        state: string;
        effective_review: ReviewState;
        created_at: string;
        updated_at: string;
    };
    list(profile: string, offset?: number, limit?: number, expectedRevision?: number): {
        items: {
            body: Activity;
            key: string;
            profile_id: string;
            revision: number;
            digest: string;
            state: string;
            effective_review: ReviewState;
            created_at: string;
            updated_at: string;
        }[];
        total: number;
        offset: number;
        next_offset: number | null;
        state_revision: number;
    };
    private policyAccepts;
    submit(profile: string, input: unknown, sourceAttested?: boolean): {
        receipt_id: string;
        activity_key: string;
        outcome: string;
        original_outcome: string;
        current_state: string;
        effects_added: number;
        effective_review?: undefined;
        evaluation?: undefined;
        reason?: undefined;
    } | {
        receipt_id: string;
        activity_key: string;
        outcome: string;
        current_state: string;
        effects_added: number;
        original_outcome?: undefined;
        effective_review?: undefined;
        evaluation?: undefined;
        reason?: undefined;
    } | {
        receipt_id: string;
        activity_key: string;
        outcome: string;
        effective_review: ReviewState;
        evaluation: {
            evaluation: Evaluation;
            effect: null;
        } | {
            evaluation: Evaluation;
            effect: Grant;
        } | null;
        effects_added: number;
        reason: string;
        original_outcome?: undefined;
        current_state?: undefined;
    };
    review(profile: string, key: string, decision: 'accept' | 'reject', reviewKind: 'claim' | 'performance', reason: string): {
        activity_key: string;
        outcome: string;
        effective_review: ReviewState;
        evaluation: {
            evaluation: Evaluation;
            effect: null;
        } | {
            evaluation: Evaluation;
            effect: Grant;
        } | null;
        warning: string | null;
    };
    evaluate(profile: string, key: string, ruleId: string, version: number, allowReplacement?: boolean): Evaluation;
    award(profile: string, key: string, ruleId: string, version: number, reason: string, allowReplacement?: boolean): {
        evaluation: Evaluation;
        effect: null;
    } | {
        evaluation: Evaluation;
        effect: Grant;
    };
    revoke(profile: string, effectId: string, reason: string): {
        outcome: string;
        reversed_effects: string[];
        history: string;
    };
    correct(profile: string, key: string, expectedRevision: number, action: 'retract' | 'supersede', reason: string, replacement?: unknown, reviewKind?: 'claim' | 'performance'): {
        outcome: string;
        correction_id: string;
        activity_key: string;
        source_state: string;
        revoked_effects: string[];
        new_evaluation: {
            evaluation: Evaluation;
            effect: null;
        } | {
            evaluation: Evaluation;
            effect: Grant;
        } | null;
        dependent_awards: string;
    };
    effects(profile: string): {
        current: boolean;
        id: string;
        slot_key: string;
        profile_id: string;
        activity_key: string;
        rule_id: string;
        rule_version: number;
        source_revision: number;
        kind: "grant" | "reversal";
        points: number;
        track_id: string;
        track_version: number;
        reverses: string | null;
        reason: string;
        created_at: string;
    }[];
    progress(profile: string): {
        id: string;
        version: number;
        title: string;
        description: string;
        xp: number;
        level: number;
        next_threshold: number | null;
        thresholds: number[];
    }[];
    achievements(profile: string): {
        definition: import("./types.js").Definition;
        status: string;
        effect_ids: string[];
        icon: import("./types.js").IconManifest | undefined;
    }[];
}
export {};
