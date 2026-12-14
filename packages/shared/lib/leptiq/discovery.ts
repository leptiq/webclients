/**
 * Leptiq server discovery.
 *
 * Clients that let the user pick a server (browser extension, desktop apps)
 * ask for a domain and read `https://<domain>/.well-known/leptiq`. The
 * document says where the API and every client app live, so no server
 * address is built into a client.
 */

export interface LeptiqOidc {
    /** Shown on the sign-in button ("Sign in with <Name>"). */
    Name: string;
    /** `password`: vault password (zero-knowledge); `server`: server-held keys. */
    KeyMode: 'password' | 'server';
}

export interface LeptiqDiscovery {
    Server: 'leptiq';
    Version: string;
    /** Oldest accepted version per client name (`web-pass-extension`...). */
    MinClientVersions: Record<string, string>;
    ApiUrl: string;
    /** Client app URLs: `account` always, plus one per product. */
    Apps: Record<string, string>;
    Products: string[];
    Signup: { Invite: boolean; Oidc: LeptiqOidc | null };
    /** Armored key that signed a custom SRP modulus; `null` for Proton's. */
    SrpModulusKey: string | null;
    SupportUrl: string | null;
}

export type DiscoveryErrorKind = 'invalid-domain' | 'insecure' | 'unreachable' | 'not-leptiq';

export class DiscoveryError extends Error {
    constructor(
        public readonly kind: DiscoveryErrorKind,
        message: string,
        /** The URL that was tried, when there was one. */
        public readonly url?: string
    ) {
        super(message);
        this.name = 'DiscoveryError';
    }
}

export const WELL_KNOWN_PATH = '/.well-known/leptiq';

/**
 * Turns what the user typed (`example.com`, `https://example.com/`,
 * `example.com:8443`) into a host, with an optional port. Plain HTTP is
 * refused: Leptiq servers are only reached over HTTPS.
 */
export const normalizeDomain = (input: string): string => {
    const value = input.trim();
    if (!value) {
        throw new DiscoveryError('invalid-domain', 'Enter the domain of your Leptiq server');
    }
    const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(value)?.[1]?.toLowerCase();
    if (scheme && scheme !== 'https') {
        throw new DiscoveryError('insecure', 'Leptiq servers are only reached over HTTPS');
    }
    let url: URL;
    try {
        url = new URL(scheme ? value : `https://${value}`);
    } catch {
        throw new DiscoveryError('invalid-domain', `"${value}" is not a valid domain`);
    }
    if (url.username || url.password || !url.hostname || url.hostname.includes('_')) {
        throw new DiscoveryError('invalid-domain', `"${value}" is not a valid domain`);
    }
    return url.host.toLowerCase();
};

export const getWellKnownUrl = (domain: string) => `https://${normalizeDomain(domain)}${WELL_KNOWN_PATH}`;

const isHttpsUrl = (value: unknown): value is string => {
    if (typeof value !== 'string') {
        return false;
    }
    try {
        return new URL(value).protocol === 'https:';
    } catch {
        return false;
    }
};

const isStringRecord = (value: unknown): value is Record<string, string> =>
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => typeof v === 'string');

/** Checks a discovery document; every URL in it must be HTTPS. */
export const parseDiscovery = (json: unknown, url?: string): LeptiqDiscovery => {
    const fail = (why: string): never => {
        throw new DiscoveryError('not-leptiq', `No Leptiq server answered at ${url ?? 'this address'} (${why})`, url);
    };
    if (!json || typeof json !== 'object') {
        return fail('not JSON');
    }
    const doc = json as Record<string, any>;
    if (doc.Server !== 'leptiq') {
        return fail('not a Leptiq discovery document');
    }
    if (!isHttpsUrl(doc.ApiUrl)) {
        return fail('the API address is not HTTPS');
    }
    if (!isStringRecord(doc.Apps) || !isHttpsUrl(doc.Apps.account)) {
        return fail('missing or insecure account app address');
    }
    if (!Object.values(doc.Apps).every(isHttpsUrl)) {
        return fail('an app address is not HTTPS');
    }
    const oidc = doc.Signup?.Oidc;
    return {
        Server: 'leptiq',
        Version: typeof doc.Version === 'string' ? doc.Version : '0.0.0',
        MinClientVersions: isStringRecord(doc.MinClientVersions) ? doc.MinClientVersions : {},
        ApiUrl: doc.ApiUrl.replace(/\/+$/, ''),
        Apps: Object.fromEntries(Object.entries(doc.Apps).map(([k, v]) => [k, v.replace(/\/+$/, '')])),
        Products: Array.isArray(doc.Products) ? doc.Products.filter((p: unknown) => typeof p === 'string') : [],
        Signup: {
            Invite: doc.Signup?.Invite === true,
            Oidc:
                oidc && typeof oidc.Name === 'string'
                    ? { Name: oidc.Name, KeyMode: oidc.KeyMode === 'server' ? 'server' : 'password' }
                    : null,
        },
        SrpModulusKey: typeof doc.SrpModulusKey === 'string' ? doc.SrpModulusKey : null,
        SupportUrl: isHttpsUrl(doc.SupportUrl) ? doc.SupportUrl : null,
    };
};

/** Reads and checks `https://<domain>/.well-known/leptiq`. */
export const fetchDiscovery = async (
    domain: string,
    fetchFn: typeof fetch = (...args) => fetch(...args)
): Promise<LeptiqDiscovery> => {
    const url = getWellKnownUrl(domain);
    let response: Response;
    try {
        response = await fetchFn(url, { headers: { Accept: 'application/json' }, credentials: 'omit' });
    } catch {
        throw new DiscoveryError(
            'unreachable',
            `Could not reach ${url}. Check the domain, your connection, and that your device trusts the server's certificate.`,
            url
        );
    }
    if (!response.ok) {
        throw new DiscoveryError(
            'not-leptiq',
            `No Leptiq server answered at ${url} (HTTP ${response.status}). The server's administrator must serve this address.`,
            url
        );
    }
    let json: unknown;
    try {
        json = await response.json();
    } catch {
        json = undefined;
    }
    return parseDiscovery(json, url);
};

const parseVersion = (version: string) =>
    version
        .split(/[-+]/)[0]
        .split('.')
        .map((part) => Number.parseInt(part, 10) || 0);

/** -1, 0 or 1, comparing `a.b.c` versions (pre-release suffixes ignored). */
export const compareVersions = (a: string, b: string) => {
    const [x, y] = [parseVersion(a), parseVersion(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const diff = (x[i] ?? 0) - (y[i] ?? 0);
        if (diff !== 0) {
            return diff < 0 ? -1 : 1;
        }
    }
    return 0;
};

/** The minimum version this server needs, when `version` of `client` is older. */
export const getRequiredClientVersion = (discovery: LeptiqDiscovery, client: string, version: string) => {
    const min = discovery.MinClientVersions[client];
    return min && compareVersions(version, min) < 0 ? min : undefined;
};
