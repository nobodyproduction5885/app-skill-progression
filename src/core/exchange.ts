/** Product-owned interface discovery: inert data, no profile or transport authority. */
export function describeIntegration() {
    return {
        format: 'nobodyworld.skill-progression.interfaces', schema_version: 1,
        producer: 'Nobodyworld/app-skill-progression', application_version: '0.1.0',
        coverage: 'listed-product-exchanges-only', personal_data: false, execution_authorized: false,
        interfaces: [
            { id: 'catalog.advertise', direction: 'input', format: 'nobodyworld.skill-progression.catalog', version: 1, commands: ['catalog.validate', 'catalog.import', 'catalog.admit'], effect: 'candidate-until-explicit-admission' },
            { id: 'catalog.discover', direction: 'output', format: 'nobodyworld.skill-progression.discovery', version: 1, commands: ['catalog.discover'], effect: 'opportunities-not-awards' },
            { id: 'catalog.export', direction: 'output', format: 'nobodyworld.skill-progression.catalog', version: 1, commands: ['catalog.export'], effect: 'definition-bytes-not-personal-results' },
            { id: 'activity.submit', direction: 'input', format: 'nobodyworld.skill-progression.activity', version: 1, commands: ['activity.submit', 'activity.read', 'activity.review', 'activity.correct'], effect: 'receipt-is-not-an-award' },
            { id: 'profile.consume', direction: 'output', format: 'nobodyworld.skill-progression.profile', version: 1, commands: ['share.create', 'snapshot.export', 'share.revoke'], effect: 'explicit-subject-audience-scope-as-of' },
            { id: 'profile.inspect', direction: 'input', format: 'nobodyworld.skill-progression.profile', version: 1, commands: ['snapshot.validate', 'snapshot.import'], effect: 'read-only-no-authority-transfer' },
            { id: 'mastery.observe', direction: 'input', format: 'nobodyworld.mastery-passport.snapshot', version: 1, commands: ['mastery.request', 'mastery.validate', 'mastery.import'], effect: 'host-mediated-read-current-runtime-separately-qualified' },
        ],
        admission: { catalog: 'explicit-issuer-and-revision-review', activity: 'explicit-producer-policy-and-subject-binding', personal_results: 'separate-sharing-grant' },
        identity: { subject: 'authority-and-opaque-id; explicit-performer', activity: 'original-producer-and-occurrence; forwarding-preserves-origin', award: 'subject-and-underlying-activity-and-stable-rule-family' },
        foreign_adapters: [
            { format: 'inventory.activity/v1', status: 'not-implemented', reason: 'Explicit subject/performer, evidence and rule mapping required; owner review is not verified performance.' },
            { format: 'electronic-recipes.exchange-request', status: 'not-implemented', reason: 'Request, source-event and receipt bindings require a producer/receiver adapter.' },
            { format: 'electronic-recipes.progression-projection', status: 'not-implemented', reason: 'Consumer adapter required; native profile snapshots must not be relabeled.' },
        ],
        limits: { catalog_bytes: 4194304, activity_bytes: 1048576, evidence_refs: 64, snapshot_bytes: 4194304 },
        safety: ['No live discovery scan or network dispatch.', 'A producer string or digest is not authentication.', 'Unknown formats and versions fail closed.', 'Offline copies cannot be recalled.', 'Not an accepted organization capability or identity standard.'],
    };
}
