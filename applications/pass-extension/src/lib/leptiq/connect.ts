/** Domain step: from what the user typed to a server the extension may use. */
import { DiscoveryError, getRequiredClientVersion } from '@proton/shared/lib/leptiq/discovery';
import { getKeyFingerprint } from '@proton/shared/lib/leptiq/key-fingerprint';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { connectServer, getServerId, needsModulusTrust } from '@proton/shared/lib/leptiq/server';

/** Client name servers list in `MinClientVersions` (`x-pm-appversion` prefix) */
export const LEPTIQ_CLIENT_NAME = 'web-pass-extension';

export type ConnectResult =
    /** Ready: sign in on this server */
    | { type: 'ok'; server: LeptiqServer }
    /** The server signs its SRP modulus with its own key: the user must trust it */
    | { type: 'trust'; server: LeptiqServer; fingerprint: string; changed: boolean }
    /** This extension is older than the server accepts */
    | { type: 'outdated'; server: LeptiqServer; required: string }
    | { type: 'error'; message: string; url?: string };

export type ConnectOptions = {
    /** Keys the user already trusts, per server id */
    trustedKeys: Record<string, string>;
    /** This extension's version */
    version: string;
    fetchFn?: typeof fetch;
};

/** Checks a server (fetched or refreshed) against version and key trust. */
export const checkServer = async (server: LeptiqServer, options: ConnectOptions): Promise<ConnectResult> => {
    const required = getRequiredClientVersion(server.discovery, LEPTIQ_CLIENT_NAME, options.version);
    if (required) return { type: 'outdated', server, required };

    const trustedKey = options.trustedKeys[getServerId(server)];
    const withKey: LeptiqServer = { ...server, trustedModulusKey: trustedKey };

    if (needsModulusTrust(withKey)) {
        const fingerprint = await getKeyFingerprint(server.discovery.SrpModulusKey!);
        return { type: 'trust', server: withKey, fingerprint, changed: !!trustedKey };
    }

    return { type: 'ok', server: withKey };
};

export const connectToServer = async (domain: string, options: ConnectOptions): Promise<ConnectResult> => {
    try {
        const server = await connectServer(domain, options.fetchFn);
        return await checkServer(server, options);
    } catch (error) {
        if (error instanceof DiscoveryError) return { type: 'error', message: error.message, url: error.url };
        return { type: 'error', message: error instanceof Error ? error.message : String(error) };
    }
};

/** The user accepted the key shown for a `trust` result. */
export const acceptServerKey = (server: LeptiqServer): LeptiqServer => ({
    ...server,
    trustedModulusKey: server.discovery.SrpModulusKey ?? undefined,
});
