import { h, Fragment, useState, useEffect } from './react.js';
import { Dialog, Field, Notice, JsonView, Art, Badge, When } from './components.js';
import { command, rawCommand, request, download, readFile, explain } from './api.js';
function value(form, name) { return String(form.get(name) ?? ''); }
function checked(form, name) { return form.get(name) === 'on'; }
function formData(e) { e.preventDefault(); return new FormData(e.currentTarget); }
export function ActionDialog({ state, workspace: w, actions: a, onClose }) {
    const [error, setError] = useState(''), [busy, setBusy] = useState(false), [result, setResult] = useState(null), [text, setText] = useState(''), [detail, setDetail] = useState(null);
    const profile = w.selected;
    const work = async (fn, close = false) => {
        setBusy(true);
        setError('');
        try {
            const r = await fn();
            setResult(r);
            await a.refresh();
            if (close)
                onClose();
        }
        catch (e) {
            setError(explain(e));
        }
        finally {
            setBusy(false);
        }
    };
    useEffect(() => {
        if (state.kind === 'activity') {
            const row = state.data;
            void command('activity.read', { profile_id: profile, activity_key: row.key }).then(setDetail).catch(e => setError(explain(e)));
        }
        if (state.kind === 'activity-page' || state.kind === 'history-page')
            void command(state.kind === 'activity-page' ? 'activity.list' : 'history.list', { profile_id: profile, offset: state.data, limit: 100, expected_revision: w.personal?.state_revision }).then(setResult).catch(e => setError(explain(e)));
        if (state.kind === 'issuer') {
            const old = state.data;
            setText(JSON.stringify(old ? { id: old.id, label: old.label, status: old.status, roles: old.roles, auto_accept: old.auto_accept, profile_ids: old.profile_ids, activity_types: old.activity_types, reason: '', expected_revision: old.revision } : { id: 'personal.local', label: 'My local activity records', status: 'admitted', roles: ['activity'], auto_accept: false, profile_ids: [], activity_types: [], reason: '' }, null, 2));
        }
    }, []);
    const load = (e, max) => {
        const f = e.target.files?.[0];
        if (f)
            void readFile(f, max).then(setText).catch(e => setError(explain(e)));
    };
    const submit = (fn, close = true) => (e) => { const f = formData(e); void work(() => fn(f), close); };
    const reason = h(Field, { label: "Reason" },
        h("textarea", { name: "reason", required: true, maxLength: 1000, placeholder: "Explain the review or correction. This remains in history.", rows: 3 }));
    const buttons = (label, preview) => h("div", { className: "dialog-actions" },
        h("button", { type: "button", className: "button", onClick: onClose }, "Cancel"),
        preview && h("button", { type: "button", className: "button", disabled: busy, onClick: preview }, "Preview / dry run"),
        h("button", { className: "button primary", disabled: busy }, busy ? 'Working…' : label));
    let content;
    if (state.kind === 'profile')
        content = h("form", { onSubmit: submit(f => command('profile.create', { label: value(f, 'label'), synthetic: checked(f, 'synthetic') })) },
            h(Notice, null, "Create a stable, explicitly unlinked profile. Matching display names will not merge people."),
            h(Field, { label: "Display name" },
                h("input", { name: "label", maxLength: 120, autoFocus: true, required: true, placeholder: "Your preferred name" })),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "synthetic" }),
                "This is a synthetic test profile, not a real person."),
            buttons('Create profile'));
    else if (state.kind === 'binding')
        content = h("form", { onSubmit: submit(f => command('profile.bind', { profile_id: profile, authority: value(f, 'authority'), external_id: value(f, 'external_id'), reason: value(f, 'reason'), ...(value(f, 'replace') ? { replace_binding_id: value(f, 'replace') } : {}) })) },
            h(Notice, { tone: "amber" }, "Verify the person at the source. A device, shared folder or item owner does not establish identity. Existing history will not be reassigned."),
            h(Field, { label: "Canonical authority" },
                h("input", { name: "authority", required: true, defaultValue: "mcp-mastery-passport" })),
            h(Field, { label: "Existing canonical subject ID" },
                h("input", { name: "external_id", required: true, placeholder: "mps_\u2026" })),
            h(Field, { label: "Prior binding ID (only when replacing)" },
                h("input", { name: "replace", placeholder: "binding_\u2026" })),
            reason,
            buttons('Record reviewed mapping'));
    else if (state.kind === 'share')
        content = h("form", { onSubmit: submit(f => command('share.create', { profile_id: profile, audience: value(f, 'audience'), scopes: ['progress', 'achievements', 'assessments', 'activity-references'].filter(s => checked(f, s)), track_ids: f.getAll('track').map(String), include_name: checked(f, 'include_name'), expires_at: value(f, 'expires') ? new Date(value(f, 'expires')).toISOString() : null })) },
            h(Field, { label: "Who is this for?" },
                h("input", { name: "audience", required: true, maxLength: 160, placeholder: "Electronic Recipes on this computer" })),
            h("fieldset", null,
                h("legend", null, "Allowed information"),
                ['progress', 'achievements', 'assessments', 'activity-references'].map(s => h("label", { key: s, className: "check" },
                    h("input", { type: "checkbox", name: s, defaultChecked: s === 'progress' || s === 'achievements' }),
                    s.replaceAll('-', ' ')))),
            h("fieldset", null,
                h("legend", null, "Tracks (none selected means all currently available tracks)"),
                w.personal?.tracks.map(t => h("label", { className: "check", key: t.id },
                    h("input", { type: "checkbox", name: "track", value: t.id, defaultChecked: true }),
                    t.title))),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "include_name" }),
                "Include the person's display name"),
            h(Field, { label: "Optional expiry" },
                h("input", { type: "datetime-local", name: "expires" })),
            h(Notice, null, "No profile is published. This grant permits an explicit JSON export. Offline copies cannot be recalled."),
            buttons('Create sharing grant'));
    else if (state.kind === 'definition') {
        const d = state.data;
        const icon = state.icon ?? w.icons.find(x => x.id === d.icon_id);
        content = h(Fragment, null,
            h("div", { className: "definition-hero" },
                h(Art, { icon: icon }),
                h("div", null,
                    h(Badge, { status: d.kind }),
                    h("h3", null, d.title),
                    h("p", null, d.description))),
            h("dl", { className: "facts" },
                h("dt", null, "Identity"),
                h("dd", null,
                    d.id,
                    " \u00B7 v",
                    d.version),
                h("dt", null, "Owner / issuer"),
                h("dd", null, d.issuer_id),
                h("dt", null, "Evidence expected"),
                h("dd", null, d.evidence_expectation),
                d.rule && h(Fragment, null,
                    h("dt", null, "Practice reward"),
                    h("dd", null,
                        d.rule.points,
                        " XP, in ",
                        w.definitions.find(x => x.id === d.rule?.track_id)?.title ?? d.rule.track_id),
                    h("dt", null, "Required state"),
                    h("dd", null,
                        d.rule.minimum_review,
                        " \u00B7 at least ",
                        d.rule.minimum_evidence,
                        " evidence reference(s)"),
                    h("dt", null, "Prerequisites"),
                    h("dd", null, d.rule.prerequisites.length ? d.rule.prerequisites.map(id => w.definitions.find(x => x.id === id)?.title ?? id).join(', ') : 'None'),
                    h("dt", null, "Repeatability"),
                    h("dd", null, d.rule.repeatable ? `Up to ${d.rule.max_awards} distinct practice occurrences` : 'One award per person'))),
            d.canonical_ref && h(Notice, null,
                "Canonical skill reference: ",
                d.canonical_ref.authority,
                " / ",
                d.canonical_ref.id,
                ". This local definition does not replace that authority."),
            h("details", null,
                h("summary", null, "Exact definition and policy"),
                h(JsonView, { data: d })),
            icon && h("small", { className: "subtle" },
                "Art: ",
                icon.attribution,
                " \u00B7 ",
                icon.license,
                " \u00B7 ",
                icon.width,
                " \u00D7 ",
                icon.height,
                " \u00B7 ",
                icon.sha256),
            h("div", { className: "dialog-actions" },
                h("button", { className: "button", onClick: () => download('definition.json', { schema_version: 1, definition: d }) }, "Export definition"),
                h("button", { className: "button primary", onClick: onClose }, "Done")));
    }
    else if (state.kind === 'activity') {
        const row = detail ?? state.data;
        const evaluate = () => void work(() => command('rules.evaluate', { profile_id: profile, activity_key: row.key, rule_id: row.body.rule_ref.id, version: row.body.rule_ref.version }));
        content = h(Fragment, null,
            h("div", { className: "button-row" },
                h(Badge, { status: row.state }),
                h(Badge, { status: row.effective_review })),
            h("h3", null, row.body.summary),
            h("dl", { className: "facts" },
                h("dt", null, "Origin"),
                h("dd", null,
                    row.body.origin.producer,
                    " / ",
                    row.body.origin.activity_id,
                    " / ",
                    row.body.origin.occurrence_id),
                h("dt", null, "Performer"),
                h("dd", null,
                    row.body.performer.authority,
                    " / ",
                    row.body.performer.id),
                h("dt", null, "Source revision"),
                h("dd", null, row.revision),
                h("dt", null, "Claimed review"),
                h("dd", null, row.body.review_state),
                h("dt", null, "Effective review"),
                h("dd", null, row.effective_review),
                h("dt", null, "Evidence references"),
                h("dd", null,
                    row.body.evidence.length,
                    " \u00B7 photographs stay with their source owner")),
            h("div", { className: "button-row" },
                row.state === 'pending' && h("button", { className: "button primary", onClick: () => a.open({ kind: 'review', title: 'Review this activity', data: row }) }, "Review claim"),
                h("button", { className: "button", onClick: evaluate }, "Check eligibility"),
                h("button", { className: "button", onClick: () => a.open({ kind: 'apply', title: 'Evaluate or reassess an award', data: row }) }, "Apply / reassess"),
                row.state !== 'retracted' && h("button", { className: "button danger", onClick: () => a.open({ kind: 'correct', title: 'Correct source activity', data: row }) }, "Correct source"),
                h("button", { className: "button", onClick: () => download('source-activity.json', row.body) }, "Export original event")),
            h("details", null,
                h("summary", null, "Record, reviews and correction history"),
                h(JsonView, { data: row })));
    }
    else if (state.kind === 'review') {
        const row = state.data;
        content = h("form", { onSubmit: submit(f => command('activity.review', { profile_id: profile, activity_key: row.key, decision: value(f, 'decision'), review_kind: value(f, 'review_kind'), reason: value(f, 'reason') })) },
            h("h3", null, row.body.summary),
            h(Notice, null, "Accepting a claim does not verify it. Choose performance review only after inspecting the attributable work and evidence."),
            h(Field, { label: "Decision" },
                h("select", { name: "decision" },
                    h("option", { value: "accept" }, "Accept"),
                    h("option", { value: "reject" }, "Reject"))),
            h(Field, { label: "Review basis" },
                h("select", { name: "review_kind" },
                    h("option", { value: "claim" }, "Record the claim without upgrading it"),
                    h("option", { value: "performance" }, "I reviewed the performance and evidence"))),
            reason,
            buttons('Record review'));
    }
    else if (state.kind === 'correct') {
        const row = state.data;
        content = h("form", { onSubmit: submit(f => {
                const mode = value(f, 'action');
                const base = { profile_id: profile, activity_key: row.key, expected_revision: row.revision, action: mode, reason: value(f, 'reason'), review_kind: value(f, 'review_kind') };
                return mode === 'retract' ? command('activity.correct', base) : rawCommand('activity.correct', JSON.stringify(base).slice(0, -1) + `,"replacement":${text}}`);
            }) },
            h(Notice, { tone: "amber" }, "Retraction reverses this activity's awards and dependent awards. Original events, evidence references and reviews remain readable. Supersession requires the same underlying activity identity and a newer source revision."),
            h(Field, { label: "Correction" },
                h("select", { name: "action" },
                    h("option", { value: "retract" }, "Retract this source activity"),
                    h("option", { value: "supersede" }, "Supersede with a corrected source event"))),
            reason,
            h(Field, { label: "Replacement event JSON (supersession only)" },
                h("textarea", { rows: 8, value: text, onChange: (e) => setText(e.target.value), placeholder: "Paste the complete corrected, versioned activity." })),
            h(Field, { label: "Replacement review basis" },
                h("select", { name: "review_kind" },
                    h("option", { value: "claim" }, "Pending claim, no verification upgrade"),
                    h("option", { value: "performance" }, "I reviewed the corrected performance"))),
            buttons('Apply correction'));
    }
    else if (state.kind === 'apply') {
        const row = state.data;
        content = h("form", { onSubmit: submit(f => command('rules.apply', { profile_id: profile, activity_key: row.key, rule_id: value(f, 'rule_id'), version: Number(value(f, 'version')), reason: value(f, 'reason'), reassess: checked(f, 'reassess') })) },
            h(Notice, null, "An active award cannot be minted twice by selecting a newer rule version. Reassessment of a revoked effect is explicit and preserves history."),
            h(Field, { label: "Rule ID" },
                h("input", { name: "rule_id", required: true, defaultValue: row.body.rule_ref.id })),
            h(Field, { label: "Exact rule version" },
                h("input", { type: "number", min: 1, name: "version", required: true, defaultValue: row.body.rule_ref.version })),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "reassess" }),
                "Explicitly reassess a previously revoked award slot"),
            reason,
            buttons('Evaluate and apply'));
    }
    else if (state.kind === 'revoke' || state.kind === 'revoke-share') {
        const isShare = state.kind === 'revoke-share';
        const data = state.data;
        content = h("form", { onSubmit: submit(f => command(isShare ? 'share.revoke' : 'awards.revoke', { profile_id: profile, [isShare ? 'share_id' : 'effect_id']: data.id, reason: value(f, 'reason') })) },
            h(Notice, { tone: "amber" }, isShare ? 'Future exports stop. Files already copied elsewhere cannot be recalled.' : 'This app-owned award and awards depending on it will be reversed, not deleted.'),
            reason,
            buttons('Confirm revocation'));
    }
    else if (state.kind === 'admit') {
        const c = state.data;
        content = h("form", { onSubmit: submit(f => command('catalog.admit', { catalog_id: c.id, reason: value(f, 'reason') })) },
            h(Notice, null, "Review the definition meanings, rule limits, issuer and artwork rights. The issuer must first have an admitted catalog role in Profiles & privacy."),
            h("p", null,
                c.issuer_id,
                " \u00B7 revision ",
                c.revision),
            reason,
            buttons('Admit catalog'));
    }
    else if (state.kind === 'issuer')
        content = h("form", { onSubmit: (e) => { e.preventDefault(); void work(() => rawCommand('issuer.configure', `{"issuer":${text}}`), true); } },
            h(Notice, { tone: "amber" }, "This is a local trust policy, not authentication. Leave auto_accept false unless the exact profiles, activity types and source-attestation workflow have been reviewed. Existing policies require their expected revision."),
            h(Field, { label: "Issuer policy JSON" },
                h("textarea", { rows: 17, value: text, spellCheck: false, onChange: (e) => setText(e.target.value) })),
            buttons('Save reviewed policy', () => void work(() => rawCommand('issuer.configure', `{"issuer":${text}}`, { dry_run: true }))));
    else if (state.kind.startsWith('import-')) {
        const kind = state.kind.slice(7), field = kind === 'activity' ? 'activity' : kind === 'catalog' ? 'catalog' : 'snapshot';
        const extras = (f) => kind === 'mastery' ? { profile_id: profile, observed_at: value(f, 'observed_at'), source_revision: value(f, 'source_revision'), consent: checked(f, 'consent') } : kind === 'activity' ? { profile_id: profile, source_attested: false } : {};
        const args = (f) => JSON.stringify(extras(f)).slice(0, -1) + `${Object.keys(extras(f)).length ? ',' : ''}${JSON.stringify(field)}:${text}}`;
        content = h("form", { onSubmit: (e) => { const f = formData(e); void work(() => rawCommand(`${kind}.${kind === 'activity' ? 'submit' : 'import'}`, args(f)), true); } },
            h(Notice, null, kind === 'activity' ? 'Original source identity and performer must match the selected profile. Untrusted claims stay pending.' : kind === 'catalog' ? 'Import advertises a candidate. No catalog admission or personal award is implied.' : kind === 'mastery' ? 'Existing snapshot-v1 stays unchanged. Import does not prove current-main runtime qualification or transfer canonical authority.' : 'This will remain a read-only, as-of profile. It cannot overwrite your local award history.'),
            h(Field, { label: "Choose JSON file" },
                h("input", { type: "file", accept: ".json,application/json", onChange: load })),
            h(Field, { label: "Versioned JSON" },
                h("textarea", { required: true, rows: 12, spellCheck: false, value: text, onChange: (e) => setText(e.target.value) })),
            kind === 'mastery' && h(Fragment, null,
                h(Field, { label: "Observed at (RFC3339)" },
                    h("input", { name: "observed_at", required: true, defaultValue: new Date().toISOString() })),
                h(Field, { label: "Exact Mastery source commit, or synthetic-fixture" },
                    h("input", { name: "source_revision", required: true, placeholder: "40-character commit SHA" })),
                h("label", { className: "check" },
                    h("input", { name: "consent", type: "checkbox", required: true }),
                    "I have permission to retain this subject's projection.")),
            h("div", { className: "dialog-actions" },
                h("button", { type: "button", className: "button", onClick: onClose }, "Cancel"),
                h("button", { type: "button", className: "button", disabled: busy, onClick: (e) => { const form = e.currentTarget.form; const f = new FormData(form); void work(() => kind === 'activity' ? rawCommand('activity.submit', args(f), { dry_run: true }) : rawCommand(`${kind}.validate`, `{${JSON.stringify(field)}:${text}}`)); } }, "Validate / preview"),
                h("button", { className: "button primary", disabled: busy }, busy ? 'Working…' : 'Import')));
    }
    else if (state.kind === 'record') {
        const achievements = w.definitions.filter(d => d.kind === 'achievement');
        content = !profile ? h(Notice, null, "Create or select a person before recording an activity.") : h("form", { onSubmit: submit(async (f) => {
                const d = achievements.find(d => d.id === value(f, 'definition'));
                if (!d?.rule)
                    throw new Error('Select an admitted achievement first.');
                const origin = value(f, 'producer');
                if (checked(f, 'admit_issuer') && !w.issuers.some(i => i.id === origin))
                    await command('issuer.configure', { issuer: { id: origin, label: 'Locally reviewed personal activity source', status: 'admitted', roles: ['activity'], auto_accept: false, profile_ids: [], activity_types: [], reason: 'Owner explicitly admitted a local source for manually reviewed practice. No automatic trust.' } });
                const occurrence = value(f, 'occurrence'), date = new Date(value(f, 'occurred_at'));
                const ref = value(f, 'evidence');
                const activity = { format: 'nobodyworld.skill-progression.activity', schema_version: 1, subject: { authority: 'app-skill-progression', id: profile }, performer: { authority: 'app-skill-progression', id: profile }, producer: origin, producer_revision: 'manual-intake-v1', event_id: `event_${crypto.randomUUID()}`, event_revision: 1, origin: { producer: origin, activity_id: value(f, 'activity_id'), occurrence_id: occurrence, revision: 1 }, source: { object_id: value(f, 'source'), revision: value(f, 'source_revision') }, occurred_at: date.toISOString(), review_state: 'self_reported', activity_type: d.rule.activity_types[0], summary: value(f, 'summary'), facts: { result_confirmed: checked(f, 'result_confirmed'), ...(d.rule.required_facts.board_confirmed !== undefined ? { board_confirmed: checked(f, 'board_confirmed') } : {}) }, evidence: ref ? [{ owner: origin, object_id: ref, revision: '1', validity: 'active', kind: 'observation' }] : [], rule_ref: { id: d.id, version: d.version }, consent: checked(f, 'consent'), forwarded_by: [] };
                return command('activity.submit', { profile_id: profile, activity });
            }) },
            h(Notice, null, "Manual intake records a self-reported claim for the selected performer. Prefer the originating app's JSON export when available; do not recreate the same achievement here."),
            h(Field, { label: "Activity / achievement" },
                h("select", { name: "definition", required: true }, achievements.map(d => h("option", { key: d.id, value: d.id },
                    d.title,
                    " \u00B7 v",
                    d.version)))),
            h(Field, { label: "What did you do?" },
                h("input", { name: "summary", required: true, maxLength: 300, placeholder: "Describe the actual activity, not an intended result" })),
            h("div", { className: "form-grid" },
                h(Field, { label: "Originating producer" },
                    h("input", { name: "producer", required: true, defaultValue: "personal.local" })),
                h(Field, { label: "Canonical activity ID" },
                    h("input", { name: "activity_id", required: true, defaultValue: `practice_${crypto.randomUUID()}` })),
                h(Field, { label: "Practice occurrence ID" },
                    h("input", { name: "occurrence", required: true, defaultValue: "attempt-1" })),
                h(Field, { label: "Source object ID" },
                    h("input", { name: "source", required: true, placeholder: "project-or-test-record" })),
                h(Field, { label: "Source revision" },
                    h("input", { name: "source_revision", required: true, defaultValue: "1" })),
                h(Field, { label: "Occurred at" },
                    h("input", { type: "datetime-local", name: "occurred_at", required: true, defaultValue: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) }))),
            h(Field, { label: "Evidence object reference (optional)" },
                h("input", { name: "evidence", placeholder: "Opaque source-owned record ID, not a path or photograph" })),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "result_confirmed" }),
                "I report that the activity's intended result was observed."),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "board_confirmed" }),
                "For microcontroller work: I confirmed the board identity."),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "admit_issuer", defaultChecked: true }),
                "Admit a previously unknown manual source for human-reviewed intake only."),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "consent", required: true }),
                "I permit these minimal references to be retained for this profile."),
            buttons('Record pending activity'));
    }
    else if (state.kind === 'backup')
        content = h("form", { onSubmit: (e) => {
                const f = formData(e);
                void work(async () => {
                    if (!checked(f, 'confirm'))
                        throw new Error('Confirm the private backup scope.');
                    const b = await request('/api/backup', { confirm_all_profiles: true });
                    download('skill-progression-private-backup.json', b);
                    return { backup: 'exported', scope: 'all-local-profiles', encryption: 'none', safe_storage: 'owner responsibility' };
                });
            } },
            h(Notice, { tone: "amber" }, "This file contains all local profiles, private review history, issuer policies and evidence references. Store it privately. It is not an audience-scoped sharing file."),
            h("label", { className: "check" },
                h("input", { name: "confirm", type: "checkbox", required: true }),
                "I understand and want a private backup of every local profile."),
            buttons('Export private backup'));
    else if (state.kind === 'restore')
        content = h("form", { onSubmit: (e) => { const f = formData(e); void work(() => request('/api/restore', `{"backup":${text},"target":${JSON.stringify(value(f, 'target'))},"dry_run":${checked(f, 'preview')}}`, true)); } },
            h(Notice, null, "Restore only to a new, explicit absolute data directory. Existing data is never replaced. The restored workspace is not automatically selected; restart with its --data-dir after inspection."),
            h(Field, { label: "Private backup file" },
                h("input", { type: "file", accept: ".json", required: true, onChange: (e) => load(e, 48 * 1024 * 1024) })),
            h(Field, { label: "New absolute data directory" },
                h("input", { name: "target", required: true, placeholder: "C:\\Samples\\Demo\\Documents\\SkillProgression-Restored" })),
            h("label", { className: "check" },
                h("input", { type: "checkbox", name: "preview", defaultChecked: true }),
                "Preview only (container integrity; database recovery not executed)"),
            buttons('Validate / restore'));
    else if (state.kind === 'received') {
        const s = state.data;
        content = h(Fragment, null,
            h(Notice, null,
                "Read-only profile for ",
                s.audience,
                ". As of ",
                h(When, { date: s.source.as_of }),
                ". Coverage: ",
                s.coverage.status,
                ". Offline revocation status is unknown."),
            h("h3", null, s.subject.display_name ?? s.subject.id),
            s.tracks.map(t => h("div", { className: "received-track", key: t.id },
                h("strong", null, t.title),
                h("span", null,
                    t.xp,
                    " XP \u00B7 practice level ",
                    t.level))),
            h("div", { className: "achievement-strip" }, s.achievements.map(x => h("div", { className: "achievement-mini", key: `${x.id}@${x.version}` },
                h(Art, { icon: s.icons.find(i => i.id === x.icon_id && i.version === x.icon_version), locked: x.status !== 'earned' }),
                h("strong", null, x.title),
                h(Badge, { status: x.status })))),
            h("details", null,
                h("summary", null, "Source-bound profile JSON"),
                h(JsonView, { data: s })),
            h("button", { className: "button", onClick: () => download('received-profile.json', s) }, "Export unchanged snapshot"));
    }
    else
        content = h(JsonView, { data: state.data });
    return h(Dialog, { title: state.title, onClose: onClose },
        error && h("div", { className: "error", role: "alert" }, error),
        content,
        result !== null && h("section", { className: "operation-result" },
            h("h3", null, "Operation result"),
            h(JsonView, { data: result })));
}
