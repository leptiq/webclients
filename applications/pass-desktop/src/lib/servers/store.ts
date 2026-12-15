/**
 * Leptiq servers of the desktop app, persisted with electron-store. Every
 * account remembers the server it was signed in on through its storage
 * namespace (the server ID) in the renderer; the main process keeps the
 * servers themselves and which one the app runs against (`active`).
 */
import type { DesktopServersState } from '@proton/pass/types/desktop';
import { parseDiscovery } from '@proton/shared/lib/leptiq/discovery';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { getServerId } from '@proton/shared/lib/leptiq/server';

import { store } from '../../store';

/** electron-store reads its file on every access: requests are matched
 * against the servers in the main process, so keep them in memory. */
let cache: DesktopServersState | null = null;
const listeners = new Set<(state: DesktopServersState) => void>();

/** Re-checks a stored or received server: HTTPS URLs only, normalized domain. */
export const sanitizeServer = (server: LeptiqServer): LeptiqServer => ({
    domain: getServerId(server),
    discovery: parseDiscovery(server.discovery),
    fetchedAt: typeof server.fetchedAt === 'number' ? server.fetchedAt : Date.now(),
    ...(typeof server.trustedModulusKey === 'string' ? { trustedModulusKey: server.trustedModulusKey } : {}),
});

export const getServersState = (): DesktopServersState => {
    if (cache) return cache;

    const stored = store.get('leptiq');
    const servers: Record<string, LeptiqServer> = {};

    Object.values(stored?.servers ?? {}).forEach((server) => {
        try {
            const sane = sanitizeServer(server);
            servers[getServerId(sane)] = sane;
        } catch {
            /* drop servers that no longer parse */
        }
    });

    const active = stored?.active && servers[stored.active] ? stored.active : null;
    cache = { servers, active };
    return cache;
};

const writeState = (state: DesktopServersState) => {
    store.set('leptiq', state);
    cache = state;
    listeners.forEach((listener) => listener(state));
};

export const getServers = (): LeptiqServer[] => Object.values(getServersState().servers);

export const getServer = (serverId: string): LeptiqServer | undefined => getServersState().servers[serverId];

export const getActiveServer = (): LeptiqServer | undefined => {
    const { servers, active } = getServersState();
    return active ? servers[active] : undefined;
};

export const saveServer = (server: LeptiqServer, options: { activate?: boolean } = {}) => {
    const sane = sanitizeServer(server);
    const id = getServerId(sane);
    const state = getServersState();
    writeState({
        servers: { ...state.servers, [id]: sane },
        active: options.activate ? id : state.active,
    });
    return sane;
};

export const setActiveServer = (serverId: string | null) => {
    const state = getServersState();
    if (serverId !== null && !state.servers[serverId]) throw new Error(`Unknown server ${serverId}`);
    if (state.active !== serverId) writeState({ ...state, active: serverId });
};

export const removeServer = (serverId: string) => {
    const state = getServersState();
    const servers = { ...state.servers };
    delete servers[serverId];
    writeState({ servers, active: state.active === serverId ? null : state.active });
};

export const onServersChange = (listener: (state: DesktopServersState) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** Tests only */
export const resetServersCache = () => {
    cache = null;
};
