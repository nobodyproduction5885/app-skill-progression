import { h, Fragment, useState, useEffect } from './react.js';
import { command, request, setSession, explain } from './api.js';
import { Icon, Notice } from './components.js';
import { PageContent } from './pages.js';
import { ActionDialog } from './dialogs.js';
import type { Workspace, Page, DialogState, Personal, Profile, Actions, IconManifest } from './models.js';
const empty: Workspace = { profiles: [], selected: null, personal: null, definitions: [], catalogs: [], issuers: [], activities: [], activityTotal: 0, activityNext: null, shares: [], received: [], history: [], historyNext: null, effects: [], icons: [] };
const nav: {
    id: Page;
    label: string;
    icon: string;
}[] = [{ id: 'overview', label: 'Overview', icon: 'home' }, { id: 'skills', label: 'Skills & tracks', icon: 'skills' }, { id: 'achievements', label: 'Achievements', icon: 'award' }, { id: 'activity', label: 'Activity & review', icon: 'activity' }, { id: 'catalog', label: 'Catalog & icons', icon: 'catalog' }, { id: 'exchange', label: 'Exchange', icon: 'exchange' }, { id: 'profiles', label: 'Profiles & privacy', icon: 'person' }, { id: 'connections', label: 'Organization & utility', icon: 'connection' }];
export function App() {
    const [w, setW] = useState<Workspace>(empty), [page, setPage] = useState<Page>('overview'), [dialog, setDialog] = useState<DialogState | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [connected, setConnected] = useState(false), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [menu, setMenu] = useState(false);
    const refresh = async () => {
        const list = await command<{
            profiles: Profile[];
            selected_profile: string | null;
        }>('profile.list');
        const selected = list.selected_profile;
        const [discovery, catalogs, issuers, received, manifest] = await Promise.all([command<{
                definitions: Workspace['definitions'];
            }>('catalog.discover'), command<Workspace['catalogs']>('catalog.list'), command<Workspace['issuers']>('issuer.list'), command<Workspace['received']>('snapshot.list'), command<Omit<IconManifest, 'data_base64'>[]>('icons.list')]);
        const icons = await Promise.all(manifest.map(m => command<IconManifest>('icons.read', { icon_id: m.id, version: m.version })));
        const next = { ...empty, profiles: list.profiles, selected, definitions: discovery.definitions, catalogs, issuers, received, icons };
        if (selected) {
            const [personal, activity, shares, history, effects] = await Promise.all([command<Personal>('profile.read', { profile_id: selected }), command<{
                    items: Workspace['activities'];
                    total: number;
                    next_offset: number | null;
                }>('activity.list', { profile_id: selected }), command<Workspace['shares']>('share.list', { profile_id: selected }), command<{
                    items: Workspace['history'];
                    next_offset: number | null;
                }>('history.list', { profile_id: selected, limit: 30 }), command<Workspace['effects']>('awards.list', { profile_id: selected })]);
            Object.assign(next, { personal, activities: activity.items, activityTotal: activity.total, activityNext: activity.next_offset, shares, history: history.items, historyNext: history.next_offset, effects });
        }
        setW(next);
        setError('');
    };
    const connect = async () => { setLoading(true); try {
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
    } };
    useEffect(() => { void connect(); }, []);
    useEffect(() => { if (!notice)
        return; const t = setTimeout(() => setNotice(''), 6000); return () => clearTimeout(t); }, [notice]);
    const actions: Actions = { open: d => setDialog(d), refresh, navigate: p => { setPage(p); setMenu(false); window.scrollTo({ top: 0 }); }, run: async (label, work) => { if (busy)
            return; setBusy(true); setError(''); try {
            await work();
            await refresh();
            setNotice(label);
        }
        catch (e) {
            setError(explain(e));
        }
        finally {
            setBusy(false);
        } } };
    if (!connected)
        return <main className="connect-screen"><div className="brand"><span className="brand-mark"><Icon name="leaf" size={27}/></span><span>Skill Progression</span></div><h1>{loading ? 'Opening your local workspace…' : 'Connect to your local session'}</h1><p>Start the app with <code>node run.mjs</code>, then open its private URL in Microsoft Edge. The session token remains on this computer.</p>{error && <div className="error" role="alert">{error}</div>}{!loading && <form onSubmit={(e: Event) => { e.preventDefault(); const f = new FormData(e.currentTarget as HTMLFormElement); try {
            setSession(String(f.get('token') ?? ''));
            void connect();
        }
        catch (e) {
            setError(explain(e));
        } }}><label className="field"><span>Session token from the terminal</span><input type="password" name="token" required autoComplete="off" minLength={64} maxLength={64}/></label><button className="button primary">Connect</button></form>}</main>;
    return <div className="app"><aside className={`sidebar ${menu ? 'mobile-open' : ''}`}><div className="brand"><span className="brand-mark"><Icon name="leaf" size={25}/></span><span>Skill<br />Progression</span><button className="icon-button mobile-only" aria-label="Close navigation" onClick={() => setMenu(false)}><Icon name="close"/></button></div><nav aria-label="Main navigation">{nav.map(n => <button key={n.id} className={`nav-item ${page === n.id ? 'active' : ''}`} aria-current={page === n.id ? 'page' : undefined} aria-label={n.label} aria-describedby={n.id === 'activity' && !!w.personal?.counts.pending ? 'activity-review-pending-description' : undefined} onClick={() => actions.navigate(n.id)}><Icon name={n.icon}/><span>{n.label}</span>{n.id === 'activity' && !!w.personal?.counts.pending && <span id="activity-review-pending-description" className="nav-count">{w.personal.counts.pending}<span className="sr-only"> pending reviews</span></span>}</button>)}</nav><div className="sidebar-foot"><div className="local-label"><span className="local-dot"/>Local &amp; private</div><p>Your progress belongs<br />to you, not an application.</p><small>Offline source edition · 0.1.0</small></div></aside><div className="main-shell"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-only" aria-label="Open navigation" onClick={() => setMenu(true)}><Icon name="menu"/></button><span className="breadcrumb">Personal workspace<span>/</span>{nav.find(n => n.id === page)?.label}</span></div><div className="topbar-actions"><button className="icon-button" aria-label="Refresh workspace" disabled={busy} onClick={() => void actions.run('Workspace refreshed', async () => { })}><Icon name="refresh"/></button><label className="profile-select"><Icon name="person" size={18}/><span className="sr-only">Active profile</span><select aria-label="Active profile" value={w.selected ?? ''} onChange={(e: Event) => void actions.run('Profile selected', () => command('profile.select', { profile_id: (e.target as HTMLSelectElement).value }))}>{!w.selected && <option value="">No profile selected</option>}{w.profiles.map(p => <option key={p.id} value={p.id}>{p.label}{p.synthetic ? ' (demo)' : ''}</option>)}</select></label></div></header><main id="main-content" className="content" aria-busy={busy}>{error && <div className="error" role="alert">{error}<button className="text-button" onClick={() => setError('')}>Dismiss</button></div>}<PageContent page={page} workspace={w} actions={actions}/><footer className="content-footer"><span>One person. Many ways to grow.</span><span>Evidence ≠ assessment ≠ XP</span></footer></main></div>{notice && <div className="toast" role="status"><Icon name="check"/>{notice}</div>}{dialog && <ActionDialog key={`${dialog.kind}:${dialog.title}`} state={dialog} workspace={w} actions={actions} onClose={() => setDialog(null)}/>}</div>;
}
