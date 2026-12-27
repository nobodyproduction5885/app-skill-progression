import { randomUUID } from 'node:crypto';
import { Storage } from './storage.js';
import { ensure } from './errors.js';
import * as V from './validation.js';
import type { Profile } from './types.js';
export class Identity {
    constructor(readonly s: Storage) { }
    profile(ident: string): Profile { const r = this.s.one<Omit<Profile, 'synthetic'> & {
        synthetic: number;
    }>('SELECT * FROM profiles WHERE id=?', ident); ensure(r, 'PROFILE_NOT_FOUND', 'Choose an existing profile.'); return { ...r, synthetic: !!r.synthetic }; }
    list() { return this.s.all<Omit<Profile, 'synthetic'> & {
        synthetic: number;
    }>('SELECT * FROM profiles ORDER BY created_at,id').map(r => ({ ...r, synthetic: !!r.synthetic })); }
    create(label: string, synthetic = false) { V.text(label, 'label', 120); V.bool(synthetic, 'synthetic'); const p: Profile = { id: `sp_${randomUUID()}`, label: label.trim(), synthetic, created_at: this.s.now() }; this.s.run('INSERT INTO profiles VALUES(?,?,?,?)', p.id, p.label, synthetic ? 1 : 0, p.created_at); this.select(p.id); this.s.audit('profile-created', { id: p.id, synthetic }, p.id); return p; }
    select(ident: string) { this.profile(ident); this.s.run('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', 'selected_profile', ident); return { selected_profile: ident }; }
    selected() { return this.s.one<{
        value: string;
    }>('SELECT value FROM meta WHERE key=?', 'selected_profile')?.value ?? null; }
    bindings(profile: string) { this.profile(profile); return this.s.all('SELECT * FROM bindings WHERE profile_id=? ORDER BY created_at,id', profile); }
    bind(profile: string, authority: string, externalId: string, reason: string, replaceId?: string) {
        this.profile(profile);
        V.id(authority);
        V.id(externalId);
        V.text(reason, 'reason', 1000);
        ensure(authority !== 'app-skill-progression', 'LOCAL_IDENTITY', 'Local identity is immutable; external mappings do not replace it.');
        const existing = this.s.one<{
            id: string;
            external_id: string;
        }>('SELECT id,external_id FROM bindings WHERE profile_id=? AND authority=? AND state=?', profile, authority, 'active');
        if (existing?.external_id === externalId)
            return { binding_id: existing.id, duplicate: true };
        if (existing) {
            ensure(replaceId === existing.id, 'MAPPING_REVIEW_REQUIRED', 'Replacing an identity mapping requires its exact prior binding ID.', 4);
            this.s.run('UPDATE bindings SET state=? WHERE id=?', 'replaced', existing.id);
        }
        ensure(!this.s.one('SELECT id FROM bindings WHERE authority=? AND external_id=? AND state=?', authority, externalId, 'active'), 'SUBJECT_ALREADY_MAPPED', 'That subject is already mapped to another profile.', 4);
        const ident = `binding_${randomUUID()}`;
        this.s.run('INSERT INTO bindings VALUES(?,?,?,?,?,?,?)', ident, profile, authority, externalId, 'active', reason, this.s.now());
        this.s.audit('identity-mapping-reviewed', { id: ident, authority, external_id: externalId, replaces: existing?.id ?? null, reason, historical_records: 'unchanged' }, profile);
        return { binding_id: ident, duplicate: false, historical_records: 'unchanged; inspect old evidence before reassessment' };
    }
    matches(profile: string, r: {
        authority: string;
        id: string;
    }) { this.profile(profile); return (r.authority === 'app-skill-progression' && r.id === profile) || !!this.s.one('SELECT id FROM bindings WHERE profile_id=? AND authority=? AND external_id=? AND state=?', profile, r.authority, r.id, 'active'); }
    requireSubject(profile: string, r: {
        authority: string;
        id: string;
    }) { ensure(this.matches(profile, r), 'WRONG_SUBJECT', 'Subject or performer does not match the explicitly selected profile.', 4); }
}
