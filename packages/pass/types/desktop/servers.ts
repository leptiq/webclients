import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

/** Leptiq servers known to the desktop app, kept by the main process. */
export type DesktopServersState = {
    /** Every server an account was (or is being) signed in to, by server ID. */
    servers: Record<string, LeptiqServer>;
    /** Server ID the app runs against: its config, API and storage namespace. */
    active: string | null;
};

export type DesktopServerConnection = { server: LeptiqServer; requiredVersion?: string };

export type DesktopServersBridge = {
    /** Synchronous snapshot, read at load before the API is created. */
    getState: () => DesktopServersState;
    /** Reads the discovery document of `domain` (main process: no CORS).
     * Keeps the key the user trusted for this server, if it is known.
     * `requiredVersion` is set when the server needs a newer app. */
    connect: (domain: string) => Promise<DesktopServerConnection>;
    /** Saves `server` and makes it the active one. The renderer reloads after. */
    select: (server: LeptiqServer) => Promise<void>;
    /** Makes a known server the active one. The renderer reloads after. */
    setActive: (serverId: string) => Promise<void>;
    /** Forgets a server that has no account left. */
    remove: (serverId: string) => Promise<void>;
};
