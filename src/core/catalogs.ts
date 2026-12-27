import { Storage } from './storage.js';
import { ensure } from './errors.js';
import { canonical, digest } from './json.js';
import * as V from './validation.js';
import { validateIcon } from './assets.js';
import type { Catalog, Definition, IconManifest, Issuer } from './types.js';
export class Catalogs {
    constructor(readonly s: Storage) { }
    issuer(id: string): Issuer | undefined { const row = this.s.one<{
        body: string;
    }>('SELECT body FROM issuers WHERE id=?', id); return row ? JSON.parse(row.body) as Issuer : undefined; }
    issuers() { return this.s.all<{
        body: string;
    }>('SELECT body FROM issuers ORDER BY id').map(r => JSON.parse(r.body) as Issuer); }
    setIssuer(input: unknown) {
        const a = V.record(input);
        V.keys(a, ['id', 'label', 'status', 'roles', 'auto_accept', 'profile_ids', 'activity_types', 'reason'], ['expected_revision']);
        const ident = V.id(a.id);
        V.text(a.label, 'label', 160);
        V.choice(a.status, ['admitted', 'disabled'], 'status');
        const roles = V.stringArray(a.roles, 'roles', 2).map(x => V.choice(x, ['catalog', 'activity'], 'role'));
        ensure(roles.length > 0, 'INVALID_ROLE', 'Choose at least one issuer role.');
        const auto = V.bool(a.auto_accept, 'auto_accept');
        const profiles = V.stringArray(a.profile_ids, 'profile_ids', 1000);
        const types = V.stringArray(a.activity_types, 'activity_types', 64);
        V.text(a.reason, 'reason', 1000);
        for (const p of profiles)
            ensure(this.s.one('SELECT id FROM profiles WHERE id=?', p), 'PROFILE_NOT_FOUND', 'Issuer policy references an unknown profile.');
        if (auto)
            ensure(roles.includes('activity') && profiles.length > 0 && types.length > 0, 'UNBOUNDED_POLICY', 'Automatic admission requires explicit profiles and activity types.');
        const old = this.issuer(ident);
        if (old)
            ensure(a.expected_revision === old.revision, 'REVISION_CONFLICT', 'Issuer policy changed. Refresh and supply its exact revision.', 4);
        const issuer: Issuer = { id: ident, label: a.label as string, status: a.status as Issuer['status'], roles, auto_accept: auto, profile_ids: profiles, activity_types: types, reason: a.reason as string, revision: (old?.revision ?? 0) + 1 };
        this.s.run('INSERT INTO issuers(id,body,revision) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=excluded.revision', ident, canonical(issuer), issuer.revision);
        this.s.audit('issuer-policy', { before: old ?? null, after: issuer });
        return issuer;
    }
    getDefinition(id: string, version?: number): Definition | undefined {
        const r = version === undefined ? this.s.one<{
            body: string;
        }>('SELECT body FROM definitions WHERE id=? AND admitted=1 ORDER BY version DESC LIMIT 1', id) : this.s.one<{
            body: string;
        }>('SELECT body FROM definitions WHERE id=? AND version=? AND admitted=1', id, version);
        return r ? JSON.parse(r.body) as Definition : undefined;
    }
    definitions() { return this.s.all<{
        body: string;
    }>(`SELECT d.body FROM definitions d WHERE d.admitted=1 AND d.version=(SELECT MAX(v.version) FROM definitions v WHERE v.id=d.id AND v.admitted=1) ORDER BY d.id`).map(x => JSON.parse(x.body) as Definition); }
    catalogs() { return this.s.all<{
        id: string;
        issuer_id: string;
        revision: number;
        digest: string;
        status: string;
        created_at: string;
    }>('SELECT id,issuer_id,revision,digest,status,created_at FROM catalogs ORDER BY created_at DESC,id'); }
    export(id: string): Catalog { const r = this.s.one<{
        body: string;
    }>('SELECT body FROM catalogs WHERE id=?', id); ensure(r, 'CATALOG_NOT_FOUND', 'Unknown catalog.'); return JSON.parse(r.body) as Catalog; }
    validate(input: unknown) { const c = V.catalog(input); for (const i of c.icons)
        validateIcon(i); this.checkGraph(c); return { valid: true, definitions: c.definitions.length, icons: c.icons.length, issuer_known: !!this.issuer(c.issuer_id), admission: 'not-performed' }; }
    private checkGraph(c: Catalog) {
        // Stable IDs have one owner and kind across every immutable revision.
        // Prefix checks alone allow a nested issuer to claim an existing ID.
        for (const d of c.definitions) {
            const prior = this.s.one<{ issuer_id: string; body: string }>(
                'SELECT issuer_id,body FROM definitions WHERE id=? ORDER BY version LIMIT 1', d.id);
            if (prior) {
                ensure(prior.issuer_id === c.issuer_id, 'DEFINITION_OWNER_CONFLICT', 'A stable definition ID cannot move to another issuer.', 4);
                ensure((JSON.parse(prior.body) as Definition).kind === d.kind, 'DEFINITION_KIND_CONFLICT', 'A stable definition ID cannot change its kind.', 4);
            }
        }
        const byId = new Map(this.definitions().map(d => [d.id, d]));
        for (const d of c.definitions)
            byId.set(d.id, d);
        const exact = (id: string, version: number) => c.definitions.find(d => d.id === id && d.version === version) ?? this.getDefinition(id, version);
        for (const d of c.definitions) {
            if (d.rule) {
                ensure(exact(d.rule.track_id, d.rule.track_version)?.kind === 'track', 'UNKNOWN_TRACK', 'Rules require an exact available track revision.');
                for (const p of d.rule.prerequisites)
                    ensure(byId.get(p)?.kind === 'achievement', 'UNKNOWN_PREREQUISITE', 'Prerequisite must reference an available achievement.');
            }
            for (const sk of d.skill_ids ?? [])
                ensure(byId.get(sk)?.kind === 'skill', 'UNKNOWN_SKILL', 'Skill mappings require an available skill definition.');
            if (d.icon_id)
                ensure(c.icons.some(i => i.id === d.icon_id) || this.s.one('SELECT id FROM icons WHERE id=?', d.icon_id), 'UNKNOWN_ICON', 'Definition references a missing icon.');
        }
        const visiting = new Set<string>(), visited = new Set<string>();
        const walk = (id: string, depth: number) => { ensure(depth <= 64, 'RULE_DEPTH', 'Prerequisite graph exceeds 64 levels.'); ensure(!visiting.has(id), 'PREREQUISITE_CYCLE', 'Cyclic achievement prerequisites are refused.'); if (visited.has(id))
            return; visiting.add(id); for (const p of byId.get(id)?.rule?.prerequisites ?? [])
            walk(p, depth + 1); visiting.delete(id); visited.add(id); };
        for (const d of byId.values())
            walk(d.id, 0);
    }
    import(input: unknown) {
        const c = V.catalog(input);
        this.validate(c);
        const hash = digest(c), ident = `catalog_${hash}`;
        const old = this.s.one<{
            id: string;
            digest: string;
            status: string;
        }>('SELECT id,digest,status FROM catalogs WHERE issuer_id=? AND revision=?', c.issuer_id, c.revision);
        if (old) {
            ensure(old.digest === hash, 'CATALOG_CONFLICT', 'An immutable issuer revision has different contents.', 4);
            return { id: old.id, status: old.status, duplicate: true };
        }
        for (const d of c.definitions) {
            const prior = this.s.one<{
                digest: string;
            }>('SELECT digest FROM definitions WHERE id=? AND version=?', d.id, d.version);
            ensure(!prior || prior.digest === digest(d), 'DEFINITION_CONFLICT', 'Definition ID/version cannot be overwritten.', 4);
        }
        for (const m of c.icons) {
            const data = validateIcon(m);
            const oldIcon = this.s.one<{
                sha256: string;
                manifest: string;
            }>('SELECT sha256,manifest FROM icons WHERE id=? AND version=?', m.id, m.version);
            const { data_base64, ...manifest } = m;
            ensure(!oldIcon || (oldIcon.sha256 === m.sha256 && oldIcon.manifest === canonical(manifest)), 'ICON_CONFLICT', 'Icon identity/version cannot change content or rights.', 4);
            if (!oldIcon)
                this.s.run('INSERT INTO icons VALUES(?,?,?,?,?)', m.id, m.version, m.sha256, canonical(manifest), data);
        }
        for (const d of c.definitions) {
            this.s.run('INSERT OR IGNORE INTO definitions(id,version,issuer_id,body,digest,admitted) VALUES(?,?,?,?,?,0)', d.id, d.version, c.issuer_id, canonical(d), digest(d));
            if (d.icon_id) {
                const iconVersion = c.icons.filter(i => i.id === d.icon_id).sort((a, b) => b.version - a.version)[0]?.version ?? Number(this.s.one('SELECT MAX(version) version FROM icons WHERE id=?', d.icon_id)?.version);
                const oldLink = this.s.one<{
                    icon_id: string;
                    icon_version: number;
                }>('SELECT icon_id,icon_version FROM definition_icons WHERE definition_id=? AND definition_version=?', d.id, d.version);
                ensure(!oldLink || (oldLink.icon_id === d.icon_id && oldLink.icon_version === iconVersion), 'ICON_BINDING_CONFLICT', 'A definition revision cannot silently change its icon revision.', 4);
                this.s.run('INSERT OR IGNORE INTO definition_icons VALUES(?,?,?,?)', d.id, d.version, d.icon_id, iconVersion);
            }
        }
        this.s.run('INSERT INTO catalogs VALUES(?,?,?,?,?,?,?)', ident, c.issuer_id, c.revision, hash, canonical(c), 'candidate', this.s.now());
        this.s.audit('catalog-advertised', { id: ident, issuer_id: c.issuer_id, revision: c.revision, digest: hash });
        return { id: ident, status: 'candidate', duplicate: false, definitions: c.definitions.length };
    }
    admit(ident: string, reason: string) {
        V.text(reason, 'reason', 1000);
        const c = this.export(ident), publisher = this.issuer(c.issuer_id);
        ensure(publisher?.status === 'admitted' && publisher.roles.includes('catalog'), 'ISSUER_NOT_ADMITTED', 'Admit the catalog issuer before its meanings/rules.', 3);
        this.validate(c);
        const state = this.s.one<{
            status: string;
        }>('SELECT status FROM catalogs WHERE id=?', ident)!;
        if (state.status === 'admitted')
            return { id: ident, status: 'admitted', duplicate: true };
        for (const d of c.definitions)
            this.s.run('UPDATE definitions SET admitted=1 WHERE id=? AND version=?', d.id, d.version);
        this.s.run('UPDATE catalogs SET status=? WHERE id=?', 'admitted', ident);
        this.s.audit('catalog-admitted', { id: ident, reason, issuer_revision: publisher.revision });
        return { id: ident, status: 'admitted', duplicate: false };
    }
    iconForDefinition(d: Definition): IconManifest | undefined { const r = this.s.one<{
        icon_id: string;
        icon_version: number;
    }>('SELECT icon_id,icon_version FROM definition_icons WHERE definition_id=? AND definition_version=?', d.id, d.version); return r ? this.icon(r.icon_id, r.icon_version) : undefined; }
    icon(ident: string, version: number): IconManifest | undefined { const r = this.s.one<{
        manifest: string;
        bytes: Uint8Array;
    }>('SELECT manifest,bytes FROM icons WHERE id=? AND version=?', ident, version); return r ? { ...JSON.parse(r.manifest), data_base64: Buffer.from(r.bytes).toString('base64') } as IconManifest : undefined; }
    iconManifests() { return this.s.all<{
        manifest: string;
    }>('SELECT manifest FROM icons ORDER BY id,version').map(x => JSON.parse(x.manifest) as Omit<IconManifest, 'data_base64'>); }
}
