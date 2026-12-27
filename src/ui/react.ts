/** Narrow, typed facade over the exact licensed React runtime in web/vendor.
 * This is an adapter to genuine React, not a substitute implementation.
 * See vendor-lock.json and docs/DEPENDENCIES.md for the offline edition boundary. */
export interface VNode {
    readonly type?: unknown;
    readonly props?: unknown;
}
export type StateSetter<T> = (value: T | ((previous: T) => T)) => void;
interface ReactRuntime {
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => VNode;
    Fragment: unknown;
    useState: <T>(initial: T | (() => T)) => [
        T,
        StateSetter<T>
    ];
    useEffect: (effect: () => void | (() => void), dependencies?: unknown[]) => void;
    useRef: <T>(initial: T) => {
        current: T;
    };
    version: string;
}
interface Module {
    exports: unknown;
}
type Factory = (module: Module, exports: unknown, require: (id: number) => unknown) => void;
const chunks = (globalThis as unknown as {
    webpackChunk_jupyterlab_application_top?: [
        unknown,
        Record<number, Factory>
    ][];
}).webpackChunk_jupyterlab_application_top;
if (!chunks?.length)
    throw new Error('The pinned offline React runtime is missing.');
const factories = Object.assign({}, ...chunks.map(chunk => chunk[1])) as Record<number, Factory>;
const cache = new Map<number, Module>();
function load(id: number): unknown {
    if (id === 44914)
        id = 96540;
    const existing = cache.get(id);
    if (existing)
        return existing.exports;
    const factory = factories[id];
    if (!factory)
        throw new Error(`Missing pinned React module ${id}.`);
    const module: Module = { exports: {} };
    cache.set(id, module);
    factory(module, module.exports, load);
    return module.exports;
}
const React = load(96540) as ReactRuntime;
const ReactDOM = load(40961) as {
    createRoot: (container: Element) => {
        render: (node: VNode) => void;
    };
};
if (React.version !== '18.2.0')
    throw new Error('Unexpected offline React runtime identity.');
export const h = React.createElement;
export const Fragment = React.Fragment as (props: {
    children?: unknown;
}) => VNode;
export const useState = React.useState;
export const useEffect = React.useEffect;
export const useRef = React.useRef;
export const createRoot = ReactDOM.createRoot;
declare global {
    namespace JSX {
        interface Element extends VNode {
        }
        interface IntrinsicAttributes {
            key?: string | number;
        }
        interface ElementChildrenAttribute {
            children: unknown;
        }
        interface IntrinsicElements {
            [tag: string]: {
                [property: string]: unknown;
            };
        }
    }
}
