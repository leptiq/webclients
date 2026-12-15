/**
 * The discovery document of the server a web app is served by, read once at
 * start-up (see webModulusTrustEntry.ts). Web apps only: the extension and the
 * desktop apps hold the discovery of the server the user picked.
 */
import { type LeptiqDiscovery, WELL_KNOWN_PATH, parseDiscovery } from './discovery';

let pending: Promise<LeptiqDiscovery | undefined> | undefined;

export const loadInstanceDiscovery = (): Promise<LeptiqDiscovery | undefined> => {
    if (!pending) {
        if (typeof window === 'undefined' || window.location.protocol !== 'https:') {
            pending = Promise.resolve(undefined);
        } else {
            const url = `${window.location.origin}${WELL_KNOWN_PATH}`;
            pending = fetch(url, { credentials: 'omit' })
                .then(async (response) => (response.ok ? parseDiscovery(await response.json(), url) : undefined))
                .catch(() => undefined);
        }
    }
    return pending;
};

/** For tests. */
export const setInstanceDiscovery = (discovery: LeptiqDiscovery | undefined) => {
    pending = Promise.resolve(discovery);
};
