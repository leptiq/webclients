import type { LeptiqDiscovery } from '@proton/shared/lib/leptiq/discovery';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

/** ed25519 key, `gpg --fingerprint`: E8FA 5028 9EC1 E853 5CC6 D4F8 45C2 D939 2B6D D05A */
export const TEST_MODULUS_KEY = `-----BEGIN PGP PUBLIC KEY BLOCK-----

mDMEayCAthYJKwYBBAHaRw8BAQdAHcNukGgP+NdVfo1rfvM+I1XlYjP4VOwmspTw
M4+3p5+0G0xlcHRpcSBUZXN0IDx0QGV4YW1wbGUuY29tPoiQBBMWCgA4FiEE6PpQ
KJ7B6FNcxtT4RcLZOStt0FoFAmsggLYCGwMFCwkIBwIGFQoJCAsCBBYCAwECHgEC
F4AACgkQRcLZOStt0FqXlAD8CX8+0YKfU0ps2hVQD39QeT4alEc1STtZyQahoYQP
MgkBANVKkJvAt6fvmSsCAwHL/M95DEy8iRm878dQBHMqttcC
=QYhb
-----END PGP PUBLIC KEY BLOCK-----`;

export const TEST_MODULUS_FINGERPRINT = 'E8FA 5028 9EC1 E853 5CC6 D4F8 45C2 D939 2B6D D05A';

export const createDiscovery = (domain: string, overrides: Partial<LeptiqDiscovery> = {}): LeptiqDiscovery => ({
    Server: 'leptiq',
    Version: '1.0.0',
    MinClientVersions: {},
    ApiUrl: `https://${domain}/api`,
    Apps: { account: `https://account.${domain}`, pass: `https://pass.${domain}` },
    Products: ['pass'],
    Signup: { Invite: false, Oidc: null },
    SrpModulusKey: null,
    SupportUrl: null,
    ...overrides,
});

export const createServer = (domain: string, overrides: Partial<LeptiqDiscovery> = {}): LeptiqServer => ({
    domain,
    discovery: createDiscovery(domain, overrides),
    fetchedAt: 0,
});

/** In-memory `browser.storage.local` */
export const createMemoryArea = (initial: Record<string, any> = {}) => {
    const data: Record<string, any> = structuredClone(initial);
    const pick = (keys?: null | string | string[]) => {
        if (keys === null || keys === undefined) return structuredClone(data);
        const list = typeof keys === 'string' ? [keys] : keys;
        return Object.fromEntries(list.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    };

    return {
        data,
        get: async (keys?: null | string | string[]) => pick(keys),
        set: async (items: Record<string, any>) => {
            Object.assign(data, structuredClone(items));
        },
        remove: async (keys: string | string[]) => {
            (typeof keys === 'string' ? [keys] : keys).forEach((key) => delete data[key]);
        },
    };
};
