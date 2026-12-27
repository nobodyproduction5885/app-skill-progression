import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { Catalogs } from './catalogs.js';
import { Progression } from './progression.js';
import { Mastery } from './mastery.js';
import type { Snapshot } from './types.js';
interface Share {
    id: string;
    profile_id: string;
    audience: string;
    scopes: string[];
    track_ids: string[];
    include_name: boolean;
    expires_at: string | null;
    created_at: string;
}
export declare class Portability {
    readonly s: Storage;
    readonly ids: Identity;
    readonly catalogs: Catalogs;
    readonly progress: Progression;
    readonly mastery: Mastery;
    constructor(s: Storage, ids: Identity, catalogs: Catalogs, progress: Progression, mastery: Mastery);
    shares(profile: string): {
        revoked_at: string | null;
        id: string;
        profile_id: string;
        audience: string;
        scopes: string[];
        track_ids: string[];
        include_name: boolean;
        expires_at: string | null;
        created_at: string;
    }[];
    create(profile: string, audience: string, scopes: string[], trackIds: string[], includeName: boolean, expiresAt: string | null): Share;
    revoke(profile: string, shareId: string, reason: string): {
        id: string;
        status: string;
        offline_copies: string;
    };
    export(profile: string, shareId: string): Snapshot;
    inspect(input: unknown): {
        snapshot: Snapshot;
        mode: string;
        issuer_authenticity: string;
        freshness: string;
        revocation_status: string;
        expired: boolean;
        authority_transfer: boolean;
    };
    import(input: unknown): {
        id: string;
        duplicate: boolean;
        mode: string;
        authority_transfer: boolean;
    };
    received(): {
        imported_at: string;
        snapshot: Snapshot;
        mode: string;
        issuer_authenticity: string;
        freshness: string;
        revocation_status: string;
        expired: boolean;
        authority_transfer: boolean;
    }[];
}
export {};
