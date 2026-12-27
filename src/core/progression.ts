import { randomUUID } from 'node:crypto';
import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { Catalogs } from './catalogs.js';
import { ensure } from './errors.js';
import { canonical, digest } from './json.js';
import * as V from './validation.js';
import type { Activity, Evaluation, Grant, ReviewState } from './types.js';
interface ActivityRow {
    key: string;
    profile_id: string;
    revision: number;
    digest: string;
    state: string;
    body: string;
    effective_review: ReviewState;
    created_at: string;
    updated_at: string;
}
const ranks: Record<ReviewState, number> = { self_reported: 0, observed: 1, reviewed: 2 };
export function activityKey(profile: string, a: Activity) { return `act_${digest([profile, a.origin.producer, a.origin.activity_id, a.origin.occurrence_id])}`; }
function underlying(a: Activity) { return { origin: a.origin, source: a.source, occurred_at: V.timestamp(a.occurred_at, 'occurred_at'), activity_type: a.activity_type, facts: a.facts, evidence: [...a.evidence].sort((x, y) => canonical(x).localeCompare(canonical(y))), review_state: a.review_state }; }
export class Progression {
    constructor(readonly s: Storage, readonly ids: Identity, readonly catalogs: Catalogs) { }
    row(profile: string, key: string) { this.ids.profile(profile); const r = this.s.one<ActivityRow>('SELECT * FROM activities WHERE key=? AND profile_id=?', key, profile); ensure(r, 'ACTIVITY_NOT_FOUND', 'Activity is absent from the selected profile.'); return r; }
    get(profile: string, key: string) { const r = this.row(profile, key); return { ...r, body: JSON.parse(r.body) as Activity, deliveries: this.s.all('SELECT id,delivery_key,payload_digest,outcome,created_at FROM deliveries WHERE activity_key=? ORDER BY created_at,id', key), revisions: this.s.all('SELECT revision,digest,created_at FROM activity_revisions WHERE activity_key=? ORDER BY revision', key), reviews: this.s.all('SELECT * FROM reviews WHERE activity_key=? ORDER BY created_at,id', key), corrections: this.s.all('SELECT * FROM corrections WHERE activity_key=? ORDER BY created_at,id', key), effects: this.s.all<Grant>('SELECT * FROM effects WHERE activity_key=? ORDER BY created_at,id', key) }; }
    list(profile: string, offset = 0, limit = 100, expectedRevision?: number) { this.ids.profile(profile); V.integer(offset, 'offset', 0, 10000000); V.integer(limit, 'limit', 1, 200); if (expectedRevision !== undefined)
        ensure(expectedRevision === this.s.revision(), 'STALE_CURSOR', 'State changed during paging. Restart the listing.', 4); const rows = this.s.all<ActivityRow>('SELECT * FROM activities WHERE profile_id=? ORDER BY created_at DESC,key LIMIT ? OFFSET ?', profile, limit, offset); const total = Number(this.s.one('SELECT COUNT(*) n FROM activities WHERE profile_id=?', profile)?.n); return { items: rows.map(r => ({ ...r, body: JSON.parse(r.body) as Activity })), total, offset, next_offset: offset + rows.length < total ? offset + rows.length : null, state_revision: this.s.revision() }; }
    private policyAccepts(issuerId: string, profile: string, a: Activity) { const i = this.catalogs.issuer(issuerId); return i?.status === 'admitted' && i.roles.includes('activity') && i.auto_accept && i.profile_ids.includes(profile) && i.activity_types.includes(a.activity_type); }
    submit(profile: string, input: unknown, sourceAttested = false) {
        this.ids.profile(profile);
        const a = V.activity(input);
        ensure(a.consent, 'CONSENT_REQUIRED', 'Activity evidence needs explicit intake consent.', 3);
        this.ids.requireSubject(profile, a.subject);
        this.ids.requireSubject(profile, a.performer);
        const dkey = digest([profile, a.producer, a.event_id, a.event_revision]), payloadDigest = digest(a);
        const retry = this.s.one<{
            id: string;
            payload_digest: string;
            activity_key: string;
            outcome: string;
        }>('SELECT id,payload_digest,activity_key,outcome FROM deliveries WHERE delivery_key=?', dkey);
        if (retry) {
            ensure(retry.payload_digest === payloadDigest, 'IDEMPOTENCY_CONFLICT', 'The same producer event/revision has different content.', 4);
            return { receipt_id: retry.id, activity_key: retry.activity_key, outcome: 'duplicate', original_outcome: retry.outcome, current_state: this.row(profile, retry.activity_key).state, effects_added: 0 };
        }
        const key = activityKey(profile, a), bodyDigest = digest(underlying(a)), existing = this.s.one<ActivityRow>('SELECT * FROM activities WHERE key=?', key), receipt = `receipt_${randomUUID()}`;
        if (existing) {
            ensure(existing.revision === a.origin.revision, 'SOURCE_REVISION_CONFLICT', 'Use an explicit correction for a different underlying source revision.', 4);
            ensure(existing.digest === bodyDigest, 'ACTIVITY_CONFLICT', 'Forwarded claims disagree about the same underlying activity.', 4);
            this.s.run('INSERT INTO deliveries VALUES(?,?,?,?,?,?,?,?)', receipt, dkey, profile, key, payloadDigest, 'duplicate', canonical(a), this.s.now());
            this.s.audit('delivery-duplicate', { receipt_id: receipt, activity_key: key, producer: a.producer }, profile);
            return { receipt_id: receipt, activity_key: key, outcome: 'duplicate', current_state: existing.state, effects_added: 0 };
        }
        const auto = sourceAttested && this.policyAccepts(a.producer, profile, a) && this.policyAccepts(a.origin.producer, profile, a);
        const effective: ReviewState = auto ? a.review_state : 'self_reported';
        const state = auto ? 'accepted' : 'pending';
        this.s.run('INSERT INTO activities VALUES(?,?,?,?,?,?,?,?,?)', key, profile, a.origin.revision, bodyDigest, state, canonical(a), effective, this.s.now(), this.s.now());
        this.s.run('INSERT INTO activity_revisions VALUES(?,?,?,?,?)', key, a.origin.revision, canonical(a), bodyDigest, this.s.now());
        this.s.run('INSERT INTO deliveries VALUES(?,?,?,?,?,?,?,?)', receipt, dkey, profile, key, payloadDigest, state, canonical(a), this.s.now());
        this.s.audit('activity-intake', { activity_key: key, receipt_id: receipt, outcome: state, declared_review: a.review_state, effective_review: effective, source_attested: sourceAttested }, profile);
        const result = auto ? this.award(profile, key, a.rule_ref.id, a.rule_ref.version, 'Approved source-attested producer policy.') : null;
        return { receipt_id: receipt, activity_key: key, outcome: state, effective_review: effective, evaluation: result, effects_added: result?.effect ? 1 : 0, reason: auto ? 'approved-policy' : 'review-required; payload fields do not authenticate their producer' };
    }
    review(profile: string, key: string, decision: 'accept' | 'reject', reviewKind: 'claim' | 'performance', reason: string) {
        const r = this.row(profile, key);
        V.choice(decision, ['accept', 'reject'], 'decision');
        V.choice(reviewKind, ['claim', 'performance'], 'review_kind');
        V.text(reason, 'reason', 1000);
        ensure(r.state === 'pending', 'REVIEW_CONFLICT', 'Only pending activity can be reviewed. Use correction or explicit reassessment for accepted history.', 4);
        const a = JSON.parse(r.body) as Activity;
        if (decision === 'accept') {
            this.ids.requireSubject(profile, a.subject);
            this.ids.requireSubject(profile, a.performer);
        }
        if (reviewKind === 'performance' && decision === 'accept')
            ensure(a.evidence.some(x => x.validity === 'active'), 'EVIDENCE_REQUIRED', 'Performance review needs at least one active evidence reference.', 3);
        const effective = reviewKind === 'performance' && decision === 'accept' ? 'reviewed' : r.effective_review;
        const state = decision === 'accept' ? 'accepted' : 'rejected';
        this.s.run('UPDATE activities SET state=?,effective_review=?,updated_at=? WHERE key=?', state, effective, this.s.now(), key);
        const review = `review_${randomUUID()}`;
        this.s.run('INSERT INTO reviews VALUES(?,?,?,?,?,?,?)', review, key, r.revision, decision, reviewKind, reason, this.s.now());
        this.s.audit('activity-reviewed', { activity_key: key, review_id: review, decision, review_kind: reviewKind, effective_review: effective, reason }, profile);
        const result = decision === 'accept' ? this.award(profile, key, a.rule_ref.id, a.rule_ref.version, reason) : null;
        return { activity_key: key, outcome: state, effective_review: effective, evaluation: result, warning: reviewKind === 'performance' ? 'A local performance review is not a safety certification or an independent proficiency assessment.' : null };
    }
    evaluate(profile: string, key: string, ruleId: string, version: number, allowReplacement = false): Evaluation {
        const r = this.row(profile, key), a = JSON.parse(r.body) as Activity, d = this.catalogs.getDefinition(ruleId, version);
        V.id(ruleId);
        V.integer(version, 'rule version', 1);
        const reasons: string[] = [];
        const required: string[] = [];
        const slot = this.s.one<{
            key: string;
            active_effect: string | null;
        }>('SELECT key,active_effect FROM slots WHERE profile_id=? AND activity_key=? AND rule_id=?', profile, key, ruleId);
        if (slot?.active_effect)
            return { eligible: false, reasons: ['already-awarded-for-this-underlying-activity-and-rule-family'], rule_id: ruleId, rule_version: version, points: 0, prerequisite_effects: [], outcome: 'duplicate' };
        if (slot && !allowReplacement)
            return { eligible: false, reasons: ['prior-award-revoked; explicit reassessment required'], rule_id: ruleId, rule_version: version, points: 0, prerequisite_effects: [], outcome: 'revoked' };
        if (!d?.rule)
            return { eligible: false, reasons: ['unknown-or-unadmitted-rule-version'], rule_id: ruleId, rule_version: version, points: 0, prerequisite_effects: [], outcome: 'ineligible' };
        const q = d.rule;
        if (r.state !== 'accepted')
            reasons.push(`activity-${r.state}`);
        if (d.status !== 'active')
            reasons.push('rule-retired');
        const ruleIssuer = this.catalogs.issuer(d.issuer_id);
        if (ruleIssuer?.status !== 'admitted' || !ruleIssuer.roles.includes('catalog'))
            reasons.push('rule-issuer-not-admitted');
        if (!this.ids.matches(profile, a.subject))
            reasons.push('subject-mapping-changed');
        if (!this.ids.matches(profile, a.performer))
            reasons.push('performer-mapping-changed');
        for (const i of new Set([a.producer, a.origin.producer])) {
            const producer = this.catalogs.issuer(i);
            if (producer?.status !== 'admitted' || !producer.roles.includes('activity'))
                reasons.push(`producer-not-admitted:${i}`);
        }
        if (!q.activity_types.includes(a.activity_type))
            reasons.push('activity-type-mismatch');
        if (ranks[r.effective_review] < ranks[q.minimum_review])
            reasons.push(`requires-${q.minimum_review}-work`);
        if (a.evidence.some(x => x.validity === 'retracted' || x.validity === 'superseded'))
            reasons.push('corrected-evidence');
        if (a.evidence.filter(x => x.validity === 'active').length < q.minimum_evidence)
            reasons.push('insufficient-active-evidence');
        if (Date.parse(a.occurred_at) > Date.parse(this.s.now()) + 300000)
            reasons.push('future-activity-time');
        for (const [k, v] of Object.entries(q.required_facts))
            if (a.facts[k] !== v)
                reasons.push(`required-fact:${k}`);
        for (const prereq of q.prerequisites) {
            const e = this.s.one<{
                id: string;
            }>('SELECT e.id FROM slots s JOIN effects e ON e.id=s.active_effect WHERE s.profile_id=? AND s.rule_id=? ORDER BY e.created_at,e.id LIMIT 1', profile, prereq);
            if (e)
                required.push(e.id);
            else
                reasons.push(`prerequisite:${prereq}`);
        }
        const count = Number(this.s.one('SELECT COUNT(*) n FROM slots WHERE profile_id=? AND rule_id=?', profile, ruleId)?.n);
        if (!slot && count >= q.max_awards)
            reasons.push('lifetime-award-limit');
        return { eligible: reasons.length === 0, reasons, rule_id: ruleId, rule_version: version, points: q.points, prerequisite_effects: required, outcome: reasons.length ? 'ineligible' : 'eligible' };
    }
    award(profile: string, key: string, ruleId: string, version: number, reason: string, allowReplacement = false) {
        const result = this.evaluate(profile, key, ruleId, version, allowReplacement);
        if (!result.eligible)
            return { evaluation: result, effect: null };
        const r = this.row(profile, key), d = this.catalogs.getDefinition(ruleId, version)!, q = d.rule!, slot = `slot_${digest([profile, key, ruleId])}`, ident = `effect_${randomUUID()}`;
        this.s.run('INSERT OR IGNORE INTO slots VALUES(?,?,?,?,NULL)', slot, profile, key, ruleId);
        ensure(!this.s.one<{
            active_effect: string | null;
        }>('SELECT active_effect FROM slots WHERE key=?', slot)?.active_effect, 'AWARD_CONFLICT', 'Award slot is already active.', 4);
        this.s.run('INSERT INTO effects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ident, slot, profile, key, ruleId, version, r.revision, 'grant', q.points, q.track_id, q.track_version, null, reason, this.s.now());
        this.s.run('UPDATE slots SET active_effect=? WHERE key=?', ident, slot);
        for (const dependency of result.prerequisite_effects)
            this.s.run('INSERT INTO effect_dependencies VALUES(?,?)', ident, dependency);
        this.s.run('INSERT OR IGNORE INTO track_pins VALUES(?,?,?)', profile, q.track_id, q.track_version);
        this.s.audit('award-granted', { effect_id: ident, activity_key: key, rule_id: ruleId, rule_version: version, points: q.points, track_id: q.track_id, source_revision: r.revision, reason }, profile);
        return { evaluation: result, effect: this.s.one<Grant>('SELECT * FROM effects WHERE id=?', ident)! };
    }
    revoke(profile: string, effectId: string, reason: string) {
        V.text(reason, 'reason', 1000);
        const initial = this.s.one<Grant>('SELECT * FROM effects WHERE id=? AND profile_id=?', effectId, profile);
        ensure(initial?.kind === 'grant', 'AWARD_NOT_FOUND', 'Choose a granted effect from this profile.');
        const queue = [effectId], seen = new Set<string>(), reversed: string[] = [];
        while (queue.length) {
            const ident = queue.shift()!;
            if (seen.has(ident))
                continue;
            seen.add(ident);
            const effect = this.s.one<Grant>('SELECT * FROM effects WHERE id=? AND profile_id=?', ident, profile)!;
            queue.push(...this.s.all<{
                effect_id: string;
            }>('SELECT effect_id FROM effect_dependencies WHERE prerequisite_id=?', ident).map(x => x.effect_id));
            if (!this.s.one('SELECT key FROM slots WHERE active_effect=?', ident))
                continue;
            const reversal = `effect_${randomUUID()}`;
            this.s.run('INSERT INTO effects VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', reversal, effect.slot_key, profile, effect.activity_key, effect.rule_id, effect.rule_version, effect.source_revision, 'reversal', -effect.points, effect.track_id, effect.track_version, ident, reason, this.s.now());
            this.s.run('UPDATE slots SET active_effect=NULL WHERE key=? AND active_effect=?', effect.slot_key, ident);
            reversed.push(ident);
            this.s.audit('award-revoked', { effect_id: ident, reversal_id: reversal, reason, caused_by: effectId }, profile);
        }
        return { outcome: reversed.length ? 'revoked' : 'duplicate', reversed_effects: reversed, history: 'preserved' };
    }
    correct(profile: string, key: string, expectedRevision: number, action: 'retract' | 'supersede', reason: string, replacement?: unknown, reviewKind: 'claim' | 'performance' = 'claim') {
        const r = this.row(profile, key);
        V.integer(expectedRevision, 'expected_revision', 1);
        V.choice(action, ['retract', 'supersede'], 'action');
        V.text(reason, 'reason', 1000);
        V.choice(reviewKind, ['claim', 'performance'], 'review_kind');
        ensure(r.revision === expectedRevision, 'REVISION_CONFLICT', 'The source revision changed; inspect it before correcting.', 4);
        ensure(r.state !== 'retracted', 'ALREADY_RETRACTED', 'This source has already been retracted.', 4);
        let a = JSON.parse(r.body) as Activity, newRevision = r.revision;
        if (action === 'supersede') {
            a = V.activity(replacement);
            this.ids.requireSubject(profile, a.subject);
            this.ids.requireSubject(profile, a.performer);
            ensure(a.consent, 'CONSENT_REQUIRED', 'Replacement needs consent.', 3);
            ensure(activityKey(profile, a) === key, 'CORRECTION_IDENTITY', 'Correction must preserve original producer, activity, occurrence and subject.', 4);
            ensure(a.origin.revision > r.revision, 'REVISION_CONFLICT', 'Replacement must declare a newer source revision.', 4);
            newRevision = a.origin.revision;
            if (reviewKind === 'performance')
                ensure(a.evidence.some(e => e.validity === 'active'), 'EVIDENCE_REQUIRED', 'Reviewed replacement needs evidence.');
        }
        else
            ensure(replacement === undefined, 'INVALID_CORRECTION', 'Retraction does not carry a replacement.');
        const effects = this.s.all<{
            active_effect: string;
        }>('SELECT active_effect FROM slots WHERE activity_key=? AND active_effect IS NOT NULL', key);
        const revoked = new Set<string>();
        for (const e of effects)
            for (const x of this.revoke(profile, e.active_effect, reason).reversed_effects)
                revoked.add(x);
        if (action === 'supersede') {
            this.s.run('INSERT INTO activity_revisions VALUES(?,?,?,?,?)', key, newRevision, canonical(a), digest(underlying(a)), this.s.now());
            this.s.run('UPDATE activities SET revision=?,digest=?,state=?,body=?,effective_review=?,updated_at=? WHERE key=?', newRevision, digest(underlying(a)), reviewKind === 'performance' ? 'accepted' : 'pending', canonical(a), reviewKind === 'performance' ? 'reviewed' : 'self_reported', this.s.now(), key);
        }
        else
            this.s.run('UPDATE activities SET state=?,updated_at=? WHERE key=?', 'retracted', this.s.now(), key);
        const correction = `correction_${randomUUID()}`;
        this.s.run('INSERT INTO corrections VALUES(?,?,?,?,?,?,?,?)', correction, key, r.revision, newRevision, action, reason, canonical({ review_kind: reviewKind, revoked_effects: [...revoked] }), this.s.now());
        this.s.audit('source-corrected', { id: correction, activity_key: key, action, from_revision: r.revision, to_revision: newRevision, revoked_effects: [...revoked], reason }, profile);
        const newAward = action === 'supersede' && reviewKind === 'performance' ? this.award(profile, key, a.rule_ref.id, a.rule_ref.version, reason, true) : null;
        return { outcome: 'corrected', correction_id: correction, activity_key: key, source_state: this.row(profile, key).state, revoked_effects: [...revoked], new_evaluation: newAward, dependent_awards: 'remain-revoked-until-explicit-reassessment' };
    }
    effects(profile: string) { this.ids.profile(profile); return this.s.all<Grant & {
        current: number;
    }>('SELECT e.*,CASE WHEN s.active_effect=e.id THEN 1 ELSE 0 END current FROM effects e JOIN slots s ON s.key=e.slot_key WHERE e.profile_id=? ORDER BY e.created_at DESC,e.id', profile).map(x => ({ ...x, current: !!x.current })); }
    progress(profile: string) {
        this.ids.profile(profile);
        const tracks = this.catalogs.definitions().filter(d => d.kind === 'track');
        return tracks.map(t => { const pin = this.s.one<{
            version: number;
        }>('SELECT version FROM track_pins WHERE profile_id=? AND track_id=?', profile, t.id); const d = pin ? this.catalogs.getDefinition(t.id, pin.version)! : t; const xp = Number(this.s.one('SELECT COALESCE(SUM(points),0) xp FROM effects WHERE profile_id=? AND track_id=?', profile, t.id)?.xp); ensure(Number.isSafeInteger(xp) && xp >= 0, 'LEDGER_INVARIANT', 'Progress ledger has invalid totals.', 4); const thresholds = d.level_thresholds!; const level = thresholds.filter(x => x <= xp).length - 1; return { id: t.id, version: d.version, title: d.title, description: d.description, xp, level, next_threshold: thresholds[level + 1] ?? null, thresholds }; });
    }
    achievements(profile: string) {
        this.ids.profile(profile);
        // The catalog may advance; an existing award must retain its actual definition.
        const definitions = new Map(this.catalogs.definitions().filter(d => d.kind === 'achievement').map(d => [`${d.id}@${d.version}`, d]));
        const grants = this.s.all<Grant & {
            current: number;
        }>(`SELECT e.*, CASE WHEN s.active_effect=e.id THEN 1 ELSE 0 END current FROM effects e JOIN slots s ON s.key=e.slot_key WHERE e.profile_id=? AND e.kind='grant' ORDER BY e.rule_id,e.rule_version,e.created_at,e.id`, profile);
        for (const e of grants) {
            const d = this.catalogs.getDefinition(e.rule_id, e.rule_version);
            ensure(d, 'LEDGER_INVARIANT', 'An awarded definition revision is missing.', 4);
            definitions.set(`${d.id}@${d.version}`, d);
        }
        return [...definitions.values()].sort((a, b) => a.id.localeCompare(b.id) || a.version - b.version).map(d => {
            const history = grants.filter(e => e.rule_id === d.id && e.rule_version === d.version);
            const current = history.filter(e => e.current).map(e => e.id);
            return { definition: d, status: current.length ? 'earned' : history.length ? 'revoked' : 'locked', effect_ids: current, icon: this.catalogs.iconForDefinition(d) };
        });
    }
}
