import { randomUUID } from 'node:crypto';
import { describeIntegration } from './exchange.js';
import { Storage } from './storage.js';
import { Identity } from './identity.js';
import { Catalogs } from './catalogs.js';
import { Progression } from './progression.js';
import { Mastery, MASTERY, validateMastery } from './mastery.js';
import { Portability } from './portability.js';
import { ensure } from './errors.js';
import { canonical, digest } from './json.js';
import * as V from './validation.js';
import type { Activity, Catalog } from './types.js';
export const COMMANDS: Record<string, {
    write: boolean;
    required: string[];
    optional: string[];
    description: string;
}> = {
    'integration.describe': { write: false, required: [], optional: [], description: 'Inert product exchange contracts; no personal data or permission to execute.' },
    'system.info': { write: false, required: [], optional: [], description: 'Version, capabilities and explicit qualification boundaries.' },
    'profile.list': { write: false, required: [], optional: [], description: 'List explicit local profiles; names never merge identities.' },
    'profile.create': { write: true, required: ['label'], optional: ['synthetic'], description: 'Create a deliberately unlinked stable personal profile.' },
    'profile.select': { write: true, required: ['profile_id'], optional: [], description: 'Select a profile for display, not authentication.' },
    'profile.read': { write: false, required: ['profile_id'], optional: [], description: 'Unified personal view with separately labeled mastery references.' },
    'profile.bind': { write: true, required: ['profile_id', 'authority', 'external_id', 'reason'], optional: ['replace_binding_id'], description: 'Explicitly review an external subject mapping; preserve earlier bindings.' },
    'issuer.list': { write: false, required: [], optional: [], description: 'Inspect issuer admissions and bounded automatic-intake policies.' },
    'issuer.configure': { write: true, required: ['issuer'], optional: [], description: 'Review catalog/activity issuer policy; no trust from a producer string.' },
    'catalog.validate': { write: false, required: ['catalog'], optional: [], description: 'Validate bounded catalog, references, rule graph and actual icon bytes.' },
    'catalog.import': { write: true, required: ['catalog'], optional: [], description: 'Advertise candidate definitions; this operation awards nothing.' },
    'catalog.admit': { write: true, required: ['catalog_id', 'reason'], optional: [], description: 'Admit one immutable catalog revision after publisher review.' },
    'catalog.list': { write: false, required: [], optional: [], description: 'List catalog revisions and admission state.' },
    'catalog.export': { write: false, required: ['catalog_id'], optional: [], description: 'Export versioned issuer catalog, not personal results.' },
    'catalog.discover': { write: false, required: [], optional: [], description: 'Machine-readable admitted opportunities and proposal states.' },
    'activity.submit': { write: true, required: ['profile_id', 'activity'], optional: ['source_attested'], description: 'Subject-scoped event intake, canonical-origin deduplication and receipt.' },
    'activity.list': { write: false, required: ['profile_id'], optional: ['offset', 'limit', 'expected_revision'], description: 'Bounded, revision-bound activity listing.' },
    'activity.read': { write: false, required: ['profile_id', 'activity_key'], optional: [], description: 'Read original revisions, review, correction and award lineage.' },
    'activity.review': { write: true, required: ['profile_id', 'activity_key', 'decision', 'review_kind', 'reason'], optional: [], description: 'Accept as claimed, explicitly review performance, or reject.' },
    'activity.correct': { write: true, required: ['profile_id', 'activity_key', 'expected_revision', 'action', 'reason'], optional: ['replacement', 'review_kind'], description: 'Retract/supersede source without deleting historical evidence references.' },
    'rules.evaluate': { write: false, required: ['profile_id', 'activity_key', 'rule_id', 'version'], optional: ['reassess'], description: 'Preview eligibility and inspect exact refusal reasons.' },
    'rules.apply': { write: true, required: ['profile_id', 'activity_key', 'rule_id', 'version', 'reason'], optional: ['reassess'], description: 'Explicitly apply or reassess an accepted activity; no duplicate active effect.' },
    'awards.list': { write: false, required: ['profile_id'], optional: [], description: 'Read append-only grants/reversals with current-state markers.' },
    'awards.revoke': { write: true, required: ['profile_id', 'effect_id', 'reason'], optional: [], description: 'Revoke an award and dependent awards; preserve original effects.' },
    'progress.read': { write: false, required: ['profile_id'], optional: [], description: 'Domain-scoped XP, pinned level curves and achievement state.' },
    'mastery.validate': { write: false, required: ['snapshot'], optional: [], description: 'Validate unchanged Mastery Passport snapshot-v1 structure.' },
    'mastery.import': { write: true, required: ['profile_id', 'snapshot', 'observed_at', 'source_revision', 'consent'], optional: [], description: 'Retain a permitted subject-mapped read-only as-of mastery projection.' },
    'mastery.read': { write: false, required: ['profile_id'], optional: [], description: 'Read canonical assessment references; no score/XP conversion.' },
    'mastery.request': { write: false, required: ['profile_id'], optional: [], description: 'Prepare an inert host-mediated supported read request, not execution authority.' },
    'icons.list': { write: false, required: [], optional: [], description: 'Content-pinned icon variants, alt text, dimensions and rights.' },
    'icons.read': { write: false, required: ['icon_id', 'version'], optional: [], description: 'Read a validated local PNG manifest and exact bytes.' },
    'share.create': { write: true, required: ['profile_id', 'audience', 'scopes', 'track_ids', 'include_name', 'expires_at'], optional: [], description: 'Create an explicit subject/audience/scope sharing grant.' },
    'share.list': { write: false, required: ['profile_id'], optional: [], description: 'Inspect sharing grants and local revocation state.' },
    'share.revoke': { write: true, required: ['profile_id', 'share_id', 'reason'], optional: [], description: 'Stop future exports; previously copied files cannot be recalled.' },
    'snapshot.export': { write: false, required: ['profile_id', 'share_id'], optional: [], description: 'Deterministic, bounded, privacy-scoped personal result projection.' },
    'snapshot.validate': { write: false, required: ['snapshot'], optional: [], description: 'Inspect a received read-only profile and content integrity.' },
    'snapshot.import': { write: true, required: ['snapshot'], optional: [], description: 'Retain a read-only consumer view; never import editable awards.' },
    'snapshot.list': { write: false, required: [], optional: [], description: 'List imported read-only profiles separately from local identities.' },
    'history.list': { write: false, required: ['profile_id'], optional: ['offset', 'limit', 'expected_revision'], description: 'Page the immutable subject audit history.' },
    'workspace.starter': { write: true, required: [], optional: [], description: 'Install the product-owned Electronics Foundations catalog; no earned claims.' },
    'workspace.demo': { write: true, required: [], optional: [], description: 'Create/select a clearly synthetic demonstration profile, never the user’s identity.' },
};
export class Application {
    readonly ids: Identity;
    readonly catalogs: Catalogs;
    readonly progression: Progression;
    readonly mastery: Mastery;
    readonly portability: Portability;
    constructor(readonly storage: Storage, readonly starter: Catalog) { this.ids = new Identity(storage); this.catalogs = new Catalogs(storage); this.progression = new Progression(storage, this.ids, this.catalogs); this.mastery = new Mastery(storage, this.ids); this.portability = new Portability(storage, this.ids, this.catalogs, this.progression, this.mastery); }
    execute(command: string, input: unknown = {}, options: {
        dryRun?: boolean;
        idempotencyKey?: string;
    } = {}) {
        const spec = COMMANDS[command];
        ensure(spec, 'UNKNOWN_COMMAND', 'Unknown command. Use --help for supported operations.');
        const a = V.record(input, 'arguments');
        V.keys(a, spec.required, spec.optional);
        if (a.profile_id !== undefined)
            V.id(a.profile_id, 'profile_id');
        if (!spec.write)
            return this.storage.readTransaction(() => this.perform(command, a));
        const op = options.idempotencyKey ?? `op_${randomUUID()}`;
        V.id(op, 'idempotency_key');
        const hash = digest({ command, args: a });
        return this.storage.transaction(() => {
            const existing = this.storage.one<{
                digest: string;
                result: string;
            }>('SELECT digest,result FROM operations WHERE key=?', op);
            if (existing) {
                ensure(existing.digest === hash, 'IDEMPOTENCY_CONFLICT', 'Idempotency key is already bound to different command input.', 4);
                return { operation_key: op, replayed: true, dry_run: !!options.dryRun, value: JSON.parse(existing.result) };
            }
            const value = this.perform(command, a);
            this.storage.touch();
            this.storage.run('INSERT INTO operations VALUES(?,?,?,?)', op, hash, canonical(value), this.storage.now());
            return { operation_key: op, replayed: false, dry_run: !!options.dryRun, value };
        }, !!options.dryRun);
    }
    private perform(command: string, a: Record<string, unknown>): unknown {
        const profile = a.profile_id as string;
        switch (command) {
            case 'integration.describe': return describeIntegration();
            case 'system.info': return { application: 'app-skill-progression', version: '0.1.0', database_schema: 1, edition: 'offline-source', node: process.version, network: 'loopback-only', cloud: false, mastery: MASTERY, current_toolchain_qualification: 'BLOCKED — current registry artifacts unavailable at construction', windows_edge: 'NOT_RUN', commands: COMMANDS };
            case 'profile.list': return { profiles: this.ids.list(), selected_profile: this.ids.selected() };
            case 'profile.create': return this.ids.create(V.text(a.label, 'label', 120), a.synthetic === undefined ? false : V.bool(a.synthetic, 'synthetic'));
            case 'profile.select': return this.ids.select(profile);
            case 'profile.read': return { profile: this.ids.profile(profile), bindings: this.ids.bindings(profile), tracks: this.progression.progress(profile), achievements: this.progression.achievements(profile), mastery: this.mastery.latest(profile), counts: { pending: Number(this.storage.one('SELECT COUNT(*) n FROM activities WHERE profile_id=? AND state=?', profile, 'pending')?.n), accepted: Number(this.storage.one('SELECT COUNT(*) n FROM activities WHERE profile_id=? AND state=?', profile, 'accepted')?.n), total: Number(this.storage.one('SELECT COUNT(*) n FROM activities WHERE profile_id=?', profile)?.n) }, state_revision: this.storage.revision() };
            case 'profile.bind': return this.ids.bind(profile, V.id(a.authority), V.id(a.external_id), V.text(a.reason, 'reason', 1000), a.replace_binding_id as string | undefined);
            case 'issuer.list': return this.catalogs.issuers();
            case 'issuer.configure': return this.catalogs.setIssuer(a.issuer);
            case 'catalog.validate': return this.catalogs.validate(a.catalog);
            case 'catalog.import': return this.catalogs.import(a.catalog);
            case 'catalog.admit': return this.catalogs.admit(V.id(a.catalog_id), V.text(a.reason, 'reason', 1000));
            case 'catalog.list': return this.catalogs.catalogs();
            case 'catalog.export': return this.catalogs.export(V.id(a.catalog_id));
            case 'catalog.discover': return { format: 'nobodyworld.skill-progression.discovery', schema_version: 1, as_of: this.storage.asOf(), state_revision: this.storage.revision(), coverage: 'complete-for-this-local-catalog', definitions: this.catalogs.definitions(), catalogs: this.catalogs.catalogs(), personal_results: 'not-included', admission_is_award: false, execution_authorized: false };
            case 'activity.submit': return this.progression.submit(profile, a.activity, a.source_attested === undefined ? false : V.bool(a.source_attested, 'source_attested'));
            case 'activity.list': return this.progression.list(profile, a.offset as number | undefined, a.limit as number | undefined, a.expected_revision as number | undefined);
            case 'activity.read': return this.progression.get(profile, V.id(a.activity_key));
            case 'activity.review': return this.progression.review(profile, V.id(a.activity_key), V.choice(a.decision, ['accept', 'reject'], 'decision'), V.choice(a.review_kind, ['claim', 'performance'], 'review_kind'), V.text(a.reason, 'reason', 1000));
            case 'activity.correct': return this.progression.correct(profile, V.id(a.activity_key), V.integer(a.expected_revision, 'expected_revision', 1), V.choice(a.action, ['retract', 'supersede'], 'action'), V.text(a.reason, 'reason', 1000), a.replacement, a.review_kind === undefined ? 'claim' : V.choice(a.review_kind, ['claim', 'performance'], 'review_kind'));
            case 'rules.evaluate': return this.progression.evaluate(profile, V.id(a.activity_key), V.id(a.rule_id), V.integer(a.version, 'version', 1), a.reassess === undefined ? false : V.bool(a.reassess, 'reassess'));
            case 'rules.apply': return this.progression.award(profile, V.id(a.activity_key), V.id(a.rule_id), V.integer(a.version, 'version', 1), V.text(a.reason, 'reason', 1000), a.reassess === undefined ? false : V.bool(a.reassess, 'reassess'));
            case 'awards.list': return this.progression.effects(profile);
            case 'awards.revoke': return this.progression.revoke(profile, V.id(a.effect_id), V.text(a.reason, 'reason', 1000));
            case 'progress.read': return { tracks: this.progression.progress(profile), achievements: this.progression.achievements(profile) };
            case 'mastery.validate': return { valid: true, canonical_source: validateMastery(a.snapshot).canonical_source, runtime_acceptance: 'not-established' };
            case 'mastery.import': return this.mastery.import(profile, a.snapshot, V.text(a.observed_at, 'observed_at', 40), V.text(a.source_revision, 'source_revision', 40), V.bool(a.consent, 'consent'));
            case 'mastery.read': return this.mastery.latest(profile);
            case 'mastery.request': return this.mastery.request(profile);
            case 'icons.list': return this.catalogs.iconManifests();
            case 'icons.read': {
                const i = this.catalogs.icon(V.id(a.icon_id), V.integer(a.version, 'version', 1));
                ensure(i, 'ICON_NOT_FOUND', 'Unknown icon revision.');
                return i;
            }
            case 'share.create': return this.portability.create(profile, V.text(a.audience, 'audience', 160), V.stringArray(a.scopes, 'scopes', 4), V.stringArray(a.track_ids, 'track_ids', 1000), V.bool(a.include_name, 'include_name'), a.expires_at === null ? null : V.text(a.expires_at, 'expires_at', 40));
            case 'share.list': return this.portability.shares(profile);
            case 'share.revoke': return this.portability.revoke(profile, V.id(a.share_id), V.text(a.reason, 'reason', 1000));
            case 'snapshot.export': return this.portability.export(profile, V.id(a.share_id));
            case 'snapshot.validate': return this.portability.inspect(a.snapshot);
            case 'snapshot.import': return this.portability.import(a.snapshot);
            case 'snapshot.list': return this.portability.received();
            case 'history.list': {
                this.ids.profile(profile);
                const offset = a.offset === undefined ? 0 : V.integer(a.offset, 'offset', 0, 10000000), limit = a.limit === undefined ? 100 : V.integer(a.limit, 'limit', 1, 200);
                if (a.expected_revision !== undefined)
                    ensure(a.expected_revision === this.storage.revision(), 'STALE_CURSOR', 'State changed; restart the history listing.', 4);
                const rows = this.storage.all<{
                    seq: number;
                    kind: string;
                    detail: string;
                    created_at: string;
                }>('SELECT seq,kind,detail,created_at FROM audit WHERE profile_id=? ORDER BY seq DESC LIMIT ? OFFSET ?', profile, limit, offset), total = Number(this.storage.one('SELECT COUNT(*) n FROM audit WHERE profile_id=?', profile)?.n);
                return { items: rows.map(x => ({ ...x, detail: JSON.parse(x.detail) })), total, offset, next_offset: offset + rows.length < total ? offset + rows.length : null, state_revision: this.storage.revision() };
            }
            case 'workspace.starter': return this.installStarter();
            case 'workspace.demo': return this.demo();
            default: throw new Error('Unimplemented command dispatch.');
        }
    }
    installStarter() {
        const id = this.starter.issuer_id;
        if (!this.catalogs.issuer(id))
            this.catalogs.setIssuer({ id, label: 'Skill Progression starter catalog', status: 'admitted', roles: ['catalog'], auto_accept: false, profile_ids: [], activity_types: [], reason: 'Explicit installation of the product-owned starter definitions, not a personal achievement.' });
        const c = this.catalogs.import(this.starter);
        this.catalogs.admit(c.id, 'Explicit installation of the starter catalog.');
        return { catalog_id: c.id, definitions: this.starter.definitions.length, personal_awards: 0 };
    }
    demo() {
        const old = this.storage.one<{
            value: string;
        }>('SELECT value FROM meta WHERE key=?', 'demo_profile');
        if (old && this.storage.one('SELECT id FROM profiles WHERE id=? AND synthetic=1', old.value)) {
            this.ids.select(old.value);
            return { profile: this.ids.profile(old.value), synthetic: true, duplicate: true };
        }
        this.installStarter();
        const p = this.ids.create('Demo explorer', true);
        this.storage.run('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', 'demo_profile', p.id);
        for (const issuer of ['demo.inventory', 'demo.recipes'])
            if (!this.catalogs.issuer(issuer))
                this.catalogs.setIssuer({ id: issuer, label: issuer === 'demo.inventory' ? 'Inventory contract fixture' : 'Recipes contract fixture', status: 'admitted', roles: ['activity'], auto_accept: false, profile_ids: [], activity_types: [], reason: 'Controlled synthetic demonstration only; not actual application integration.' });
        const definitions = this.starter.definitions.filter(d => d.kind === 'achievement');
        for (let n = 0; n < Math.min(3, definitions.length); n++) {
            const def = definitions[n]!, origin = n === 1 ? 'demo.recipes' : 'demo.inventory';
            const a: Activity = { format: 'nobodyworld.skill-progression.activity', schema_version: 1, subject: { authority: 'app-skill-progression', id: p.id }, performer: { authority: 'app-skill-progression', id: p.id }, producer: origin, producer_revision: 'synthetic-fixture-v1', event_id: `demo-event-${n}`, event_revision: 1, origin: { producer: origin, activity_id: `demo-activity-${n}`, occurrence_id: 'practice-1', revision: 1 }, source: { object_id: `demo-object-${n}`, revision: '1' }, occurred_at: this.storage.now(), review_state: 'self_reported', activity_type: def.rule!.activity_types[0]!, summary: ['Identified and documented a resistor', 'Completed a reviewed breadboard build', 'Recorded a multimeter reading'][n]!, facts: { ...def.rule!.required_facts }, evidence: [{ owner: origin, object_id: `demo-evidence-${n}`, revision: '1', validity: 'active', kind: n === 2 ? 'measurement' : 'observation' }], rule_ref: { id: def.id, version: def.version }, consent: true, forwarded_by: [] };
            const r = this.progression.submit(p.id, a);
            if (n < 2)
                this.progression.review(p.id, r.activity_key, 'accept', 'performance', 'Synthetic review for demonstration; no statement about the owner’s hardware, competence or safety.');
        }
        return { profile: p, synthetic: true, duplicate: false, real_integrations: 'NOT_RUN' };
    }
}
