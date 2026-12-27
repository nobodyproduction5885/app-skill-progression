import { h, useState, useEffect } from './react.js';
import { command, request, setSession, explain } from './api.js';
import { Icon } from './components.js';
import { PageContent } from './pages.js';
import { ActionDialog } from './dialogs.js';
const empty = { profiles: [], selected: null, personal: null, definitions: [], catalogs: [], issuers: [], activities: [], activityTotal: 0, activityNext: null, shares: [], received: [], history: [], historyNext: null, effects: [], icons: [] };
const nav = [{ id: 'overview', label: 'Overview', icon: 'home' }, { id: 'skills', label: 'Skills & tracks', icon: 'skills' }, { id: 'achievements', label: 'Achievements', icon: 'award' }, { id: 'activity', label: 'Activity & review', icon: 'activity' }, { id: 'catalog', label: 'Catalog & icons', icon: 'catalog' }, { id: 'exchange', label: 'Exchange', icon: 'exchange' }, { id: 'profiles', label: 'Profiles & privacy', icon: 'person' }, { id: 'connections', label: 'Organization & utility', icon: 'connection' }];
export function App() {
    const [w, setW] = useState(empty), [page, setPage] = useState('overview'), [dialog, setDialog] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [connected, setConnected] = useState(false), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [menu, setMenu] = useState(false);
    const refresh = async () => {
        const list = await command('profile.list');
        const selected = list.selected_profile;
        const [discovery, catalogs, issuers, received, manifest] = await Promise.all([command('catalog.discover'), command('catalog.list'), command('issuer.list'), command('snapshot.list'), command('icons.list')]);
        const icons = await Promise.all(manifest.map(m => command('icons.read', { icon_id: m.id, version: m.version })));
        const next = { ...empty, profiles: list.profiles, selected, definitions: discovery.definitions, catalogs, issuers, received, icons };
        if (selected) {
            const [personal, activity, shares, history, effects] = await Promise.all([command('profile.read', { profile_id: selected }), command('activity.list', { profile_id: selected }), command('share.list', { profile_id: selected }), command('history.list', { profile_id: selected, limit: 30 }), command('awards.list', { profile_id: selected })]);
            Object.assign(next, { personal, activities: activity.items, activityTotal: activity.total, activityNext: activity.next_offset, shares, history: history.items, historyNext: history.next_offset, effects });
        }
        setW(next);
        setError('');
    };
    const connect = async () => {
        setLoading(true);
        try {
            await request('/api/session', {});
            await refresh();
            setConnected(true);
        }
        catch (e) {
            setError(explain(e));
            setConnected(false);
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => { void connect(); }, []);
    useEffect(() => {
        if (!notice)
            return;
        const t = setTimeout(() => setNotice(''), 6000);
        return () => clearTimeout(t);
    }, [notice]);
    const actions = { open: d => setDialog(d), refresh, navigate: p => { setPage(p); setMenu(false); window.scrollTo({ top: 0 }); }, run: async (label, work) => {
            if (busy)
                return;
            setBusy(true);
            setError('');
            try {
                await work();
                await refresh();
                setNotice(label);
            }
            catch (e) {
                setError(explain(e));
            }
            finally {
                setBusy(false);
            }
        } };
    if (!connected)
        return h("main", { className: "connect-screen" },
            h("div", { className: "brand" },
                h("span", { className: "brand-mark" },
                    h(Icon, { name: "leaf", size: 27 })),
                h("span", null, "Skill Progression")),
            h("h1", null, loading ? 'Opening your local workspace…' : 'Connect to your local session'),
            h("p", null,
                "Start the app with ",
                h("code", null, "node run.mjs"),
                ", then open its private URL in Microsoft Edge. The session token remains on this computer."),
            error && h("div", { className: "error", role: "alert" }, error),
            !loading && h("form", { onSubmit: (e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    try {
                        setSession(String(f.get('token') ?? ''));
                        void connect();
                    }
                    catch (e) {
                        setError(explain(e));
                    }
                } },
                h("label", { className: "field" },
                    h("span", null, "Session token from the terminal"),
                    h("input", { type: "password", name: "token", required: true, autoComplete: "off", minLength: 64, maxLength: 64 })),
                h("button", { className: "button primary" }, "Connect")));
    return h("div", { className: "app" },
        h("aside", { className: `sidebar ${menu ? 'mobile-open' : ''}` },
            h("div", { className: "brand" },
                h("span", { className: "brand-mark" },
                    h(Icon, { name: "leaf", size: 25 })),
                h("span", null,
                    "Skill",
                    h("br", null),
                    "Progression"),
                h("button", { className: "icon-button mobile-only", "aria-label": "Close navigation", onClick: () => setMenu(false) },
                    h(Icon, { name: "close" }))),
            h("nav", { "aria-label": "Main navigation" }, nav.map(n => h("button", { key: n.id, className: `nav-item ${page === n.id ? 'active' : ''}`, "aria-current": page === n.id ? 'page' : undefined, "aria-label": n.label, "aria-describedby": n.id === 'activity' && !!w.personal?.counts.pending ? 'activity-review-pending-description' : undefined, onClick: () => actions.navigate(n.id) },
                h(Icon, { name: n.icon }),
                h("span", null, n.label),
                n.id === 'activity' && !!w.personal?.counts.pending && h("span", { id: "activity-review-pending-description", className: "nav-count" },
                    w.personal.counts.pending,
                    h("span", { className: "sr-only" }, " pending reviews"))))),
            h("div", { className: "sidebar-foot" },
                h("div", { className: "local-label" },
                    h("span", { className: "local-dot" }),
                    "Local & private"),
                h("p", null,
                    "Your progress belongs",
                    h("br", null),
                    "to you, not an application."),
                h("small", null, "Offline source edition \u00B7 0.1.0"))),
        h("div", { className: "main-shell" },
            h("header", { className: "topbar" },
                h("div", { className: "topbar-left" },
                    h("button", { className: "icon-button mobile-only", "aria-label": "Open navigation", onClick: () => setMenu(true) },
                        h(Icon, { name: "menu" })),
                    h("span", { className: "breadcrumb" },
                        "Personal workspace",
                        h("span", null, "/"),
                        nav.find(n => n.id === page)?.label)),
                h("div", { className: "topbar-actions" },
                    h("button", { className: "icon-button", "aria-label": "Refresh workspace", disabled: busy, onClick: () => void actions.run('Workspace refreshed', async () => { }) },
                        h(Icon, { name: "refresh" })),
                    h("label", { className: "profile-select" },
                        h(Icon, { name: "person", size: 18 }),
                        h("span", { className: "sr-only" }, "Active profile"),
                        h("select", { "aria-label": "Active profile", value: w.selected ?? '', onChange: (e) => void actions.run('Profile selected', () => command('profile.select', { profile_id: e.target.value })) },
                            !w.selected && h("option", { value: "" }, "No profile selected"),
                            w.profiles.map(p => h("option", { key: p.id, value: p.id },
                                p.label,
                                p.synthetic ? ' (demo)' : '')))))),
            h("main", { id: "main-content", className: "content", "aria-busy": busy },
                error && h("div", { className: "error", role: "alert" },
                    error,
                    h("button", { className: "text-button", onClick: () => setError('') }, "Dismiss")),
                h(PageContent, { page: page, workspace: w, actions: actions }),
                h("footer", { className: "content-footer" },
                    h("span", null, "One person. Many ways to grow."),
                    h("span", null, "Evidence \u2260 assessment \u2260 XP")))),
        notice && h("div", { className: "toast", role: "status" },
            h(Icon, { name: "check" }),
            notice),
        dialog && h(ActionDialog, { key: `${dialog.kind}:${dialog.title}`, state: dialog, workspace: w, actions: actions, onClose: () => setDialog(null) }));
}
