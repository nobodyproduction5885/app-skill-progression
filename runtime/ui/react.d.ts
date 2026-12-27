/** Narrow, typed facade over the exact licensed React runtime in web/vendor.
 * This is an adapter to genuine React, not a substitute implementation.
 * See vendor-lock.json and docs/DEPENDENCIES.md for the offline edition boundary. */
export interface VNode {
    readonly type?: unknown;
    readonly props?: unknown;
}
export type StateSetter<T> = (value: T | ((previous: T) => T)) => void;
export declare const h: (type: unknown, props: unknown, ...children: unknown[]) => VNode;
export declare const Fragment: (props: {
    children?: unknown;
}) => VNode;
export declare const useState: <T>(initial: T | (() => T)) => [T, StateSetter<T>];
export declare const useEffect: (effect: () => void | (() => void), dependencies?: unknown[]) => void;
export declare const useRef: <T>(initial: T) => {
    current: T;
};
export declare const createRoot: (container: Element) => {
    render: (node: VNode) => void;
};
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
