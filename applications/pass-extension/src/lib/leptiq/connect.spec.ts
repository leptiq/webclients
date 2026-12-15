import { connectToServer, acceptServerKey, checkServer, LEPTIQ_CLIENT_NAME } from './connect';
import { TEST_MODULUS_FINGERPRINT, TEST_MODULUS_KEY, createDiscovery, createServer } from './fixtures';

const respond = (body: unknown, status = 200) =>
    jest.fn(async () => ({ ok: status < 400, status, json: async () => body }) as unknown as Response);

const options = (fetchFn: typeof fetch, trustedKeys: Record<string, string> = {}) => ({
    trustedKeys,
    version: '1.44.0',
    fetchFn,
});

describe('Leptiq domain step', () => {
    test('reads the discovery document of the domain over HTTPS', async () => {
        const fetchFn = respond(createDiscovery('example.com'));
        const result = await connectToServer('  Example.com/ ', options(fetchFn));

        expect(fetchFn).toHaveBeenCalledWith('https://example.com/.well-known/leptiq', expect.anything());
        expect(result.type).toBe('ok');
        if (result.type === 'ok') expect(result.server.domain).toBe('example.com');
    });

    test('refuses plain HTTP without fetching', async () => {
        const fetchFn = respond(createDiscovery('example.com'));
        const result = await connectToServer('http://example.com', options(fetchFn));

        expect(fetchFn).not.toHaveBeenCalled();
        expect(result).toMatchObject({ type: 'error', message: expect.stringMatching(/HTTPS/) });
    });

    test('names the URL it tried when the server is unreachable', async () => {
        const fetchFn = jest.fn(async () => {
            throw new TypeError('Failed to fetch');
        });
        const result = await connectToServer('nowhere.example', options(fetchFn as unknown as typeof fetch));

        expect(result).toMatchObject({ type: 'error', url: 'https://nowhere.example/.well-known/leptiq' });
        if (result.type === 'error') expect(result.message).toContain('https://nowhere.example/.well-known/leptiq');
    });

    test('rejects servers that are not Leptiq', async () => {
        const result = await connectToServer('example.com', options(respond({ hello: 'world' })));
        expect(result).toMatchObject({ type: 'error', message: expect.stringContaining('https://example.com') });

        const notFound = await connectToServer('example.com', options(respond({}, 404)));
        expect(notFound).toMatchObject({ type: 'error', message: expect.stringContaining('HTTP 404') });
    });

    test('asks to trust a custom modulus key and shows its OpenPGP fingerprint', async () => {
        const fetchFn = respond(createDiscovery('example.com', { SrpModulusKey: TEST_MODULUS_KEY }));
        const result = await connectToServer('example.com', options(fetchFn));

        expect(result).toMatchObject({ type: 'trust', fingerprint: TEST_MODULUS_FINGERPRINT, changed: false });
        if (result.type === 'trust') {
            expect(acceptServerKey(result.server).trustedModulusKey).toBe(TEST_MODULUS_KEY);
        }
    });

    test('remembers a trusted key per server, and asks again when it changes', async () => {
        const server = createServer('example.com', { SrpModulusKey: TEST_MODULUS_KEY });

        const trusted = await checkServer(server, {
            trustedKeys: { 'example.com': TEST_MODULUS_KEY },
            version: '1.44.0',
        });
        expect(trusted.type).toBe('ok');

        /* trusted for another server only */
        const other = await checkServer(server, { trustedKeys: { 'other.com': TEST_MODULUS_KEY }, version: '1.44.0' });
        expect(other).toMatchObject({ type: 'trust', changed: false });

        const changed = await checkServer(server, { trustedKeys: { 'example.com': 'old key' }, version: '1.44.0' });
        expect(changed).toMatchObject({ type: 'trust', changed: true });
    });

    test('stops when the extension is older than the server accepts', async () => {
        const discovery = createDiscovery('example.com', { MinClientVersions: { [LEPTIQ_CLIENT_NAME]: '1.45.0' } });
        const result = await connectToServer('example.com', options(respond(discovery)));
        expect(result).toMatchObject({ type: 'outdated', required: '1.45.0' });

        const ok = await connectToServer('example.com', { ...options(respond(discovery)), version: '1.45.0-dev' });
        expect(ok.type).toBe('ok');
    });
});
