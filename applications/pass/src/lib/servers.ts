/**
 * Leptiq server picking for the desktop app: the servers themselves are
 * kept by the main process (`window.ctxBridge.servers`), this resolves
 * what the picker must show for a domain the user typed.
 */
import type { DesktopServersBridge, DesktopServersState } from '@proton/pass/types/desktop';
import type { MaybeNull } from '@proton/pass/types/utils';
import { getKeyFingerprint } from '@proton/shared/lib/leptiq/key-fingerprint';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { needsModulusTrust } from '@proton/shared/lib/leptiq/server';

export type ServerPickResult =
    /** The server can be used as is */
    | { type: 'ready'; server: LeptiqServer }
    /** The server signs its SRP modulus with its own key: the user must trust it */
    | { type: 'trust'; server: LeptiqServer; fingerprint: string; changed: boolean }
    /** The app is older than what the server accepts */
    | { type: 'too-old'; server: LeptiqServer; requiredVersion: string };

export const getServersBridge = (): MaybeNull<DesktopServersBridge> => {
    const bridge = typeof window !== 'undefined' ? window.ctxBridge?.servers : undefined;
    return typeof bridge?.getState === 'function' ? bridge : null;
};

export const getServersState = (): DesktopServersState =>
    getServersBridge()?.getState() ?? { servers: {}, active: null };

export const getActiveServer = (state: DesktopServersState = getServersState()): MaybeNull<LeptiqServer> =>
    (state.active && state.servers[state.active]) || null;

/** Connects to `domain` and tells what is left before it can be used.
 * Throws the connection error (its message names the URL tried). */
export const resolveServer = async (bridge: DesktopServersBridge, domain: string): Promise<ServerPickResult> => {
    const { server, requiredVersion } = await bridge.connect(domain);
    if (requiredVersion) return { type: 'too-old', server, requiredVersion };

    if (needsModulusTrust(server)) {
        const fingerprint = await getKeyFingerprint(server.discovery.SrpModulusKey!);
        return { type: 'trust', server, fingerprint, changed: Boolean(server.trustedModulusKey) };
    }

    return { type: 'ready', server };
};

/** The server with its current modulus key trusted. */
export const trustServer = (server: LeptiqServer): LeptiqServer => ({
    ...server,
    trustedModulusKey: server.discovery.SrpModulusKey ?? undefined,
});
