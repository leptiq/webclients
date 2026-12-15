import { getKeyFingerprint } from '../../lib/leptiq/key-fingerprint';
import type { LeptiqServer } from '../../lib/leptiq/server';
import {
    findServerByOrigin,
    getAllServerOrigins,
    getPathBelow,
    isAccountUrl,
    matchServerUrl,
} from '../../lib/leptiq/urls';

const makeServer = (domain: string, apiUrl: string, apps: Record<string, string>): LeptiqServer => ({
    domain,
    fetchedAt: 0,
    discovery: {
        Server: 'leptiq',
        Version: '1.0.0',
        MinClientVersions: {},
        ApiUrl: apiUrl,
        Apps: apps,
        Products: ['pass'],
        Signup: { Invite: false, Oidc: null },
        SrpModulusKey: null,
        SupportUrl: null,
    },
});

/** Every app on its own subdomain, like Proton */
const subdomains = makeServer('a.test', 'https://pass.a.test/api', {
    account: 'https://account.a.test',
    pass: 'https://pass.a.test',
});

/** Every app under a path of one origin */
const shared = makeServer('b.test', 'https://b.test/api', {
    account: 'https://b.test/account',
    pass: 'https://b.test/pass',
});

const servers = [subdomains, shared];

describe('leptiq urls', () => {
    it('matches paths on boundaries', () => {
        expect(getPathBelow('https://b.test/pass', 'https://b.test/pass')).toBe('/');
        expect(getPathBelow('https://b.test/pass/login', 'https://b.test/pass')).toBe('/login');
        expect(getPathBelow('https://b.test/passport', 'https://b.test/pass')).toBeUndefined();
        expect(getPathBelow('https://c.test/pass', 'https://b.test/pass')).toBeUndefined();
        expect(getPathBelow('https://pass.a.test/login', 'https://pass.a.test')).toBe('/login');
    });

    it('finds the app of a server, most specific first', () => {
        expect(matchServerUrl('https://pass.a.test/login#x', servers)).toMatchObject({
            server: subdomains,
            app: 'pass',
            path: '/login',
        });
        expect(matchServerUrl('https://pass.a.test/api/core/v4/users', servers)?.app).toBe('api');
        expect(matchServerUrl('https://b.test/pass/login', servers)).toMatchObject({
            server: shared,
            app: 'pass',
            path: '/login',
        });
        expect(matchServerUrl('https://b.test/account/authorize?x=1', servers)).toMatchObject({
            app: 'account',
            path: '/authorize',
        });
        expect(matchServerUrl('https://b.test/other', servers)).toBeUndefined();
        expect(matchServerUrl('https://evil.test/pass/login', servers)).toBeUndefined();
        expect(matchServerUrl('not a url', servers)).toBeUndefined();
    });

    it('detects account URLs of any server', () => {
        expect(isAccountUrl('https://account.a.test/u/0/pass', servers)).toBe(true);
        expect(isAccountUrl('https://b.test/account/login', servers)).toBe(true);
        expect(isAccountUrl('https://b.test/pass/login', servers)).toBe(false);
        expect(isAccountUrl(undefined, servers)).toBe(false);
    });

    it('lists the origins of every server', () => {
        expect(getAllServerOrigins(servers).sort()).toEqual(
            ['https://account.a.test', 'https://b.test', 'https://pass.a.test'].sort()
        );
        expect(findServerByOrigin('https://b.test/anything', servers)).toBe(shared);
        expect(findServerByOrigin('https://proton.me/', servers)).toBeUndefined();
    });
});

describe('leptiq key fingerprint', () => {
    const KEY = `-----BEGIN PGP PUBLIC KEY BLOCK-----

mDMEayCAyBYJKwYBBAHaRw8BAQdAzQlfeXe3Q1aKDBwgl/O+1S0pVuN2s8MkYDaZ
2XlHMQS0H0xlcHRpcSBUZXN0IDx0ZXN0QGV4YW1wbGUudGVzdD6IkAQTFgoAOBYh
BPj0r8J/+O2V54jH8SXIH6YlwW5IBQJrIIDIAhsDBQsJCAcCBhUKCQgLAgQWAgMB
Ah4BAheAAAoJECXIH6YlwW5IqaYBAPHEYNf4lR+kEE6OUOA7R0/CmjjYIhdTOUl6
C5BM5iDfAQCLzYlrnGn1GSY8rqvFVAqQPtnr6Qy1w9hBIPmvphkqCw==
=sFn1
-----END PGP PUBLIC KEY BLOCK-----`;

    it('computes the OpenPGP v4 fingerprint', async () => {
        expect(await getKeyFingerprint(KEY)).toBe('F8F4 AFC2 7FF8 ED95 E788 C7F1 25C8 1FA6 25C1 6E48');
    });

    it('still fingerprints unparseable keys', async () => {
        const a = await getKeyFingerprint('garbage');
        const b = await getKeyFingerprint('other garbage');
        expect(a).not.toBe(b);
        expect(a).toMatch(/^[0-9A-F ]+$/);
    });
});
