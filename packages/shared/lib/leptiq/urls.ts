/**
 * Matching URLs against the Leptiq servers a client knows. Apps of a
 * server may live on their own origin (`pass.example.com`) or under a
 * path of a shared one (`example.com/pass`), so matching is done on the
 * app base URLs of the discovery document, on path boundaries.
 */
import type { LeptiqServer } from './server';
import { getServerOrigins } from './server';

/** The app of a server a URL belongs to: a key of `Apps`, or `api`. */
export type ServerUrlMatch = {
    server: LeptiqServer;
    app: string;
    /** Path below the app's base URL, always starting with `/`. */
    path: string;
};

const parseUrl = (url: string | URL): URL | undefined => {
    if (url instanceof URL) return url;
    try {
        return new URL(url);
    } catch {
        return undefined;
    }
};

/**
 * The path of `url` below `base` (`/` for `base` itself), or `undefined`
 * when `url` is not under `base`. `https://x/pass` covers `https://x/pass`
 * and `https://x/pass/login`, not `https://x/passport`.
 */
export const getPathBelow = (url: string | URL, base: string): string | undefined => {
    const target = parseUrl(url);
    const root = parseUrl(base);
    if (!target || !root || target.origin !== root.origin) return undefined;

    const prefix = root.pathname.replace(/\/+$/, '');
    const path = target.pathname;
    if (!prefix) return path || '/';
    if (path === prefix) return '/';
    if (path.startsWith(`${prefix}/`)) return path.slice(prefix.length);
    return undefined;
};

/** Base URLs of a server, keyed by app name (`api` for the API). */
export const getServerBaseUrls = (server: LeptiqServer): [app: string, base: string][] => [
    ['api', server.discovery.ApiUrl],
    ...Object.entries(server.discovery.Apps),
];

/**
 * Finds the server app `url` belongs to. The most specific base URL wins,
 * so on a shared origin `https://x/pass/login` is `pass`, not an app
 * served at `https://x`.
 */
export const matchServerUrl = (url: string | URL, servers: LeptiqServer[]): ServerUrlMatch | undefined => {
    let best: ServerUrlMatch | undefined;
    let bestLength = -1;

    for (const server of servers) {
        for (const [app, base] of getServerBaseUrls(server)) {
            const path = getPathBelow(url, base);
            if (path !== undefined && base.length > bestLength) {
                best = { server, app, path };
                bestLength = base.length;
            }
        }
    }

    return best;
};

/** Every origin a client must reach for `servers` (APIs and apps). */
export const getAllServerOrigins = (servers: LeptiqServer[]): string[] => [
    ...new Set(servers.flatMap(getServerOrigins)),
];

/** The server whose API or apps live on the origin of `url`. */
export const findServerByOrigin = (url: string | URL, servers: LeptiqServer[]): LeptiqServer | undefined => {
    const origin = parseUrl(url)?.origin;
    if (!origin) return undefined;
    return servers.find((server) => getServerOrigins(server).includes(origin));
};

/** Whether `url` is the account app of one of `servers`, or below it. */
export const isAccountUrl = (url: string | undefined, servers: LeptiqServer[]): boolean =>
    !!url && matchServerUrl(url, servers)?.app === 'account';
