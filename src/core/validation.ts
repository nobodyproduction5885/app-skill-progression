import { ensure } from './errors.js';
import { LIMITS, canonical, digest } from './json.js';
import type { Activity, Catalog, Definition, IconManifest, Snapshot } from './types.js';
export function record(v: unknown, name = 'value'): Record<string, unknown> {
    ensure(typeof v === 'object' && v !== null && !Array.isArray(v), 'INVALID_INPUT', `${name} must be an object.`);
    const p = Object.getPrototypeOf(v);
    ensure(p === Object.prototype || p === null, 'INVALID_INPUT', 'Only plain JSON objects are accepted.');
    return v as Record<string, unknown>;
}
export function keys(v: Record<string, unknown>, required: string[], optional: string[] = []) {
    for (const k of required)
        ensure(Object.hasOwn(v, k), 'MISSING_FIELD', `Required field: ${k}.`);
    for (const k of Object.keys(v))
        ensure(required.includes(k) || optional.includes(k), 'UNKNOWN_FIELD', `Unsupported field: ${k}.`);
}
export function text(v: unknown, name: string, max = 500, empty = false): string {
    ensure(typeof v === 'string' && v.length <= max && (empty || v.trim().length > 0) && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(v), 'INVALID_TEXT', `${name} must be a bounded string.`);
    return v;
}
export function id(v: unknown, name = 'id'): string {
    const s = text(v, name, 256);
    ensure(/^[A-Za-z0-9][A-Za-z0-9._:\/-]*$/.test(s) && !s.includes('..') && !s.includes('://') && !/^[A-Za-z]:\//.test(s), 'INVALID_ID', `${name} must be an opaque identifier, not a URL or local path.`);
    return s;
}
export function integer(v: unknown, name: string, min = 0, max = 1000000): number {
    ensure(typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max, 'INVALID_INTEGER', `${name} is outside its supported integer range.`);
    return v;
}
export function bool(v: unknown, name: string): boolean { ensure(typeof v === 'boolean', 'INVALID_BOOLEAN', `${name} must be boolean.`); return v; }
export function choice<const T extends string>(v: unknown, values: readonly T[], name: string): T { ensure(typeof v === 'string' && values.includes(v as T), 'UNSUPPORTED_VALUE', `${name} has an unsupported value.`); return v as T; }
export function array(v: unknown, name: string, max: number = LIMITS.entries): unknown[] { ensure(Array.isArray(v) && v.length <= max, 'INVALID_ARRAY', `${name} must be an array of at most ${max} entries.`); return v; }
export function stringArray(v: unknown, name: string, max = 64): string[] { const a = array(v, name, max).map(x => text(x, name, 256)); ensure(new Set(a).size === a.length, 'DUPLICATE_VALUE', `${name} contains duplicate values.`); return a; }
export function timestamp(v: unknown, name: string): string {
    const s = text(v, name, 40);
    ensure(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(s) && Number.isFinite(Date.parse(s)), 'INVALID_TIMESTAMP', `${name} requires an RFC3339 timestamp with timezone.`);
    // Reject normalized invalid calendar dates, including February 30.
    const day = Number(s.slice(8, 10)), month = Number(s.slice(5, 7)), year = Number(s.slice(0, 4));
    ensure(month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate() && Number(s.slice(11, 13)) < 24 && Number(s.slice(14, 16)) < 60 && Number(s.slice(17, 19)) < 60, 'INVALID_TIMESTAMP', 'Invalid calendar/time fields.');
    return new Date(s).toISOString();
}
export function ref(v: unknown) { const r = record(v, 'subject reference'); keys(r, ['authority', 'id']); id(r.authority); id(r.id); return { authority: r.authority as string, id: r.id as string }; }
export function hash(v: unknown): string { const s = text(v, 'sha256', 64); ensure(/^[a-f0-9]{64}$/.test(s), 'INVALID_DIGEST', 'Expected a lowercase SHA-256 digest.'); return s; }
export function facts(v: unknown): Record<string, string | number | boolean> {
    const r = record(v, 'facts');
    ensure(Object.keys(r).length <= 32, 'TOO_MANY_FACTS', 'At most 32 facts are supported.');
    for (const [k, x] of Object.entries(r)) {
        ensure(/^[a-z][a-z0-9_]{0,63}$/.test(k), 'INVALID_FACT', 'Fact keys use lowercase identifiers.');
        ensure(typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER) || (typeof x === 'string' && x.length <= 256), 'INVALID_FACT', 'Facts must be bounded scalar values.');
    }
    return r as Record<string, string | number | boolean>;
}
export function icon(v: unknown): IconManifest {
    const r = record(v, 'icon');
    keys(r, ['id', 'version', 'sha256', 'mime', 'width', 'height', 'bytes', 'alt', 'variant', 'license', 'attribution', 'data_base64']);
    id(r.id);
    integer(r.version, 'version', 1);
    hash(r.sha256);
    choice(r.mime, ['image/png'], 'mime');
    integer(r.width, 'width', 1, LIMITS.imageDimension);
    integer(r.height, 'height', 1, LIMITS.imageDimension);
    integer(r.bytes, 'bytes', 1, LIMITS.assetBytes);
    text(r.alt, 'alt', 240);
    choice(r.variant, ['default', 'light', 'dark', 'monochrome'], 'variant');
    text(r.license, 'license', 160);
    text(r.attribution, 'attribution', 500);
    text(r.data_base64, 'data_base64', Math.ceil(LIMITS.assetBytes / 3) * 4);
    return r as unknown as IconManifest;
}
export function definition(v: unknown, issuer: string): Definition {
    const r = record(v, 'definition');
    keys(r, ['id', 'version', 'kind', 'title', 'description', 'aliases', 'tags', 'status', 'issuer_id', 'evidence_expectation'], ['icon_id', 'canonical_ref', 'skill_ids', 'level_thresholds', 'rule']);
    const ident = id(r.id);
    ensure(ident.startsWith(`${issuer}/`) && r.issuer_id === issuer, 'ISSUER_NAMESPACE', 'Definitions must remain in their issuer namespace.');
    integer(r.version, 'version', 1);
    choice(r.kind, ['skill', 'track', 'achievement'], 'kind');
    text(r.title, 'title', 160);
    text(r.description, 'description', 2000, true);
    stringArray(r.aliases, 'aliases');
    stringArray(r.tags, 'tags');
    choice(r.status, ['active', 'retired'], 'status');
    text(r.evidence_expectation, 'evidence_expectation', 1000, true);
    if (r.icon_id !== undefined)
        id(r.icon_id);
    if (r.skill_ids !== undefined)
        stringArray(r.skill_ids, 'skill_ids', 32).forEach(x => id(x));
    if (r.canonical_ref !== undefined) {
        const c = record(r.canonical_ref);
        keys(c, ['authority', 'id'], ['revision']);
        id(c.authority);
        id(c.id);
        if (c.revision !== undefined)
            text(c.revision, 'revision', 100);
    }
    if (r.kind === 'track') {
        const a = array(r.level_thresholds, 'level_thresholds', 50);
        ensure(a.length > 0 && a[0] === 0, 'INVALID_LEVELS', 'Tracks begin with a zero threshold.');
        a.forEach((x, i) => { integer(x, 'threshold', 0, 1000000000); if (i)
            ensure((x as number) > (a[i - 1] as number), 'INVALID_LEVELS', 'Thresholds must strictly increase.'); });
        ensure(r.rule === undefined, 'INVALID_RULE', 'A track is not an award rule.');
    }
    else
        ensure(r.level_thresholds === undefined, 'INVALID_LEVELS', 'Only tracks define thresholds.');
    if (r.rule !== undefined) {
        ensure(r.kind === 'achievement', 'INVALID_RULE', 'Only achievements may define an award rule.');
        const q = record(r.rule, 'rule');
        keys(q, ['family_id', 'activity_types', 'minimum_review', 'minimum_evidence', 'points', 'track_id', 'track_version', 'max_awards', 'repeatable', 'prerequisites', 'required_facts']);
        ensure(q.family_id === r.id, 'RULE_FAMILY', 'Rule-family identity must equal its stable definition ID.');
        ensure(stringArray(q.activity_types, 'activity_types', 32).length > 0, 'INVALID_RULE', 'An award rule needs activity types.');
        choice(q.minimum_review, ['self_reported', 'observed', 'reviewed'], 'minimum_review');
        integer(q.minimum_evidence, 'minimum_evidence', 0, 64);
        integer(q.points, 'points', 0, 10000);
        id(q.track_id);
        integer(q.track_version, 'track_version', 1);
        integer(q.max_awards, 'max_awards', 1, 100000);
        bool(q.repeatable, 'repeatable');
        ensure(q.repeatable || q.max_awards === 1, 'INVALID_RULE', 'A non-repeatable rule must have max_awards=1.');
        stringArray(q.prerequisites, 'prerequisites', 32).forEach(x => id(x));
        facts(q.required_facts);
    }
    if (r.kind === 'achievement')
        ensure(r.rule !== undefined, 'INVALID_RULE', 'Achievements require an explicit rule.');
    return r as unknown as Definition;
}
export function catalog(v: unknown): Catalog {
    const r = record(v, 'catalog');
    keys(r, ['format', 'schema_version', 'issuer_id', 'revision', 'definitions', 'icons']);
    ensure(r.format === 'nobodyworld.skill-progression.catalog' && r.schema_version === 1, 'UNSUPPORTED_VERSION', 'Unsupported catalog format/version.');
    const issuer = id(r.issuer_id);
    integer(r.revision, 'revision', 1);
    const ds = array(r.definitions, 'definitions').map(x => definition(x, issuer));
    ensure(new Set(ds.map(x => `${x.id}@${x.version}`)).size === ds.length, 'DUPLICATE_DEFINITION', 'Repeated definition ID/version.');
    ensure(new Set(ds.map(x => x.id)).size === ds.length, 'DUPLICATE_DEFINITION', 'A catalog contains only one revision of each definition.');
    const icons = array(r.icons, 'icons', 128).map(icon);
    ensure(new Set(icons.map(x => `${x.id}@${x.version}`)).size === icons.length, 'DUPLICATE_ICON', 'Repeated icon ID/version.');
    ensure(Buffer.byteLength(canonical(r)) <= LIMITS.jsonBytes, 'INPUT_TOO_LARGE', 'Catalog exceeds 4 MiB.');
    return r as unknown as Catalog;
}
export function activity(v: unknown): Activity {
    const r = record(v, 'activity');
    keys(r, ['format', 'schema_version', 'subject', 'performer', 'producer', 'producer_revision', 'event_id', 'event_revision', 'origin', 'source', 'occurred_at', 'review_state', 'activity_type', 'summary', 'facts', 'evidence', 'rule_ref', 'consent', 'forwarded_by']);
    ensure(r.format === 'nobodyworld.skill-progression.activity' && r.schema_version === 1, 'UNSUPPORTED_VERSION', 'Unsupported activity format/version.');
    ref(r.subject);
    ref(r.performer);
    id(r.producer);
    text(r.producer_revision, 'producer_revision', 100);
    id(r.event_id);
    integer(r.event_revision, 'event_revision', 1);
    const o = record(r.origin);
    keys(o, ['producer', 'activity_id', 'occurrence_id', 'revision']);
    id(o.producer);
    id(o.activity_id);
    id(o.occurrence_id);
    integer(o.revision, 'origin.revision', 1);
    const s = record(r.source);
    keys(s, ['object_id', 'revision']);
    id(s.object_id);
    text(s.revision, 'source.revision', 100);
    timestamp(r.occurred_at, 'occurred_at');
    choice(r.review_state, ['self_reported', 'observed', 'reviewed'], 'review_state');
    id(r.activity_type);
    text(r.summary, 'summary', 1000);
    facts(r.facts);
    bool(r.consent, 'consent');
    const evidence = array(r.evidence, 'evidence', LIMITS.evidence);
    const seen = new Set<string>();
    for (const e of evidence) {
        const x = record(e);
        keys(x, ['owner', 'object_id', 'revision', 'validity', 'kind'], ['digest']);
        id(x.owner);
        id(x.object_id);
        text(x.revision, 'revision', 100);
        choice(x.validity, ['active', 'retracted', 'superseded', 'unknown'], 'validity');
        choice(x.kind, ['observation', 'measurement', 'artifact', 'review'], 'kind');
        if (x.digest !== undefined)
            hash(x.digest);
        const key = canonical([x.owner, x.object_id, x.revision]);
        ensure(!seen.has(key), 'DUPLICATE_EVIDENCE', 'Repeated evidence references cannot increase evidence counts.');
        seen.add(key);
    }
    const q = record(r.rule_ref);
    keys(q, ['id', 'version']);
    id(q.id);
    integer(q.version, 'rule version', 1);
    for (const e of array(r.forwarded_by, 'forwarded_by', 8)) {
        const x = record(e);
        keys(x, ['producer', 'event_id']);
        id(x.producer);
        id(x.event_id);
    }
    ensure(Buffer.byteLength(canonical(r)) <= LIMITS.activityBytes, 'INPUT_TOO_LARGE', 'Activity exceeds 1 MiB.');
    return r as unknown as Activity;
}
/** Snapshot integrity is a content check, not issuer authentication. */
export function snapshot(v: unknown): Snapshot {
    const r = record(v, 'snapshot');
    keys(r, ['format', 'schema_version', 'snapshot_id', 'source', 'subject', 'audience', 'grant_id', 'scopes', 'expires_at', 'coverage', 'tracks', 'achievements', 'assessments', 'icons', 'limits'], ['activity_refs']);
    ensure(r.format === 'nobodyworld.skill-progression.profile' && r.schema_version === 1, 'UNSUPPORTED_VERSION', 'Unsupported personal snapshot version.');
    hash(r.snapshot_id);
    id(r.grant_id);
    text(r.audience, 'audience', 160);
    stringArray(r.scopes, 'scopes', 8).forEach(s => choice(s, ['progress', 'achievements', 'assessments', 'activity-references'], 'scope'));
    if (r.expires_at !== null)
        timestamp(r.expires_at, 'expires_at');
    const source = record(r.source);
    keys(source, ['authority', 'application_version', 'state_revision', 'as_of']);
    ensure(source.authority === 'app-skill-progression', 'INVALID_SOURCE', 'Wrong snapshot authority.');
    text(source.application_version, 'application_version', 40);
    integer(source.state_revision, 'state_revision', 0, Number.MAX_SAFE_INTEGER);
    timestamp(source.as_of, 'as_of');
    const subject = record(r.subject);
    keys(subject, ['authority', 'id'], ['display_name']);
    id(subject.authority);
    id(subject.id);
    if (subject.display_name !== undefined)
        text(subject.display_name, 'display_name', 120);
    const coverage = record(r.coverage);
    keys(coverage, ['status', 'track_ids', 'omitted']);
    choice(coverage.status, ['complete-for-declared-scope', 'partial'], 'coverage');
    stringArray(coverage.track_ids, 'track_ids', 1000);
    stringArray(coverage.omitted, 'omitted', 16);
    for (const a of array(r.tracks, 'tracks')) {
        const x = record(a);
        keys(x, ['id', 'version', 'title', 'xp', 'level', 'next_threshold']);
        id(x.id);
        integer(x.version, 'version', 1);
        text(x.title, 'title', 160);
        integer(x.xp, 'xp', 0, Number.MAX_SAFE_INTEGER);
        integer(x.level, 'level', 0, 50);
        if (x.next_threshold !== null)
            integer(x.next_threshold, 'next_threshold', 1, 1000000000);
    }
    for (const a of array(r.achievements, 'achievements')) {
        const x = record(a);
        keys(x, ['id', 'version', 'title', 'status', 'effect_ids'], ['icon_id', 'icon_version']);
        id(x.id);
        integer(x.version, 'version', 1);
        text(x.title, 'title', 160);
        choice(x.status, ['earned', 'locked', 'revoked', 'unknown'], 'achievement status');
        stringArray(x.effect_ids, 'effect_ids', 1000);
        if (x.icon_id !== undefined) {
            id(x.icon_id);
            integer(x.icon_version, 'icon_version', 1);
        }
        else
            ensure(x.icon_version === undefined, 'UNKNOWN_ICON', 'Icon version needs an icon ID.');
    }
    for (const a of array(r.assessments, 'assessments')) {
        const x = record(a);
        keys(x, ['authority', 'definition_id', 'name', 'score', 'confidence', 'assessment_evidence_current', 'latest_assessment_id', 'observed_at']);
        ensure(x.authority === 'mcp-mastery-passport', 'INVALID_SOURCE', 'Unknown assessment authority.');
        id(x.definition_id);
        text(x.name, 'name', 160);
        for (const k of ['score', 'confidence'])
            ensure(x[k] === null || (typeof x[k] === 'number' && Number.isFinite(x[k]) && (x[k] as number) >= 0 && (x[k] as number) <= (k === 'confidence' ? 1 : 5)), 'INVALID_ASSESSMENT', 'Invalid assessment value.');
        if (x.latest_assessment_id === null)
            ensure(x.score === null && x.confidence === null && x.assessment_evidence_current === false, 'INVALID_ASSESSMENT', 'Missing assessments cannot be scored/current.');
        if (x.latest_assessment_id !== null)
            id(x.latest_assessment_id);
        bool(x.assessment_evidence_current, 'support');
        timestamp(x.observed_at, 'observed_at');
    }
    array(r.icons, 'icons', 128).forEach(icon);
    for (const [field, key] of [['tracks', 'id'], ['achievements', 'id'], ['assessments', 'definition_id']] as const) {
        const rows = array(r[field], field).map(x => record(x));
        ensure(new Set(rows.map(x => field === 'achievements' ? `${x.id}@${x.version}` : x[key])).size === rows.length, 'DUPLICATE_RECORD', 'Duplicate personal result record.');
    }
    const tracks = array(r.tracks, 'tracks').map(x => record(x));
    ensure(tracks.every(t => (coverage.track_ids as string[]).includes(t.id as string)), 'SNAPSHOT_SCOPE', 'Track result lies outside declared coverage.');
    const iconRows = array(r.icons, 'icons', 128).map(x => record(x));
    ensure(new Set(iconRows.map(i => `${i.id}@${i.version}`)).size === iconRows.length, 'DUPLICATE_ICON', 'Duplicate icon revision.');
    for (const row of array(r.achievements, 'achievements')) {
        const a = record(row);
        const ids = a.effect_ids as string[];
        ensure(a.status === 'earned' ? ids.length > 0 : ids.length === 0, 'INVALID_AWARD_STATE', 'Only earned results carry active effect IDs.');
        if (a.icon_id !== undefined)
            ensure(iconRows.some(i => i.id === a.icon_id && i.version === a.icon_version), 'UNKNOWN_ICON', 'Achievement references an absent icon.');
    }
    const scopes = r.scopes as string[];
    for (const [scope, field] of [['progress', 'tracks'], ['achievements', 'achievements'], ['assessments', 'assessments'], ['activity-references', 'activity_refs']])
        ensure(scopes.includes(scope!) || r[field!] === undefined || (Array.isArray(r[field!]) && (r[field!] as unknown[]).length === 0), 'SNAPSHOT_SCOPE', 'Export contains records outside its declared scope.');
    const lim = record(r.limits);
    keys(lim, ['revocation', 'verification']);
    ensure(lim.revocation === 'offline-copies-cannot-be-recalled' && lim.verification === 'source-asserted-not-cryptographic-certification', 'INVALID_LIMITS', 'Snapshot limitations are required.');
    if (r.activity_refs !== undefined)
        for (const a of array(r.activity_refs, 'activity_refs')) {
            const x = record(a);
            keys(x, ['origin_producer', 'activity_id', 'occurrence_id', 'revision']);
            id(x.origin_producer);
            id(x.activity_id);
            id(x.occurrence_id);
            integer(x.revision, 'revision', 1);
        }
    const { snapshot_id, ...body } = r;
    ensure(digest(body) === snapshot_id, 'SNAPSHOT_INTEGRITY', 'Snapshot content digest mismatch.');
    return r as unknown as Snapshot;
}
