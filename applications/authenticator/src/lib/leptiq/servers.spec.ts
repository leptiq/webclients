import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

import {
    LOCAL_DATABASE_NAME,
    getActiveAccount,
    getActiveServer,
    getDatabaseName,
    getServerOrigins,
    saveServer,
    setActiveAccount,
} from './servers';

const makeServer = (domain: string, base: string): LeptiqServer => ({
    domain,
    fetchedAt: 0,
    discovery: {
        Server: 'leptiq',
        Version: '1.0.0',
        MinClientVersions: {},
        ApiUrl: `${base}/api`,
        Apps: { account: `${base}/account`, authenticator: `${base}/authenticator` },
        Products: ['authenticator'],
        Signup: { Invite: false, Oidc: null },
        SrpModulusKey: null,
        SupportUrl: null,
    },
});

describe('Authenticator Leptiq servers', () => {
    beforeEach(() => localStorage.clear());

    test('one database per server and user', () => {
        expect(getDatabaseName(undefined)).toBe(LOCAL_DATABASE_NAME);
        expect(getDatabaseName({ server: 'a.test' })).toBe(LOCAL_DATABASE_NAME);

        const a = getDatabaseName({ server: 'a.test', userID: 'same-user' });
        const b = getDatabaseName({ server: 'b.test', userID: 'same-user' });
        const other = getDatabaseName({ server: 'a.test', userID: 'other-user' });

        expect(a).toBe('authenticatordb@a.test/same-user');
        expect(new Set([a, b, other, LOCAL_DATABASE_NAME]).size).toBe(4);
    });

    test('the active account needs a known server', () => {
        setActiveAccount({ server: 'a.test', userID: 'u' });
        expect(getActiveAccount()).toBeUndefined();

        saveServer(makeServer('a.test', 'https://a.test'));
        expect(getActiveAccount()).toEqual({ server: 'a.test', userID: 'u' });
        expect(getActiveServer()?.domain).toBe('a.test');

        setActiveAccount({ server: 'a.test' });
        expect(getDatabaseName(getActiveAccount())).toBe(LOCAL_DATABASE_NAME);
    });

    test('native fetch covers the origins of every known server', () => {
        expect(getServerOrigins()).toEqual([]);
        saveServer(makeServer('a.test', 'https://a.test'));
        saveServer(makeServer('b.test', 'https://b.test:8443'));
        expect(getServerOrigins().sort()).toEqual(['https://a.test', 'https://b.test:8443']);
    });
});
