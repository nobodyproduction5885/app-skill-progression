const chunks = globalThis.webpackChunk_jupyterlab_application_top;
if (!chunks?.length)
    throw new Error('The pinned offline React runtime is missing.');
const factories = Object.assign({}, ...chunks.map(chunk => chunk[1]));
const cache = new Map();
function load(id) {
    if (id === 44914)
        id = 96540;
    const existing = cache.get(id);
    if (existing)
        return existing.exports;
    const factory = factories[id];
    if (!factory)
        throw new Error(`Missing pinned React module ${id}.`);
    const module = { exports: {} };
    cache.set(id, module);
    factory(module, module.exports, load);
    return module.exports;
}
const React = load(96540);
const ReactDOM = load(40961);
if (React.version !== '18.2.0')
    throw new Error('Unexpected offline React runtime identity.');
export const h = React.createElement;
export const Fragment = React.Fragment;
export const useState = React.useState;
export const useEffect = React.useEffect;
export const useRef = React.useRef;
export const createRoot = ReactDOM.createRoot;
