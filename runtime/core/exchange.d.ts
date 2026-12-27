/** Product-owned interface discovery: inert data, no profile or transport authority. */
export declare function describeIntegration(): {
    format: string;
    schema_version: number;
    producer: string;
    application_version: string;
    coverage: string;
    personal_data: boolean;
    execution_authorized: boolean;
    interfaces: {
        id: string;
        direction: string;
        format: string;
        version: number;
        commands: string[];
        effect: string;
    }[];
    admission: {
        catalog: string;
        activity: string;
        personal_results: string;
    };
    identity: {
        subject: string;
        activity: string;
        award: string;
    };
    foreign_adapters: {
        format: string;
        status: string;
        reason: string;
    }[];
    limits: {
        catalog_bytes: number;
        activity_bytes: number;
        evidence_refs: number;
        snapshot_bytes: number;
    };
    safety: string[];
};
