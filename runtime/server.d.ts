import { type IncomingMessage, type ServerResponse } from 'node:http';
import { Application } from './core/application.js';
export interface ServerOptions {
    dataDir: string;
    port?: number;
    root?: string;
    token?: string;
    runId?: string;
}
export declare function startServer(options: ServerOptions): Promise<{
    server: import("http").Server<typeof IncomingMessage, typeof ServerResponse>;
    app: Application;
    token: string;
    url: string;
    origin: string;
    close: () => Promise<void>;
}>;
