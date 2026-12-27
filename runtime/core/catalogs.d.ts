import { Storage } from './storage.js';
import type { Catalog, Definition, IconManifest, Issuer } from './types.js';
export declare class Catalogs {
    readonly s: Storage;
    constructor(s: Storage);
    issuer(id: string): Issuer | undefined;
    issuers(): Issuer[];
    setIssuer(input: unknown): Issuer;
    getDefinition(id: string, version?: number): Definition | undefined;
    definitions(): Definition[];
    catalogs(): {
        id: string;
        issuer_id: string;
        revision: number;
        digest: string;
        status: string;
        created_at: string;
    }[];
    export(id: string): Catalog;
    validate(input: unknown): {
        valid: boolean;
        definitions: number;
        icons: number;
        issuer_known: boolean;
        admission: string;
    };
    private checkGraph;
    import(input: unknown): {
        id: string;
        status: string;
        duplicate: boolean;
        definitions?: undefined;
    } | {
        id: string;
        status: string;
        duplicate: boolean;
        definitions: number;
    };
    admit(ident: string, reason: string): {
        id: string;
        status: string;
        duplicate: boolean;
    };
    iconForDefinition(d: Definition): IconManifest | undefined;
    icon(ident: string, version: number): IconManifest | undefined;
    iconManifests(): Omit<IconManifest, "data_base64">[];
}
