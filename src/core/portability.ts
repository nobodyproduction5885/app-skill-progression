import { randomUUID } from 'node:crypto';
import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { Catalogs } from './catalogs.js';
import { Progression } from './progression.js';
import { Mastery } from './mastery.js';
import { ensure } from './errors.js';
import { canonical, digest, LIMITS } from './json.js';
import * as V from './validation.js';
import { validateIcon } from './assets.js';
import type { Activity, IconManifest, Snapshot } from './types.js';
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
export class Portability {
    constructor(readonly s: Storage, readonly ids: Identity, readonly catalogs: Catalogs, readonly progress: Progression, readonly mastery: Mastery) { }
    shares(profile: string) { this.ids.profile(profile); return this.s.all<{
        body: string;
        revoked_at: string | null;
    }>('SELECT body,revoked_at FROM shares WHERE profile_id=? ORDER BY id', profile).map(r => ({ ...JSON.parse(r.body) as Share, revoked_at: r.revoked_at })); }
    create(profile: string, audience: string, scopes: string[], trackIds: string[], includeName: boolean, expiresAt: string | null) {
        this.ids.profile(profile);
        V.text(audience, 'audience', 160);
        V.stringArray(scopes, 'scopes', 4).forEach(x => V.choice(x, ['progress', 'achievements', 'assessments', 'activity-references'], 'scope'));
        ensure(scopes.length > 0, 'SHARE_SCOPE', 'Select at least one sharing scope.');
        V.bool(includeName, 'include_name');
        V.stringArray(trackIds, 'track_ids', 1000);
        const tracks = trackIds.length ? trackIds : this.catalogs.definitions().filter(d => d.kind === 'track').map(d => d.id);
        for (const id of tracks)
            ensure(this.catalogs.getDefinition(id)?.kind === 'track', 'UNKNOWN_TRACK', 'Sharing refers to an unknown track.');
        const expiry = expiresAt === null ? null : V.timestamp(expiresAt, 'expires_at');
        ensure(expiry === null || Date.parse(expiry) > Date.parse(this.s.now()), 'SHARE_EXPIRED', 'A new sharing grant must not already be expired.');
        const share: Share = { id: `share_${randomUUID()}`, profile_id: profile, audience: audience.trim(), scopes: [...scopes].sort(), track_ids: [...tracks].sort(), include_name: includeName, expires_at: expiry, created_at: this.s.now() };
        this.s.run('INSERT INTO shares VALUES(?,?,?,NULL)', share.id, profile, canonical(share));
        this.s.audit('sharing-granted', { grant_id: share.id, audience: share.audience, scopes: share.scopes, track_ids: share.track_ids, include_name: includeName, expires_at: expiry }, profile);
        return share;
    }
    revoke(profile: string, shareId: string, reason: string) { V.text(reason, 'reason', 1000); const share = this.s.one('SELECT id FROM shares WHERE id=? AND profile_id=?', shareId, profile); ensure(share, 'SHARE_NOT_FOUND', 'Sharing grant is absent from this profile.'); this.s.run('UPDATE shares SET revoked_at=COALESCE(revoked_at,?) WHERE id=?', this.s.now(), shareId); this.s.audit('sharing-revoked', { grant_id: shareId, reason, limit: 'Existing offline copies cannot be recalled.' }, profile); return { id: shareId, status: 'revoked', offline_copies: 'cannot-be-recalled' }; }
    export(profile: string, shareId: string): Snapshot {
        const p = this.ids.profile(profile), row = this.s.one<{
            body: string;
            revoked_at: string | null;
        }>('SELECT body,revoked_at FROM shares WHERE id=? AND profile_id=?', shareId, profile);
        ensure(row, 'SHARE_NOT_FOUND', 'Choose an explicit sharing grant.', 3);
        ensure(!row.revoked_at, 'SHARE_REVOKED', 'This grant has been revoked.', 3);
        const share = JSON.parse(row.body) as Share;
        ensure(share.expires_at === null || Date.parse(share.expires_at) > Date.parse(this.s.now()), 'SHARE_EXPIRED', 'This sharing grant has expired.', 3);
        const allAchievements = this.progress.achievements(profile).filter(x => share.track_ids.includes(x.definition.rule!.track_id));
        const achievements = share.scopes.includes('achievements') ? allAchievements.map(x => ({ id: x.definition.id, version: x.definition.version, title: x.definition.title, status: x.status as 'earned' | 'locked' | 'revoked', effect_ids: x.effect_ids, ...(x.icon ? { icon_id: x.icon.id, icon_version: x.icon.version } : {}) })) : [];
        const icons: IconManifest[] = [];
        if (share.scopes.includes('achievements'))
            for (const a of allAchievements)
                if (a.icon && !icons.some(i => i.id === a.icon!.id && i.version === a.icon!.version)) {
                    validateIcon(a.icon);
                    icons.push(a.icon);
                }
        const m = this.mastery.latest(profile);
        const assessments: Record<string, unknown>[] = share.scopes.includes('assessments') && m?.mapping_current ? (m.body.skills as Record<string, unknown>[]).map(s => ({ authority: 'mcp-mastery-passport', definition_id: s.definition_id, name: s.name, score: s.score, confidence: s.confidence, assessment_evidence_current: s.assessment_evidence_current, latest_assessment_id: s.latest_assessment_id, observed_at: m.observed_at })) : [];
        const omitted = ['progress', 'achievements', 'assessments', 'activity-references'].filter(x => !share.scopes.includes(x));
        if (share.scopes.includes('assessments') && !m?.mapping_current)
            omitted.push('assessment-source-unknown');
        const body: Omit<Snapshot, 'snapshot_id'> = { format: 'nobodyworld.skill-progression.profile', schema_version: 1, source: { authority: 'app-skill-progression', application_version: '0.1.0', state_revision: this.s.revision(), as_of: this.s.asOf() }, subject: { authority: 'app-skill-progression', id: profile, ...(share.include_name ? { display_name: p.label } : {}) }, audience: share.audience, grant_id: share.id, scopes: share.scopes, expires_at: share.expires_at, coverage: { status: omitted.includes('assessment-source-unknown') ? 'partial' : 'complete-for-declared-scope', track_ids: share.track_ids, omitted }, tracks: share.scopes.includes('progress') ? this.progress.progress(profile).filter(t => share.track_ids.includes(t.id)).map(({ description, thresholds, ...t }) => t) : [], achievements, assessments, icons: icons.sort((a, b) => a.id.localeCompare(b.id)), limits: { revocation: 'offline-copies-cannot-be-recalled', verification: 'source-asserted-not-cryptographic-certification' } };
        if (share.scopes.includes('activity-references'))
            body.activity_refs = this.s.all<{
                body: string;
            }>('SELECT body FROM activities WHERE profile_id=? AND state=? ORDER BY key', profile, 'accepted').map(r => JSON.parse(r.body) as Activity).filter(a => share.track_ids.includes(this.catalogs.getDefinition(a.rule_ref.id, a.rule_ref.version)?.rule?.track_id ?? '')).map(a => ({ origin_producer: a.origin.producer, activity_id: a.origin.activity_id, occurrence_id: a.origin.occurrence_id, revision: a.origin.revision }));
        const result = { ...body, snapshot_id: digest(body) };
        ensure(Buffer.byteLength(canonical(result)) <= LIMITS.jsonBytes, 'SNAPSHOT_TOO_LARGE', 'Choose a smaller track/scope selection; exports never silently truncate.', 3);
        V.snapshot(result);
        return result;
    }
    inspect(input: unknown) { const s = V.snapshot(input); for (const icon of s.icons)
        validateIcon(icon); return { snapshot: s, mode: 'read-only', issuer_authenticity: 'not-established-by-digest', freshness: 'as-of', revocation_status: 'unknown-offline', expired: s.expires_at !== null && Date.parse(s.expires_at) <= Date.parse(this.s.now()), authority_transfer: false }; }
    import(input: unknown) { const s = this.inspect(input); const existing = this.s.one('SELECT id FROM received_snapshots WHERE id=?', s.snapshot.snapshot_id); if (!existing) {
        this.s.run('INSERT INTO received_snapshots VALUES(?,?,?)', s.snapshot.snapshot_id, canonical(s.snapshot), this.s.now());
        this.s.audit('read-only-snapshot-imported', { id: s.snapshot.snapshot_id, subject: s.snapshot.subject, authority_transfer: false });
    } return { id: s.snapshot.snapshot_id, duplicate: !!existing, mode: 'read-only', authority_transfer: false }; }
    received() { return this.s.all<{
        body: string;
        imported_at: string;
    }>('SELECT body,imported_at FROM received_snapshots ORDER BY imported_at DESC,id').map(r => ({ ...this.inspect(JSON.parse(r.body)), imported_at: r.imported_at })); }
}
