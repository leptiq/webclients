/**
 * Leptiq accounts: the extension can hold accounts on several Leptiq
 * servers, one of them active at a time.
 *
 * Storage layout (`browser.storage.local`):
 * - `leptiq::accounts`: the registry below (servers, accounts, active one).
 * - `leptiq::origins`: origins derived from the registry, read by content
 *   scripts (account bridge, webauthn exclusion).
 * - `leptiq::stash:<accountKey>`: every local item of an inactive account
 *   (persisted session `ps`, encrypted cache, settings...).
 * - every other key: the local data of the ACTIVE account, read and written
 *   by the existing extension code as before.
 *
 * Accounts are keyed by `<serverId>/<UserID>`: two servers may hand out the
 * same UserID or LocalID, so nothing is keyed by LocalID alone.
 */
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { getServerId, needsModulusTrust } from '@proton/shared/lib/leptiq/server';

export const LEPTIQ_PREFIX = 'leptiq::';
export const ACCOUNTS_KEY = `${LEPTIQ_PREFIX}accounts`;
export const ORIGINS_KEY = `${LEPTIQ_PREFIX}origins`;
export const STASH_PREFIX = `${LEPTIQ_PREFIX}stash:`;

/** Local items shared by every account: never stashed nor cleared on switch. */
export const GLOBAL_LOCAL_KEYS = ['lastReload', 'version', 'pass::qa'];

export type LeptiqAccount = {
    /** `<serverId>/<UserID>` */
    key: string;
    server: LeptiqServer;
    UserID: string;
    email?: string;
    displayName?: string;
    addedAt: number;
    lastUsedAt: number;
};

export type LeptiqAccountsState = {
    version: 1;
    /** Key of the signed-in active account */
    active: string | null;
    /** Server picked in the domain step while no account is active */
    pending: LeptiqServer | null;
    accounts: Record<string, LeptiqAccount>;
    /** Custom SRP modulus key the user trusts, per server id */
    trustedKeys: Record<string, string>;
};

export type LeptiqOrigins = {
    /** Origins the account bridge may relay on (account and pass apps) */
    bridge: string[];
    /** Base URLs of the pass web apps (webauthn interception is skipped there) */
    passApps: string[];
};

/** Trust is stored per server id (`trustedKeys`), not in each copy of the server */
const stripTrust = (server: LeptiqServer): LeptiqServer => {
    const copy = { ...server };
    delete copy.trustedModulusKey;
    return copy;
};

export const createAccountsState = (): LeptiqAccountsState => ({
    version: 1,
    active: null,
    pending: null,
    accounts: {},
    trustedKeys: {},
});

export const parseAccountsState = (value: unknown): LeptiqAccountsState => {
    const data = (() => {
        try {
            return typeof value === 'string' ? JSON.parse(value) : value;
        } catch {
            return null;
        }
    })();

    if (!data || typeof data !== 'object' || data.version !== 1) return createAccountsState();
    const state = { ...createAccountsState(), ...data } as LeptiqAccountsState;
    if (state.active && !state.accounts[state.active]) state.active = null;
    return state;
};

export const getAccountKey = (server: Pick<LeptiqServer, 'domain'>, UserID: string) =>
    `${getServerId(server)}/${UserID}`;

export const getStashKey = (accountKey: string) => `${STASH_PREFIX}${accountKey}`;

/** Whether a local item belongs to the active account (moved on switch). */
export const isAccountLocalKey = (key: string) => !key.startsWith(LEPTIQ_PREFIX) && !GLOBAL_LOCAL_KEYS.includes(key);

/** `server` with the modulus key the user trusts for it, if any. */
export const withTrust = (state: LeptiqAccountsState, server: LeptiqServer): LeptiqServer => {
    const trustedModulusKey = state.trustedKeys[getServerId(server)];
    return trustedModulusKey ? { ...server, trustedModulusKey } : { ...server, trustedModulusKey: undefined };
};

