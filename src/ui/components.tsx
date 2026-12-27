import { h, Fragment, useEffect, useRef } from './react.js';
import type { VNode } from './react.js';
import type { IconManifest, Track } from './models.js';
export function Icon({ name, size = 20 }: {
    name: string;
    size?: number;
}) {
    const paths: Record<string, string> = { home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z', skills: 'M4 20V9m8 11V4m8 16v-7M1 9h6M9 4h6m2 9h6', award: 'm12 2 3 3 4 1 1 4-1 4-4 1-3 3-3-3-4-1-1-4 1-4 4-1Z M7 16v6l5-3 5 3v-6', activity: 'M3 12h4l3-8 4 16 3-8h4', catalog: 'M4 3h14a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V3Zm0 14h16M8 7h8M8 11h5', exchange: 'M3 7h16m-4-4 4 4-4 4M21 17H5m4-4-4 4 4 4', person: 'M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M4 22v-3a8 8 0 0 1 16 0v3', connection: 'M9 8 6 5 2 9l3 3M15 16l3 3 4-4-3-3M7 17l10-10', plus: 'M12 5v14M5 12h14', arrow: 'M5 12h14m-6-6 6 6-6 6', check: 'm4 12 5 5L20 6', close: 'm6 6 12 12M6 18 18 6', download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5', shield: 'M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6Z', search: 'M10 17a7 7 0 1 0 0-14 7 7 0 1 0 0 14m5-2 6 6', menu: 'M4 6h16M4 12h16M4 18h16', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18m0 4v5l3 2', lock: 'M6 10h12v11H6Zm3 0V6a3 3 0 0 1 6 0v4', leaf: 'M20 3C8 1 2 6 4 13s12 8 16-10ZM4 20l10-10', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18m0 7v7m0-11v1', refresh: 'M20 7V3l-3 3A8 8 0 1 0 20 15M20 3h-5' };
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] ?? paths.info}/></svg>;
}
export function Badge({ status, children }: {
    status: string;
    children?: unknown;
}) { return <span className={`status status-${status.replace(/[^a-z_-]/g, '')}`}>{children ?? status.replaceAll('_', ' ')}</span>; }
export function Empty({ title, children, action }: {
    title: string;
    children: unknown;
    action?: VNode;
}) { return <section className="empty"><div className="empty-symbol"><Icon name="leaf" size={30}/></div><h2>{title}</h2><p>{children}</p>{action}</section>; }
export function SectionTitle({ title, note, action }: {
    title: string;
    note?: string;
    action?: VNode;
}) { return <div className="section-title"><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{action}</div>; }
export function Art({ icon, locked = false }: {
    icon: IconManifest | null | undefined;
    locked?: boolean;
}) { return icon ? <img className={`badge-art ${locked ? 'art-locked' : ''}`} src={`data:image/png;base64,${icon.data_base64}`} alt={icon.alt} width="88" height="88"/> : <span className="badge-art art-fallback"><Icon name="award" size={42}/></span>; }
export function TrackRow({ track }: {
    track: Track;
}) { return <div className="track-row"><div className="track-heading"><div><h3>{track.title}</h3><p>Practice level {track.level} · rule curve v{track.version}</p></div><strong>{track.xp}<span> XP</span></strong></div><progress aria-label={`${track.title} practice progress`} max={track.next_threshold ?? Math.max(1, track.xp)} value={track.xp}/><div className="track-foot"><span>Practice, not a proficiency score</span><span>{track.next_threshold === null ? 'Final declared level' : `${track.next_threshold - track.xp} XP to level ${track.level + 1}`}</span></div></div>; }
export function When({ date }: {
    date: string;
}) { const d = new Date(date); return <time dateTime={date} title={d.toLocaleString()}>{Number.isNaN(d.valueOf()) ? 'Unknown time' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>; }
export function JsonView({ data }: {
    data: unknown;
}) { return <pre className="json-view" tabIndex={0}>{JSON.stringify(data, null, 2)}</pre>; }
export function Dialog({ title, onClose, children }: {
    title: string;
    onClose: () => void;
    children: unknown;
}) {
    const ref = useRef<HTMLDialogElement | null>(null);
    useEffect(() => { const d = ref.current; if (!d)
        return; d.showModal(); const cancel = (e: Event) => { e.preventDefault(); onClose(); }; d.addEventListener('cancel', cancel); return () => { d.removeEventListener('cancel', cancel); if (d.open)
        d.close(); }; }, []);
    return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title"><div className="dialog-heading"><h2 id="dialog-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close"/></button></div><div className="dialog-content">{children}</div></dialog>;
}
export function Field({ label, children, hint }: {
    label: string;
    children: unknown;
    hint?: string;
}) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
export function Notice({ children, tone = 'muted' }: {
    children: unknown;
    tone?: string;
}) { return <div className={`notice notice-${tone}`}><Icon name={tone === 'good' ? 'check' : 'info'}/><div>{children}</div></div>; }
