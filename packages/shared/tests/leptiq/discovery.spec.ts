import {
    DiscoveryError,
    compareVersions,
    fetchDiscovery,
    getRequiredClientVersion,
    normalizeDomain,
    parseDiscovery,
} from '../../lib/leptiq/discovery';
import { applyServerToConfig, connectServer, getServerOrigins, needsModulusTrust } from '../../lib/leptiq/server';

const document = {
    Code: 1000,
    Server: 'leptiq',
    Version: '0.2.0',
    MinClientVersions: { 'web-pass-extension': '1.44.0' },
    ApiUrl: 'https://pass.example.com/api/',
    Apps: { account: 'https://account.example.com', pass: 'https://pass.example.com/' },
    Products: ['pass'],
    Signup: { Invite: true, Oidc: { Name: 'Contoso', KeyMode: 'server' } },
    SrpModulusKey: null,
    SupportUrl: null,
};

const respond = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

const kind = (fn: () => unknown) => {
    try {
        fn();
    } catch (e) {
        return e instanceof DiscoveryError ? e.kind : 'other';
    }
    return 'none';
};

describe('normalizeDomain', () => {
    it('accepts what users type', () => {
        expect(normalizeDomain(' Example.com ')).toBe('example.com');
        expect(normalizeDomain('https://example.com/some/path')).toBe('example.com');
        expect(normalizeDomain('example.com:8443')).toBe('example.com:8443');
    });

    it('refuses plain HTTP and junk', () => {
        expect(kind(() => normalizeDomain('http://example.com'))).toBe('insecure');
        expect(kind(() => normalizeDomain('ftp://example.com'))).toBe('insecure');
        expect(kind(() => normalizeDomain(''))).toBe('invalid-domain');
        expect(kind(() => normalizeDomain('user:pw@example.com'))).toBe('invalid-domain');
    });
});

describe('parseDiscovery', () => {
    it('reads a document and trims trailing slashes', () => {
        const doc = parseDiscovery(document);
        expect(doc.ApiUrl).toBe('https://pass.example.com/api');
        expect(doc.Apps.pass).toBe('https://pass.example.com');
        expect(doc.Signup.Oidc).toEqual({ Name: 'Contoso', KeyMode: 'server' });
    });

    it('refuses other servers and insecure URLs', () => {
        expect(kind(() => parseDiscovery({ ...document, Server: 'other' }))).toBe('not-leptiq');
        expect(kind(() => parseDiscovery({ ...document, ApiUrl: 'http://pass.example.com/api' }))).toBe(
            'not-leptiq'
        );
        expect(kind(() => parseDiscovery({ ...document, Apps: { account: 'http://account.example.com' } }))).toBe(
            'not-leptiq'
        );
        expect(kind(() => parseDiscovery('<html>'))).toBe('not-leptiq');
    });
});

describe('fetchDiscovery', () => {
    it('reads the well-known document of the domain', async () => {
        let requested = '';
        const fetchFn = (async (url: string) => {
            requested = url;
            return new Response(JSON.stringify(document));
        }) as unknown as typeof fetch;
        await fetchDiscovery('example.com', fetchFn);
        expect(requested).toBe('https://example.com/.well-known/leptiq');
    });

    it('names the URL it tried when it fails', async () => {
        const error = await fetchDiscovery('example.com', respond({}, 404)).catch((e) => e);
        expect(error).toBeInstanceOf(DiscoveryError);
        expect(error.kind).toBe('not-leptiq');
        expect(error.url).toBe('https://example.com/.well-known/leptiq');
        expect(error.message).toContain('https://example.com/.well-known/leptiq');

        const offline = (async () => {
            throw new TypeError('Failed to fetch');
        }) as unknown as typeof fetch;
        expect((await fetchDiscovery('example.com', offline).catch((e) => e)).kind).toBe('unreachable');
    });
});

describe('versions', () => {
    it('compares versions', () => {
        expect(compareVersions('1.44.0', '1.44.0')).toBe(0);
        expect(compareVersions('1.43.9', '1.44.0')).toBe(-1);
        expect(compareVersions('1.45.0-beta.1', '1.44.0')).toBe(1);
        expect(compareVersions('2', '1.99.99')).toBe(1);
    });

    it('reports the version a server needs', () => {
        const doc = parseDiscovery(document);
        expect(getRequiredClientVersion(doc, 'web-pass-extension', '1.43.0')).toBe('1.44.0');
        expect(getRequiredClientVersion(doc, 'web-pass-extension', '1.44.0')).toBeUndefined();
        expect(getRequiredClientVersion(doc, 'web-pass', '0.1.0')).toBeUndefined();
    });
});

describe('servers', () => {
    it('connects and points a config at the server', async () => {
        const server = await connectServer('https://Example.com/', respond(document));
        expect(server.domain).toBe('example.com');
        const config = applyServerToConfig({ API_URL: 'https://pass.proton.me/api', SSO_URL: '' }, server);
        expect(config).toEqual({ API_URL: 'https://pass.example.com/api', SSO_URL: 'https://account.example.com' });
        expect(getServerOrigins(server)).toEqual(['https://pass.example.com', 'https://account.example.com']);
    });

    it('asks to trust a custom modulus key until the user did', async () => {
        const server = await connectServer('example.com', respond({ ...document, SrpModulusKey: 'KEY' }));
        expect(needsModulusTrust(server)).toBe(true);
        expect(needsModulusTrust({ ...server, trustedModulusKey: 'KEY' })).toBe(false);
        expect(needsModulusTrust({ ...server, trustedModulusKey: 'OLD' })).toBe(true);
    });
});