/** The server the extension talks to: the active account's, else the pending one. */
export const getCurrentServer = (state: LeptiqAccountsState): LeptiqServer | null => {
    const server = state.active ? state.accounts[state.active]?.server : state.pending;
    return server ? withTrust(state, server) : null;
};

export const getActiveAccount = (state: LeptiqAccountsState): LeptiqAccount | null =>
    state.active ? (state.accounts[state.active] ?? null) : null;

/** Every server the extension knows: accounts' servers and the pending one. */
export const getKnownServers = (state: LeptiqAccountsState): LeptiqServer[] => {
    const servers = new Map<string, LeptiqServer>();
    Object.values(state.accounts).forEach(({ server }) => servers.set(getServerId(server), server));
    if (state.pending) servers.set(getServerId(state.pending), state.pending);
    return [...servers.values()];
};

export const getAccountsList = (state: LeptiqAccountsState): LeptiqAccount[] =>
    Object.values(state.accounts).sort((a, b) => b.lastUsedAt - a.lastUsedAt || a.key.localeCompare(b.key));

const getOrigin = (url: string | undefined) => {
    try {
        return url ? new URL(url).origin : undefined;
    } catch {
        return undefined;
    }
};

export const getLeptiqOrigins = (state: LeptiqAccountsState): LeptiqOrigins => {
    const servers = getKnownServers(state);
    const bridge = servers.flatMap(({ discovery }) => [discovery.Apps.account, discovery.Apps.pass]);
    const passApps = servers.map(({ discovery }) => discovery.Apps.pass).filter((url): url is string => !!url);

    return {
        bridge: [...new Set(bridge.map(getOrigin).filter((origin): origin is string => !!origin))],
        passApps: [...new Set(passApps)],
    };
};

/**
 * The SRP modulus key the user trusted for the server whose account app
 * `href` is on. The bridge hands it to the page, which would otherwise ask
 * a second time (`webModulusTrust.ts` reads it from localStorage).
 */
export const getAccountPageModulusKey = (state: LeptiqAccountsState, href: string): string | undefined => {
    for (const server of getKnownServers(state)) {
        const base = server.discovery.Apps.account?.replace(/\/+$/, '');
        if (
            base &&
            (href === base || href.startsWith(`${base}/`) || href.startsWith(`${base}?`) || href.startsWith(`${base}#`))
        ) {
            return state.trustedKeys[getServerId(server)];
        }
    }
    return undefined;
};

/** Whether the account bridge may relay messages for a page on `origin`. */
export const isBridgeOrigin = (origin: string | undefined, origins: Pick<LeptiqOrigins, 'bridge'>) =>
    !!origin && origin.startsWith('https://') && origins.bridge.includes(origin);

/** Whether `url` is in one of the pass web apps of the known servers. */
export const isPassAppUrl = (url: string, origins: Pick<LeptiqOrigins, 'passApps'>) => {
    try {
        const target = new URL(url);
        return origins.passApps.some((base) => {
            const app = new URL(base);
            if (app.origin !== target.origin) return false;
            const prefix = app.pathname.replace(/\/+$/, '');
            return !prefix || target.pathname === prefix || target.pathname.startsWith(`${prefix}/`);
        });
    } catch {
        return false;
    }
};

/** Content-script match patterns for the bridge origins. */
export const getBridgeMatches = (origins: Pick<LeptiqOrigins, 'bridge'>) => origins.bridge.map((o) => `${o}/*`);

/** Picks a server in the domain step. Only while no account is active. */
export const setPendingServer = (state: LeptiqAccountsState, server: LeptiqServer | null): LeptiqAccountsState => {
    if (state.active) throw new Error('An account is active');
    if (!server) return { ...state, pending: null };

    const trustedKeys = { ...state.trustedKeys };
    if (server.discovery.SrpModulusKey) {
        if (needsModulusTrust(server)) throw new Error('The server key is not trusted');
        trustedKeys[getServerId(server)] = server.discovery.SrpModulusKey;
    }

    const pending = stripTrust(server);
    return { ...state, pending, trustedKeys };
};

