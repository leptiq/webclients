/**
 * A Leptiq server a client is connected to. Clients keep one per account,
 * so accounts on different servers can live side by side.
 */
import type { ProtonConfig } from '../interfaces/config';
import { type LeptiqDiscovery, fetchDiscovery, normalizeDomain } from './discovery';

export interface LeptiqServer {
    /** What the user typed, normalized: `example.com` or `example.com:8443`. */
    domain: string;
    discovery: LeptiqDiscovery;
    /** When `discovery` was last read (ms). */
    fetchedAt: number;
    /**
     * The custom SRP modulus key the user agreed to trust for this server.
     * Unset while the server uses Proton's modulus.
     */
    trustedModulusKey?: string;
}

/** Stable identifier for a server, for keying local data per server. */
export const getServerId = (server: Pick<LeptiqServer, 'domain'>) => normalizeDomain(server.domain);

export const getAccountUrl = (server: LeptiqServer) => server.discovery.Apps.account;

export const getAppUrl = (server: LeptiqServer, app: string) => server.discovery.Apps[app];

/** Connects to `domain`: reads its discovery document. */
export const connectServer = async (domain: string, fetchFn?: typeof fetch): Promise<LeptiqServer> => {
    const normalized = normalizeDomain(domain);
    const discovery = await fetchDiscovery(normalized, fetchFn);
    return { domain: normalized, discovery, fetchedAt: Date.now() };
};

/**
 * Whether the server's custom SRP modulus key still needs the user's
 * approval: it is new, or it changed since the user trusted it.
 */
export const needsModulusTrust = (server: LeptiqServer) =>
    !!server.discovery.SrpModulusKey && server.discovery.SrpModulusKey !== server.trustedModulusKey;

/**
 * Points a client config at `server`. The config objects of the apps are
 * plain mutable objects read at call time, so this must run before
 * anything captures `API_URL`/`SSO_URL` (the API client, interceptors...).
 */
export const applyServerToConfig = <T extends Pick<ProtonConfig, 'API_URL'> & { SSO_URL?: string }>(
    config: T,
    server: LeptiqServer
): T => {
    config.API_URL = server.discovery.ApiUrl;
    config.SSO_URL = getAccountUrl(server);
    return config;
};

/** The origins a client must talk to for `server` (API and apps). */
export const getServerOrigins = (server: LeptiqServer) => {
    const urls = [server.discovery.ApiUrl, ...Object.values(server.discovery.Apps)];
    return [...new Set(urls.map((url) => new URL(url).origin))];
};
