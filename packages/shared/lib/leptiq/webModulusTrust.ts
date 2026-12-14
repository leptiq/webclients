/**
 * Custom SRP modulus trust for the web apps the server itself serves
 * (account, pass, drive, lumo). On the first sign-in against a server whose
 * modulus is not Proton's, the user is shown the signing key's fingerprint
 * and asked whether to trust it; the answer is remembered in this browser.
 * If the key changes later, the user is asked again.
 */
import { CryptoProxy } from '@protontech/crypto';

import { WELL_KNOWN_PATH, parseDiscovery } from './discovery';
import { setModulusKeyResolver, setTrustedModulusKeys } from './modulus';

const STORAGE_KEY = 'leptiq:trusted-modulus-key';

/** `AB12 CD34 ...` groups of the key fingerprint, for people to compare. */
export const formatFingerprint = (fingerprint: string) =>
    fingerprint
        .toUpperCase()
        .replace(/(.{4})/g, '$1 ')
        .trim();

export const getKeyFingerprint = async (armoredKey: string) => {
    const key = await CryptoProxy.importPublicKey({ armoredKey });
    return formatFingerprint(key.getFingerprint());
};

const readStored = () => {
    try {
        return window.localStorage.getItem(STORAGE_KEY) ?? undefined;
    } catch {
        return undefined;
    }
};

const store = (key: string) => {
    try {
        window.localStorage.setItem(STORAGE_KEY, key);
    } catch {
        // Not remembered: the user is asked again next time
    }
};

export const confirmModulusKey = async (
    armoredKey: string,
    host: string,
    confirm: (message: string) => boolean = (message) => window.confirm(message)
) => {
    const fingerprint = await getKeyFingerprint(armoredKey);
    return confirm(
        `${host} uses its own sign-in parameters (SRP modulus), signed by the key:\n\n${fingerprint}\n\n` +
            `Only continue if your server's administrator confirms this fingerprint. Trust this key?`
    );
};

/**
 * Registers the trusted key and the prompt. Call once at app start-up; the
 * server's discovery document is only read when a modulus needs it.
 */
export const setupWebModulusTrust = ({
    fetchFn = (...args: Parameters<typeof fetch>) => fetch(...args),
    confirm,
}: {
    fetchFn?: typeof fetch;
    confirm?: (message: string) => boolean;
} = {}) => {
    setTrustedModulusKeys([readStored()]);
    setModulusKeyResolver(async () => {
        const url = `${window.location.origin}${WELL_KNOWN_PATH}`;
        const response = await fetchFn(url, { credentials: 'omit' }).catch(() => undefined);
        if (!response?.ok) {
            return undefined;
        }
        const discovery = parseDiscovery(await response.json().catch(() => undefined), url);
        const key = discovery.SrpModulusKey;
        if (!key) {
            return undefined;
        }
        if (key !== readStored() && !(await confirmModulusKey(key, window.location.host, confirm))) {
            return undefined;
        }
        store(key);
        setTrustedModulusKeys([key]);
        return key;
    });
};