/** The user trusts `key` for `serverId` (e.g. after the server changed it). */
export const trustServerKey = (state: LeptiqAccountsState, serverId: string, key: string): LeptiqAccountsState => ({
    ...state,
    trustedKeys: { ...state.trustedKeys, [serverId]: key },
});

/** Updates the discovery of a server everywhere it is stored. */
export const updateServer = (state: LeptiqAccountsState, server: LeptiqServer): LeptiqAccountsState => {
    const id = getServerId(server);
    const stored = stripTrust(server);
    const accounts = Object.fromEntries(
        Object.entries(state.accounts).map(([key, account]) => [
            key,
            getServerId(account.server) === id ? { ...account, server: stored } : account,
        ])
    );
    const pending = state.pending && getServerId(state.pending) === id ? stored : state.pending;
    return { ...state, accounts, pending };
};

export type LoginResult = {
    state: LeptiqAccountsState;
    key: string;
    /** A stale stash to drop (the account was signed in again from scratch) */
    dropStash: string | null;
};

/** A session for `UserID` was established on the current server. */
export const registerLogin = (
    state: LeptiqAccountsState,
    UserID: string,
    now: number,
    profile?: Pick<LeptiqAccount, 'email' | 'displayName'>
): LoginResult => {
    const server = getCurrentServer(state);
    if (!server) throw new Error('No server selected');

    const key = getAccountKey(server, UserID);
    const accounts = { ...state.accounts };
    const previous = accounts[key];

    /* The active slot's local data now belongs to `key` */
    if (state.active && state.active !== key) delete accounts[state.active];

    const stored = stripTrust(server);
    accounts[key] = {
        key,
        server: stored,
        UserID,
        email: profile?.email ?? previous?.email,
        displayName: profile?.displayName ?? previous?.displayName,
        addedAt: previous?.addedAt ?? now,
        lastUsedAt: now,
    };

    return {
        state: { ...state, accounts, active: key, pending: null },
        key,
        dropStash: previous && state.active !== key ? key : null,
    };
};

/** The active account signed out: forget it, keep its server for the next sign in. */
export const registerLogout = (state: LeptiqAccountsState): LeptiqAccountsState => {
    const active = getActiveAccount(state);
    if (!active) return state;

    const accounts = { ...state.accounts };
    delete accounts[active.key];
    return { ...state, accounts, active: null, pending: active.server };
};

/** The active account is put aside (switching or adding an account). */
export const detachActive = (state: LeptiqAccountsState): LeptiqAccountsState => ({
    ...state,
    active: null,
    pending: null,
});

/** Makes a stored (inactive) account the active one. */
export const activateAccount = (state: LeptiqAccountsState, key: string, now: number): LeptiqAccountsState => {
    const account = state.accounts[key];
    if (!account) throw new Error('Unknown account');
    return {
        ...state,
        active: key,
        pending: null,
        accounts: { ...state.accounts, [key]: { ...account, lastUsedAt: now } },
    };
};

export const removeAccount = (state: LeptiqAccountsState, key: string): LeptiqAccountsState => {
    if (state.active === key) throw new Error('Sign out of the active account instead');
    const accounts = { ...state.accounts };
    delete accounts[key];
    return { ...state, accounts };
};

export const setAccountProfile = (
    state: LeptiqAccountsState,
    key: string,
    profile: Pick<LeptiqAccount, 'email' | 'displayName'>
): LeptiqAccountsState => {
    const account = state.accounts[key];
    if (!account || (account.email === profile.email && account.displayName === profile.displayName)) return state;
    return { ...state, accounts: { ...state.accounts, [key]: { ...account, ...profile } } };
};
