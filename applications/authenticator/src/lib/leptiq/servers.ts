/**
 * Leptiq servers of the Authenticator. The app works without any account
 * (local codes); signing in to sync picks a server first. One account at a
 * time: the user may sign out and connect to another server.
 *
 * Local data is kept apart per server and user: the IndexedDB database of
 * a signed-in account is `authenticatordb@<serverId>/<UserID>`, the codes
 * kept while signed out stay in `authenticatordb`. The database is chosen
 * at load from the active account, so signing in or out reloads the app.
 */
import type { Maybe } from '@proton/pass/types/utils';
import { parseDiscovery } from '@proton/shared/lib/leptiq/discovery';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { getServerId } from '@proton/shared/lib/leptiq/server';
import { getAllServerOrigins } from '@proton/shared/lib/leptiq/urls';

export const SERVERS_STORAGE_KEY = 'leptiq:servers';
export const ACTIVE_STORAGE_KEY = 'leptiq:active';

/** The default database: the codes kept while signed out (and before Leptiq) */
export const LOCAL_DATABASE_NAME = 'authenticatordb';

export type ActiveAccount = {
    /** Server ID (normalized domain) */
    server: string;
    /** Set once signed in: the database of this account is used */
    userID?: string;
};

const read = <T>(key: string): Maybe<T> => {
    try {
        const value = localStorage.getItem(key);
        return value ? (JSON.parse(value) as T) : undefined;
    } catch {
        return undefined;
    }
};

export const getServers = (): Record<string, LeptiqServer> => {
    const stored = read<Record<string, LeptiqServer>>(SERVERS_STORAGE_KEY) ?? {};
    const servers: Record<string, LeptiqServer> = {};

    Object.values(stored).forEach((server) => {
        try {
            const id = getServerId(server);
            servers[id] = { ...server, domain: id, discovery: parseDiscovery(server.discovery) };
        } catch {
            /* drop servers that no longer parse */
        }
    });

    return servers;
};

export const getServer = (serverId: string): Maybe<LeptiqServer> => getServers()[serverId];

export const saveServer = (server: LeptiqServer) => {
    const servers = getServers();
    servers[getServerId(server)] = server;
    localStorage.setItem(SERVERS_STORAGE_KEY, JSON.stringify(servers));
};

export const getActiveAccount = (): Maybe<ActiveAccount> => {
    const active = read<ActiveAccount>(ACTIVE_STORAGE_KEY);
    if (!active || typeof active.server !== 'string' || !getServer(active.server)) return undefined;
    return typeof active.userID === 'string' ? active : { server: active.server };
};

export const setActiveAccount = (active: Maybe<ActiveAccount>) => {
    if (active) localStorage.setItem(ACTIVE_STORAGE_KEY, JSON.stringify(active));
    else localStorage.removeItem(ACTIVE_STORAGE_KEY);
};

export const getActiveServer = (): Maybe<LeptiqServer> => {
    const active = getActiveAccount();
    return active ? getServer(active.server) : undefined;
};

/** IndexedDB name for `active`: one database per server and user. */
export const getDatabaseName = (active: Maybe<ActiveAccount>) =>
    active?.userID ? `${LOCAL_DATABASE_NAME}@${active.server}/${active.userID}` : LOCAL_DATABASE_NAME;

/** Origins whose requests go through the native HTTP client (no CORS from
 * the app's webview): the APIs and apps of every server the app knows. */
let originsCache: Maybe<{ raw: string | null; origins: string[] }>;

export const getServerOrigins = (): string[] => {
    const raw = localStorage.getItem(SERVERS_STORAGE_KEY);
    if (originsCache?.raw !== raw) originsCache = { raw, origins: getAllServerOrigins(Object.values(getServers())) };
    return originsCache.origins;
};
