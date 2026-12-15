/**
 * Which requests and navigations of the main process concern a Leptiq
 * server the app knows. Pure functions of the server list, so they can be
 * tested without Electron. Every server's apps may live on their own
 * origins or under paths of a shared one (see `matchServerUrl`).
 */
import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { getAccountUrl } from '@proton/shared/lib/leptiq/server';
import { findServerByOrigin, matchServerUrl } from '@proton/shared/lib/leptiq/urls';

/** Requests whose responses the app rewrites (CORS for the `file://`
 * renderer, `SameSite` cookies): anything on the origins of a server. */
export const isServerRequest = (url: string, servers: LeptiqServer[]) => !!findServerByOrigin(url, servers);

/** The server whose Pass app `/login` route `url` is: account redirects
 * there once the sign-in is done, carrying the fork in the hash. */
export const getPassLoginServer = (url: string, servers: LeptiqServer[]) => {
    const match = matchServerUrl(url, servers);
    return match?.app === 'pass' && match.path === '/login' ? match.server : undefined;
};

/** Account (or Pass) sign-in routes that load in the main window. */
export const isInAppSignInUrl = (url: string, servers: LeptiqServer[]) => {
    const match = matchServerUrl(url, servers);
    if (!match) return false;
    if (match.app === 'account') return ['/authorize', '/login'].includes(match.path);
    if (match.app === 'pass') return match.path === '/login';
    return false;
};

/** Account sign-up: opened in the browser. */
export const isSignupUrl = (url: string, servers: LeptiqServer[]) => {
    const match = matchServerUrl(url, servers);
    if (match?.app !== 'account' || match.path !== '/authorize') return false;
    return new URL(url).searchParams.get('t') === ForkType.SIGNUP;
};

/** Account SSO (SAML/OIDC) start: opened in a dedicated window. */
export const isSSOWindowUrl = (url: string, servers: LeptiqServer[]) => {
    const match = matchServerUrl(url, servers);
    if (!match || !['account', 'api'].includes(match.app)) return false;
    return /^(\/api)?\/auth\/sso/.test(match.path);
};

/** Whether `url` is an account app page of one of the servers. */
export const isAccountPage = (url: string | undefined, servers: LeptiqServer[]) =>
    !!url && matchServerUrl(url, servers)?.app === 'account';

/**
 * SSO callbacks may come back on the wrong origin: points `location` (the
 * `Location` of a `/auth/saml` response from `requestUrl`) at the account
 * app of the server that answered. `undefined` when nothing to rewrite.
 */
export const fixSSOLocation = (requestUrl: string, location: string, servers: LeptiqServer[]) => {
    if (!requestUrl.endsWith('/auth/saml')) return undefined;
    const server = findServerByOrigin(requestUrl, servers);
    if (!server) return undefined;

    const accountUrl = getAccountUrl(server);
    if (location.startsWith(accountUrl)) return undefined;

    try {
        const url = new URL(location);
        return `${accountUrl}${url.pathname}${url.search}${url.hash}`;
    } catch {
        return undefined;
    }
};

/**
 * The SRP modulus key the user trusted for the server whose account page
 * `url` is, if any. The page would ask again (`window.confirm`); the main
 * process hands it the key instead, in the entry the page reads
 * (`webModulusTrust.ts`, see `getModulusTrustScript`).
 */
export const getAccountModulusKey = (url: string | undefined, servers: LeptiqServer[]) => {
    if (!url) return undefined;
    const match = matchServerUrl(url, servers);
    return match?.app === 'account' ? match.server.trustedModulusKey : undefined;
};

/** Script run on the account page to store `key` as trusted for this browser. */
export const getModulusTrustScript = (key: string) =>
    `try { window.localStorage.setItem('leptiq:trusted-modulus-key', ${JSON.stringify(key)}); } catch (e) {}`;
