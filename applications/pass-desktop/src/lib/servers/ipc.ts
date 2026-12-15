import { ipcMain, net } from 'electron';

import type { DesktopServerConnection, DesktopServersState } from '@proton/pass/types/desktop';
import { getRequiredClientVersion } from '@proton/shared/lib/leptiq/discovery';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { connectServer, getServerId } from '@proton/shared/lib/leptiq/server';

import config from '../../app/config';
import logger from '../../utils/logger';
import { PLATFORM_CLIENT_ID } from '../env';
import { setupIpcHandler } from '../ipc';
import { getServer, getServersState, removeServer, saveServer, setActiveServer } from './store';

declare module '../ipc' {
    interface IPCChannels {
        'servers:connect': IPCChannel<[domain: string], DesktopServerConnection>;
        'servers:select': IPCChannel<[server: LeptiqServer], void>;
        'servers:setActive': IPCChannel<[serverId: string], void>;
        'servers:remove': IPCChannel<[serverId: string], void>;
    }
}

/** Synchronous channel: the renderer and the preload need the servers
 * before anything else runs (the API is created at load). */
export const SERVERS_STATE_CHANNEL = 'servers:getState';

/** Discovery documents read by `connect`, waiting for the user to pick
 * the server. `select` only saves what the main process itself read. */
const connections = new Map<string, LeptiqServer>();

export const connect = async (domain: string): Promise<DesktopServerConnection> => {
    const fetched = await connectServer(domain, (input, init) => net.fetch(input as string, init));
    const id = getServerId(fetched);
    const known = getServer(id);
    const server: LeptiqServer = known?.trustedModulusKey
        ? { ...fetched, trustedModulusKey: known.trustedModulusKey }
        : fetched;

    connections.set(id, server);
    logger.info(`[servers] connected to ${id}`);

    const requiredVersion = getRequiredClientVersion(server.discovery, PLATFORM_CLIENT_ID, config.APP_VERSION);
    return requiredVersion ? { server, requiredVersion } : { server };
};

/** Saves the server read by `connect` and makes it active. Only the
 * modulus key trust comes from the renderer, and only for the key the
 * main process read. */
export const select = (picked: LeptiqServer) => {
    const id = getServerId(picked);
    const base = connections.get(id) ?? getServer(id);
    if (!base) throw new Error(`Connect to ${id} first`);

    const key = base.discovery.SrpModulusKey;
    const trusted = picked.trustedModulusKey && picked.trustedModulusKey === key ? key : base.trustedModulusKey;
    if (getRequiredClientVersion(base.discovery, PLATFORM_CLIENT_ID, config.APP_VERSION)) {
        throw new Error(`${id} needs a newer version of the app`);
    }
    if (key && trusted !== key) throw new Error(`The sign-in key of ${id} is not trusted`);

    saveServer({ ...base, trustedModulusKey: trusted ?? undefined }, { activate: true });
    connections.delete(id);
    logger.info(`[servers] active server: ${id}`);
};

export const setupIpcHandlers = () => {
    ipcMain.on(SERVERS_STATE_CHANNEL, (event) => {
        event.returnValue = getServersState() satisfies DesktopServersState;
    });

    setupIpcHandler('servers:connect', connect);
    setupIpcHandler('servers:select', select);
    setupIpcHandler('servers:setActive', (serverId) => {
        setActiveServer(serverId);
        logger.info(`[servers] active server: ${serverId}`);
    });
    setupIpcHandler('servers:remove', removeServer);
};
