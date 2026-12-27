import { Storage } from './storage.js';
import type { Profile } from './types.js';
export declare class Identity {
    readonly s: Storage;
    constructor(s: Storage);
    profile(ident: string): Profile;
    list(): {
        synthetic: boolean;
        id: string;
        label: string;
        created_at: string;
    }[];
    create(label: string, synthetic?: boolean): Profile;
    select(ident: string): {
        selected_profile: string;
    };
    selected(): string | null;
    bindings(profile: string): import("./storage.js").Row[];
    bind(profile: string, authority: string, externalId: string, reason: string, replaceId?: string): {
        binding_id: string;
        duplicate: boolean;
        historical_records?: undefined;
    } | {
        binding_id: string;
        duplicate: boolean;
        historical_records: string;
    };
    matches(profile: string, r: {
        authority: string;
        id: string;
    }): boolean;
    requireSubject(profile: string, r: {
        authority: string;
        id: string;
    }): void;
}
