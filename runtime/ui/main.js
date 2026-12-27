import { h, createRoot } from './react.js';
import { App } from './app.js';
const root = document.getElementById('root');
if (!root)
    throw new Error('Application root is missing.');
createRoot(root).render(h(App, null));
