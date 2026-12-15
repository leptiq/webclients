import type { PassConfig } from '@proton/pass/hooks/usePassConfig';
import { APPS, APPS_CONFIGURATION } from '@proton/shared/lib/constants';
import { setTrustedModulusKeys } from '@proton/shared/lib/leptiq/modulus';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { applyServerToConfig, getServerId } from '@proton/shared/lib/leptiq/server';
import { setLeptiqSupportUrl } from '@proton/shared/lib/leptiq/support';

import config from '../app/config';

export const PASS_CONFIG = { ...config, APP_NAME: 'proton-pass' } as PassConfig;

/** Leptiq: the server the renderer runs against, read synchronously from the
 * main process at load (`window.ctxBridge.servers`). It is applied before
 * anything captures the config (the API client). The renderer also sets the
 * storage namespace from it (`app/server.ts`). Switching servers changes
 * the active one in the main process and reloads. */
export const ACTIVE_SERVER = ((): LeptiqServer | null => {
    if (typeof window === 'undefined') return null;
    const state = window.ctxBridge?.servers?.getState();
    const server = (state?.active && state.servers[state.active]) || null;

    if (server) {
        applyServerToConfig(PASS_CONFIG, server);
        setLeptiqSupportUrl(server.discovery.SupportUrl);
        setTrustedModulusKeys([server.trustedModulusKey]);
    } else setTrustedModulusKeys([]);

    return server;
})();

/** Storage namespace of the active server (empty when none is picked yet) */
export const STORAGE_NAMESPACE = ACTIVE_SERVER ? getServerId(ACTIVE_SERVER) : '';

export const ARCH = (() => {
    if (typeof process === 'undefined') return '';
    return process.platform === 'darwin' ? 'universal' : process.arch;
})();

export const PLATFORM_CLIENT_ID = ((): string => {
    const { clientID, windowsClientID, macosClientID, linuxClientID } = APPS_CONFIGURATION[APPS.PROTONPASS];
    if (typeof process === 'undefined') return clientID;

    switch (process.platform) {
        case 'win32':
            return windowsClientID || clientID;
        case 'darwin':
            return macosClientID || clientID;
        case 'linux':
            return linuxClientID || clientID;
        default:
            return clientID;
    }
})();

/* Overrides default sentry host which doesn't support file:// URLs */
const SENTRY_HOST = ((): string => {
    if (typeof window !== 'undefined' && window.location.host.startsWith('localhost')) return window.location.host;
    const passUrl = ACTIVE_SERVER?.discovery.Apps.pass ?? PASS_CONFIG.API_URL;
    return new URL(passUrl).host;
})();

export const SENTRY_CONFIG = {
    host: SENTRY_HOST,
    release: PASS_CONFIG.APP_VERSION,
    environment: SENTRY_HOST.split('.').splice(1).join('.'),
};
