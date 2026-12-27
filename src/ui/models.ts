import type { Activity, Definition, Grant, IconManifest, Profile, Snapshot, Issuer } from '../core/types.js';
export type { Activity, Definition, Grant, IconManifest, Profile, Snapshot, Issuer };
export interface Track {
    id: string;
    version: number;
    title: string;
    description: string;
    xp: number;
    level: number;
    next_threshold: number | null;
    thresholds: number[];
}
export interface Achievement {
    definition: Definition;
    status: 'earned' | 'locked' | 'revoked';
    effect_ids: string[];
    icon: IconManifest | null;
}
export interface ActivityItem {
    key: string;
    profile_id: string;
    revision: number;
    state: string;
    body: Activity;
    effective_review: string;
    created_at: string;
    updated_at: string;
    reviews?: unknown[];
    corrections?: unknown[];
    effects?: Grant[];
    revisions?: unknown[];
}
export interface MasteryView {
    id: string;
    body: {
        subject: {
            id: string;
            display_name: string | null;
        };
        skills: Record<string, unknown>[];
        attributes: Record<string, unknown>[];
        badges: Record<string, unknown>[];
    };
    observed_at: string;
    source_revision: string;
    mapping_current: boolean;
    runtime_qualification: string;
}
export interface Personal {
    profile: Profile;
    bindings: {
        id: string;
        authority: string;
        external_id: string;
        state: string;
        reason: string;
    }[];
    tracks: Track[];
    achievements: Achievement[];
    mastery: MasteryView | null;
    counts: {
        pending: number;
        accepted: number;
        total: number;
    };
    state_revision: number;
}
export interface CatalogRow {
    id: string;
    issuer_id: string;
    revision: number;
    digest: string;
    status: string;
    created_at: string;
}
export interface Share {
    id: string;
    audience: string;
    scopes: string[];
    track_ids: string[];
    include_name: boolean;
    expires_at: string | null;
    revoked_at: string | null;
}
export interface Received {
    snapshot: Snapshot;
    mode: string;
    expired: boolean;
    imported_at: string;
}
export interface Workspace {
    profiles: Profile[];
    selected: string | null;
    personal: Personal | null;
    definitions: Definition[];
    catalogs: CatalogRow[];
    issuers: Issuer[];
    activities: ActivityItem[];
    activityTotal: number;
    activityNext: number | null;
    shares: Share[];
    received: Received[];
    history: {
        seq: number;
        kind: string;
        detail: unknown;
        created_at: string;
    }[];
    historyNext: number | null;
    effects: (Grant & {
        current: boolean;
    })[];
    icons: IconManifest[];
}
export type Page = 'overview' | 'skills' | 'achievements' | 'activity' | 'catalog' | 'exchange' | 'profiles' | 'connections';
export interface DialogState {
    kind: string;
    title: string;
    data?: unknown;
    icon?: IconManifest | null;
}
export interface Actions {
    open: (dialog: DialogState) => void;
    run: (label: string, work: () => Promise<unknown>) => Promise<void>;
    navigate: (page: Page) => void;
    refresh: () => Promise<void>;
}
