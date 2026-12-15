import {
    ACCOUNTS_KEY,
    activateAccount,
    createAccountsState,
    detachActive,
    getAccountPageModulusKey,
    getCurrentServer,
    getLeptiqOrigins,
    getStashKey,
    isBridgeOrigin,
    isPassAppUrl,
    parseAccountsState,
    registerLogin,
    registerLogout,
    removeAccount,
    setPendingServer,
    trustServerKey,
} from './accounts';
import { TEST_MODULUS_KEY, createMemoryArea, createServer } from './fixtures';
import { clearActiveItems, readAccountsState, restoreStash, stashActiveItems, writeAccountsState } from './storage';

const alpha = createServer('alpha.example');
const beta = createServer('beta.example');

/** Both servers hand out the same UserID and LocalID */
const SAME_USER = 'user-1';

describe('Leptiq accounts registry', () => {
    test('keys accounts per server and user: same UserID on two servers does not collide', () => {
        let state = setPendingServer(createAccountsState(), alpha);
        const first = registerLogin(state, SAME_USER, 1);
        expect(first.key).toBe('alpha.example/user-1');

        state = setPendingServer(detachActive(first.state), beta);
        const second = registerLogin(state, SAME_USER, 2);
        expect(second.key).toBe('beta.example/user-1');

        expect(Object.keys(second.state.accounts).sort()).toEqual(['alpha.example/user-1', 'beta.example/user-1']);
        expect(second.state.accounts['alpha.example/user-1'].server.domain).toBe('alpha.example');
        expect(second.state.accounts['beta.example/user-1'].server.domain).toBe('beta.example');
        expect(second.state.active).toBe('beta.example/user-1');
        expect(second.dropStash).toBeNull();
    });

    test('the current server follows the active account, else the pending one', () => {
        let state = setPendingServer(createAccountsState(), alpha);
        expect(getCurrentServer(state)?.domain).toBe('alpha.example');

        state = registerLogin(state, SAME_USER, 1).state;
        state = setPendingServer(detachActive(state), beta);
        expect(getCurrentServer(state)?.domain).toBe('beta.example');

        state = activateAccount(state, 'alpha.example/user-1', 3);
        expect(state.pending).toBeNull();
        expect(getCurrentServer(state)?.domain).toBe('alpha.example');
    });

    test('cannot pick a server while an account is active, nor an untrusted key', () => {
        const state = registerLogin(setPendingServer(createAccountsState(), alpha), SAME_USER, 1).state;
        expect(() => setPendingServer(state, beta)).toThrow();

        const custom = createServer('custom.example', { SrpModulusKey: TEST_MODULUS_KEY });
        expect(() => setPendingServer(createAccountsState(), custom)).toThrow();

        const trusted = setPendingServer(createAccountsState(), { ...custom, trustedModulusKey: TEST_MODULUS_KEY });
        expect(trusted.trustedKeys['custom.example']).toBe(TEST_MODULUS_KEY);
        expect(getCurrentServer(trusted)?.trustedModulusKey).toBe(TEST_MODULUS_KEY);
    });

    test('signing in again to a stashed account drops its stale stash', () => {
        let state = registerLogin(setPendingServer(createAccountsState(), alpha), SAME_USER, 1).state;
        state = setPendingServer(detachActive(state), alpha);
        expect(registerLogin(state, SAME_USER, 2).dropStash).toBe('alpha.example/user-1');
    });

    test('signing out forgets the active account only, and keeps its server for the next sign in', () => {
        let state = registerLogin(setPendingServer(createAccountsState(), alpha), SAME_USER, 1).state;
        state = registerLogin(setPendingServer(detachActive(state), beta), SAME_USER, 2).state;

        state = registerLogout(state);
        expect(Object.keys(state.accounts)).toEqual(['alpha.example/user-1']);
        expect(state.active).toBeNull();
        expect(state.pending?.domain).toBe('beta.example');

        expect(() =>
            removeAccount(activateAccount(state, 'alpha.example/user-1', 3), 'alpha.example/user-1')
        ).toThrow();
        expect(removeAccount(state, 'alpha.example/user-1').accounts).toEqual({});
    });

    test('drops a dangling active key when parsing', () => {
        const state = parseAccountsState(JSON.stringify({ ...createAccountsState(), active: 'nope/1' }));
        expect(state.active).toBeNull();
        expect(parseAccountsState('garbage')).toEqual(createAccountsState());
    });
});

