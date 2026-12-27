import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { ensure } from './errors.js';
import { canonical, digest } from './json.js';
import * as V from './validation.js';
export const MASTERY = Object.freeze({ source: 'unavailable', accepted: 'unavailable', qualification: 'https://example.invalid/demo' });
export function validateMastery(input: unknown) {
    const r = V.record(input, 'Mastery Passport snapshot');
    V.keys(r, ['format', 'schema_version', 'canonical_source', 'subject', 'skills', 'attributes', 'badges'], ['evidence_refs']);
    ensure(r.format === 'nobodyworld.mastery-passport.snapshot' && r.schema_version === 1 && r.canonical_source === 'mcp-mastery-passport', 'UNSUPPORTED_VERSION', 'Expected the unchanged Mastery Passport snapshot-v1 contract.');
    const subject = V.record(r.subject);
    V.keys(subject, ['id', 'display_name']);
    V.id(subject.id);
    if (subject.display_name !== null)
        V.text(subject.display_name, 'display_name', 120);
    for (const kind of ['skills', 'attributes']) {
        const seen = new Set<string>();
        for (const raw of V.array(r[kind], kind, 1000)) {
            const x = V.record(raw);
            V.keys(x, ['definition_id', 'name', 'status', 'revision', 'evidence_count', 'latest_assessment_id', 'score', 'confidence', 'assessment_evidence_current']);
            const key = V.id(x.definition_id);
            ensure(!seen.has(key), 'DUPLICATE_TARGET', 'Duplicate mastery target.');
            seen.add(key);
            V.text(x.name, 'name', 160);
            V.choice(x.status, ['active', 'archived'], 'status');
            V.integer(x.revision, 'revision', 1);
            V.integer(x.evidence_count, 'evidence_count', 0, 100000000);
            V.bool(x.assessment_evidence_current, 'assessment_evidence_current');
            if (x.latest_assessment_id !== null)
                V.id(x.latest_assessment_id);
            else
                ensure(x.assessment_evidence_current === false && x.score === null && x.confidence === null, 'INVALID_ASSESSMENT', 'Absent assessments cannot be represented as current scored proficiency.');
            for (const key of ['score', 'confidence'])
                if (x[key] !== null)
                    ensure(typeof x[key] === 'number' && Number.isFinite(x[key]) && (x[key] as number) >= 0 && (x[key] as number) <= (key === 'confidence' || kind === 'attributes' ? 1 : 5), 'INVALID_ASSESSMENT', 'Assessment scores/confidence are outside their contract.');
        }
    }
    const badges = new Set<string>();
    for (const raw of V.array(r.badges, 'badges')) {
        const x = V.record(raw);
        V.keys(x, ['badge_id', 'badge_revision', 'latest_evaluation_id', 'satisfied_at_evaluation', 'evaluated_at']);
        const key = V.id(x.badge_id);
        ensure(!badges.has(key), 'DUPLICATE_BADGE', 'Duplicate mastery badge.');
        badges.add(key);
        V.integer(x.badge_revision, 'badge_revision', 1);
        V.id(x.latest_evaluation_id);
        V.bool(x.satisfied_at_evaluation, 'satisfied_at_evaluation');
        V.timestamp(x.evaluated_at, 'evaluated_at');
    }
    if (r.evidence_refs !== undefined) {
        const seen = new Set<string>();
        for (const raw of V.array(r.evidence_refs, 'evidence_refs', 2000)) {
            const x = V.record(raw);
            V.keys(x, ['evidence_id', 'evidence_type', 'created_at', 'validity', 'links', 'correction_id', 'replacement_evidence_id']);
            const key = V.id(x.evidence_id);
            ensure(!seen.has(key), 'DUPLICATE_EVIDENCE', 'Duplicate mastery evidence.');
            seen.add(key);
            V.choice(x.evidence_type, ['observation', 'artifact', 'assessment', 'import', 'external'], 'evidence_type');
            V.timestamp(x.created_at, 'created_at');
            V.choice(x.validity, ['active', 'retracted', 'superseded'], 'validity');
            for (const n of ['correction_id', 'replacement_evidence_id'])
                if (x[n] !== null)
                    V.id(x[n]);
            for (const l of V.array(x.links, 'links', 64)) {
                const q = V.record(l);
                V.keys(q, ['target_type', 'target_id']);
                V.choice(q.target_type, ['skill', 'attribute'], 'target_type');
                V.id(q.target_id);
            }
        }
    }
    return r;
}
export class Mastery {
    constructor(readonly s: Storage, readonly ids: Identity) { }
    import(profile: string, input: unknown, observedAt: string, sourceRevision: string, consent: boolean) {
        this.ids.profile(profile);
        ensure(consent === true, 'CONSENT_REQUIRED', 'Explicit permission is required to retain this personal mastery projection.', 3);
        const body = validateMastery(input), subject = body.subject as {
            id: string;
        };
        this.ids.requireSubject(profile, { authority: 'mcp-mastery-passport', id: subject.id });
        const observed = V.timestamp(observedAt, 'observed_at');
        ensure(Date.parse(observed) <= Date.parse(this.s.now()) + 300000, 'INVALID_TIMESTAMP', 'Observation cannot be materially in the future.');
        ensure(/^[a-f0-9]{40}$/.test(sourceRevision) || sourceRevision === 'synthetic-fixture', 'INVALID_SOURCE_REVISION', 'Supply an exact source revision or explicitly mark synthetic-fixture.');
        const ident = `mastery_${digest({ profile, input, observed, sourceRevision })}`;
        const old = this.s.one('SELECT id FROM mastery_snapshots WHERE id=?', ident);
        if (!old) {
            this.s.run('INSERT INTO mastery_snapshots VALUES(?,?,?,?,?,?,?)', ident, profile, subject.id, canonical(body), observed, sourceRevision, this.s.now());
            this.s.audit('mastery-projection-imported', { id: ident, subject_id: subject.id, observed_at: observed, source_revision: sourceRevision, authority: 'unchanged', qualification: 'not-established-by-import' }, profile);
        }
        return { id: ident, duplicate: !!old, mode: 'read-only-as-of-projection', assessment_authority: 'mcp-mastery-passport', warning: 'Import verifies data shape/subject, not producer authenticity, current-main runtime qualification, or competence.' };
    }
    latest(profile: string) { this.ids.profile(profile); const r = this.s.one<{
        id: string;
        body: string;
        observed_at: string;
        source_revision: string;
        subject_id: string;
    }>('SELECT id,body,observed_at,source_revision,subject_id FROM mastery_snapshots WHERE profile_id=? ORDER BY observed_at DESC,created_at DESC,id DESC LIMIT 1', profile); if (!r)
        return null; const active = this.ids.matches(profile, { authority: 'mcp-mastery-passport', id: r.subject_id }); return { ...r, body: JSON.parse(r.body) as Record<string, unknown>, mapping_current: active, freshness: 'as-of; no automatic refresh', runtime_qualification: r.source_revision === 'synthetic-fixture' ? 'synthetic-contract-only' : 'not-verified-by-this-app' }; }
    request(profile: string) { const binding = this.ids.bindings(profile).find(x => x.authority === 'mcp-mastery-passport' && x.state === 'active'); ensure(binding, 'MAPPING_REQUIRED', 'Review a Mastery Passport subject binding first.', 3); return { format: 'nobodyworld.skill-progression.host-request', schema_version: 1, operation: 'read', authority: 'mcp-mastery-passport', tool: 'export_passport_snapshot', arguments: { subject_id: binding.external_id, include_evidence_refs: false }, execution_authorized: false, scope: 'Host must establish consent and supported/qualified tool availability. This file executes nothing.', qualification: MASTERY, write_policy: 'No blind retries of non-idempotent add_evidence or assessment writes.' }; }
}
