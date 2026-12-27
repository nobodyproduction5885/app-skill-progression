export type ReviewState = 'self_reported' | 'observed' | 'reviewed';
export type Json = null | boolean | number | string | Json[] | {
    [key: string]: Json;
};
export interface CanonicalRef {
    authority: string;
    id: string;
    revision?: string;
}
export interface IconManifest {
    id: string;
    version: number;
    sha256: string;
    mime: 'image/png';
    width: number;
    height: number;
    bytes: number;
    alt: string;
    variant: 'default' | 'light' | 'dark' | 'monochrome';
    license: string;
    attribution: string;
    data_base64: string;
}
export interface Rule {
    family_id: string;
    activity_types: string[];
    minimum_review: ReviewState;
    minimum_evidence: number;
    points: number;
    track_id: string;
    track_version: number;
    max_awards: number;
    repeatable: boolean;
    prerequisites: string[];
    required_facts: Record<string, string | number | boolean>;
}
export interface Definition {
    id: string;
    version: number;
    kind: 'skill' | 'track' | 'achievement';
    title: string;
    description: string;
    aliases: string[];
    tags: string[];
    status: 'active' | 'retired';
    issuer_id: string;
    evidence_expectation: string;
    icon_id?: string;
    canonical_ref?: CanonicalRef;
    skill_ids?: string[];
    level_thresholds?: number[];
    rule?: Rule;
}
export interface Catalog {
    format: 'nobodyworld.skill-progression.catalog';
    schema_version: 1;
    issuer_id: string;
    revision: number;
    definitions: Definition[];
    icons: IconManifest[];
}
export interface EvidenceRef {
    owner: string;
    object_id: string;
    revision: string;
    digest?: string;
    validity: 'active' | 'retracted' | 'superseded' | 'unknown';
    kind: 'observation' | 'measurement' | 'artifact' | 'review';
}
export interface Activity {
    format: 'nobodyworld.skill-progression.activity';
    schema_version: 1;
    subject: {
        authority: string;
        id: string;
    };
    performer: {
        authority: string;
        id: string;
    };
    producer: string;
    producer_revision: string;
    event_id: string;
    event_revision: number;
    origin: {
        producer: string;
        activity_id: string;
        occurrence_id: string;
        revision: number;
    };
    source: {
        object_id: string;
        revision: string;
    };
    occurred_at: string;
    review_state: ReviewState;
    activity_type: string;
    summary: string;
    facts: Record<string, string | number | boolean>;
    evidence: EvidenceRef[];
    rule_ref: {
        id: string;
        version: number;
    };
    consent: boolean;
    forwarded_by: {
        producer: string;
        event_id: string;
    }[];
}
export interface Profile {
    id: string;
    label: string;
    synthetic: boolean;
    created_at: string;
}
export interface Issuer {
    id: string;
    label: string;
    status: 'admitted' | 'disabled';
    roles: ('catalog' | 'activity')[];
    auto_accept: boolean;
    profile_ids: string[];
    activity_types: string[];
    reason: string;
    revision: number;
}
export interface Grant {
    id: string;
    slot_key: string;
    profile_id: string;
    activity_key: string;
    rule_id: string;
    rule_version: number;
    source_revision: number;
    kind: 'grant' | 'reversal';
    points: number;
    track_id: string;
    track_version: number;
    reverses: string | null;
    reason: string;
    created_at: string;
}
export interface Evaluation {
    eligible: boolean;
    reasons: string[];
    rule_id: string;
    rule_version: number;
    points: number;
    prerequisite_effects: string[];
    outcome: 'eligible' | 'ineligible' | 'duplicate' | 'revoked';
}
export interface Snapshot {
    format: 'nobodyworld.skill-progression.profile';
    schema_version: 1;
    snapshot_id: string;
    source: {
        authority: 'app-skill-progression';
        application_version: string;
        state_revision: number;
        as_of: string;
    };
    subject: {
        authority: string;
        id: string;
        display_name?: string;
    };
    audience: string;
    grant_id: string;
    scopes: string[];
    expires_at: string | null;
    coverage: {
        status: 'complete-for-declared-scope' | 'partial';
        track_ids: string[];
        omitted: string[];
    };
    tracks: {
        id: string;
        version: number;
        title: string;
        xp: number;
        level: number;
        next_threshold: number | null;
    }[];
    achievements: {
        id: string;
        version: number;
        title: string;
        status: 'earned' | 'locked' | 'revoked' | 'unknown';
        effect_ids: string[];
        icon_id?: string;
        icon_version?: number;
    }[];
    assessments: Record<string, unknown>[];
    icons: IconManifest[];
    activity_refs?: {
        origin_producer: string;
        activity_id: string;
        occurrence_id: string;
        revision: number;
    }[];
    limits: {
        revocation: 'offline-copies-cannot-be-recalled';
        verification: 'source-asserted-not-cryptographic-certification';
    };
}