describe('Leptiq account storage', () => {
    test('switching moves each account’s local data in and out of the active slot', async () => {
        const area = createMemoryArea({ version: '1.44.0', 'pass::qa': 'qa' });

        /* Sign in on alpha */
        let state = registerLogin(setPendingServer(createAccountsState(), alpha), SAME_USER, 1).state;
        await writeAccountsState(area, state);
        await area.set({ ps: 'alpha-session', state: 'alpha-cache', settings: 'alpha-settings' });

        /* Add an account: alpha is stashed, the slot is emptied */
        await stashActiveItems(area, 'alpha.example/user-1');
        state = detachActive(state);
        await clearActiveItems(area);
        await writeAccountsState(area, state);
        expect(area.data.ps).toBeUndefined();
        expect(area.data.version).toBe('1.44.0');
        expect(area.data['pass::qa']).toBe('qa');

        /* Sign in on beta with the same UserID */
        state = registerLogin(setPendingServer(state, beta), SAME_USER, 2).state;
        await writeAccountsState(area, state);
        await area.set({ ps: 'beta-session', state: 'beta-cache' });

        /* Switch back to alpha */
        await stashActiveItems(area, 'beta.example/user-1');
        await restoreStash(area, 'alpha.example/user-1');
        state = activateAccount(state, 'alpha.example/user-1', 3);
        await writeAccountsState(area, state);

        expect(area.data.ps).toBe('alpha-session');
        expect(area.data.state).toBe('alpha-cache');
        expect(area.data.settings).toBe('alpha-settings');
        expect(area.data[getStashKey('alpha.example/user-1')]).toBeUndefined();
        expect(area.data[getStashKey('beta.example/user-1')]).toEqual({ ps: 'beta-session', state: 'beta-cache' });

        const loaded = await readAccountsState(area);
        expect(loaded.active).toBe('alpha.example/user-1');
        expect(Object.keys(loaded.accounts)).toHaveLength(2);
        expect(area.data[ACCOUNTS_KEY]).toBeDefined();
    });

    test('clearing the active slot keeps the registry and other accounts’ stashes', async () => {
        const area = createMemoryArea({
            ps: 'x',
            features: 'f',
            [ACCOUNTS_KEY]: '{}',
            [getStashKey('beta.example/user-1')]: { ps: 'y' },
        });
        await clearActiveItems(area, ['features']);
        expect(Object.keys(area.data).sort()).toEqual(
            [ACCOUNTS_KEY, 'features', getStashKey('beta.example/user-1')].sort()
        );
    });
});

describe('Leptiq bridge origins', () => {
    const state = registerLogin(setPendingServer(createAccountsState(), alpha), SAME_USER, 1).state;
    const origins = getLeptiqOrigins(setPendingServer(detachActive(state), beta));

    test('relays only on the account and pass apps of configured servers', () => {
        expect(origins.bridge.sort()).toEqual(
            [
                'https://account.alpha.example',
                'https://pass.alpha.example',
                'https://account.beta.example',
                'https://pass.beta.example',
            ].sort()
        );
        expect(isBridgeOrigin('https://account.alpha.example', origins)).toBe(true);
        expect(isBridgeOrigin('https://account.beta.example', origins)).toBe(true);
        expect(isBridgeOrigin('https://alpha.example', origins)).toBe(false);
        expect(isBridgeOrigin('https://account.alpha.example.evil.com', origins)).toBe(false);
        expect(isBridgeOrigin('http://account.alpha.example', origins)).toBe(false);
        expect(isBridgeOrigin('https://account.proton.me', origins)).toBe(false);
        expect(isBridgeOrigin(undefined, origins)).toBe(false);
        expect(isBridgeOrigin('https://account.alpha.example', getLeptiqOrigins(createAccountsState()))).toBe(false);
    });

    test('recognises pass web apps on their own origin or under a path', () => {
        expect(isPassAppUrl('https://pass.alpha.example/u/0', origins)).toBe(true);
        expect(isPassAppUrl('https://account.alpha.example/', origins)).toBe(false);

        const shared = getLeptiqOrigins(
            setPendingServer(
                createAccountsState(),
                createServer('one.example', {
                    Apps: { account: 'https://one.example/account', pass: 'https://one.example/pass' },
                })
            )
        );
        expect(isPassAppUrl('https://one.example/pass/login', shared)).toBe(true);
        expect(isPassAppUrl('https://one.example/passport', shared)).toBe(false);
        expect(isPassAppUrl('https://one.example/account', shared)).toBe(false);
    });
});

describe('Leptiq modulus key hand-off', () => {
    const pathServer = createServer('gamma.example', {
        Apps: { account: 'https://gamma.example/account', pass: 'https://gamma.example/pass' },
    });
    const state = trustServerKey(
        trustServerKey(setPendingServer(createAccountsState(), pathServer), 'gamma.example', 'KEY-G'),
        'other.example',
        'KEY-O'
    );

    test('gives the account page of a server the key trusted for that server', () => {
        expect(getAccountPageModulusKey(state, 'https://gamma.example/account/login')).toBe('KEY-G');
        expect(getAccountPageModulusKey(state, 'https://gamma.example/account')).toBe('KEY-G');
    });

    test('gives nothing to other pages or servers', () => {
        expect(getAccountPageModulusKey(state, 'https://gamma.example/pass/login')).toBeUndefined();
        expect(getAccountPageModulusKey(state, 'https://gamma.example/accounts/x')).toBeUndefined();
        expect(getAccountPageModulusKey(state, 'https://evil.example/account/login')).toBeUndefined();
    });
});
