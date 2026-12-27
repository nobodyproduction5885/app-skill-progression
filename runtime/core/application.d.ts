import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { Catalogs } from './catalogs.js';
import { Progression } from './progression.js';
import { Mastery } from './mastery.js';
import { Portability } from './portability.js';
import type { Catalog } from './types.js';
export declare const COMMANDS: Record<string, {
    write: boolean;
    required: string[];
    optional: string[];
    description: string;
}>;
export declare class Application {
    readonly storage: Storage;
    readonly starter: Catalog;
    readonly ids: Identity;
    readonly catalogs: Catalogs;
    readonly progression: Progression;
    readonly mastery: Mastery;
    readonly portability: Portability;
    constructor(storage: Storage, starter: Catalog);
    execute(command: string, input?: unknown, options?: {
        dryRun?: boolean;
        idempotencyKey?: string;
    }): unknown;
    private perform;
    installStarter(): {
        catalog_id: string;
        definitions: number;
        personal_awards: number;
    };
    demo(): {
        profile: import("./types.js").Profile;
        synthetic: boolean;
        duplicate: boolean;
        real_integrations?: undefined;
    } | {
        profile: import("./types.js").Profile;
        synthetic: boolean;
        duplicate: boolean;
        real_integrations: string;
    };
}
