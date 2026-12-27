import type { VNode } from './react.js';
import type { IconManifest, Track } from './models.js';
export declare function Icon({ name, size }: {
    name: string;
    size?: number;
}): JSX.Element;
export declare function Badge({ status, children }: {
    status: string;
    children?: unknown;
}): JSX.Element;
export declare function Empty({ title, children, action }: {
    title: string;
    children: unknown;
    action?: VNode;
}): JSX.Element;
export declare function SectionTitle({ title, note, action }: {
    title: string;
    note?: string;
    action?: VNode;
}): JSX.Element;
export declare function Art({ icon, locked }: {
    icon: IconManifest | null | undefined;
    locked?: boolean;
}): JSX.Element;
export declare function TrackRow({ track }: {
    track: Track;
}): JSX.Element;
export declare function When({ date }: {
    date: string;
}): JSX.Element;
export declare function JsonView({ data }: {
    data: unknown;
}): JSX.Element;
export declare function Dialog({ title, onClose, children }: {
    title: string;
    onClose: () => void;
    children: unknown;
}): JSX.Element;
export declare function Field({ label, children, hint }: {
    label: string;
    children: unknown;
    hint?: string;
}): JSX.Element;
export declare function Notice({ children, tone }: {
    children: unknown;
    tone?: string;
}): JSX.Element;
