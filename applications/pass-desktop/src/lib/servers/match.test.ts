import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

import {
    fixSSOLocation,
    getAccountModulusKey,
    getModulusTrustScript,
    getPassLoginServer,
    isAccountPage,
    isInAppSignInUrl,
    isSSOWindowUrl,
    isServerRequest,
    isSignupUrl,
} from './match';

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

/** Subdomain layout */
const a = makeServer('a.test', 'https://pass.a.test/api', {
    account: 'https://account.a.test',
    pass: 'https://pass.a.test',
});

/** Path layout, added later at runtime */
const b = makeServer('b.test:8443', 'https://b.test:8443/api', {
    account: 'https://b.test:8443/account',
    pass: 'https://b.test:8443/pass',
});

describe('main process server matching', () => {
    test('headers are rewritten for every configured server, and only for them', () => {
        expect(isServerRequest('https://pass.a.test/api/core/v4/users', [a])).toBe(true);
        expect(isServerRequest('https://account.a.test/login', [a])).toBe(true);
        expect(isServerRequest('https://b.test:8443/api/core/v4/users', [a])).toBe(false);
        expect(isServerRequest('https://b.test:8443/api/core/v4/users', [a, b])).toBe(true);
        expect(isServerRequest('https://b.test/api', [a, b])).toBe(false);
        expect(isServerRequest('https://pass.proton.me/api/core/v4/users', [a, b])).toBe(false);
        expect(isServerRequest('https://sso.idp.test/saml', [a, b])).toBe(false);
    });

    test('the account redirect to Pass `/login` is caught per server', () => {
        const servers = [a, b];
        expect(getPassLoginServer('https://pass.a.test/login#selector=x', servers)).toBe(a);
        expect(getPassLoginServer('https://b.test:8443/pass/login#selector=x', servers)).toBe(b);
        expect(getPassLoginServer('https://b.test:8443/login', servers)).toBeUndefined();
        expect(getPassLoginServer('https://account.a.test/login', servers)).toBeUndefined();
        expect(getPassLoginServer('https://pass.proton.me/login', servers)).toBeUndefined();
    });

    test('in-app sign-in routes', () => {
        const servers = [a, b];
        expect(isInAppSignInUrl('https://account.a.test/authorize?app=proton-pass', servers)).toBe(true);
        expect(isInAppSignInUrl('https://b.test:8443/account/login', servers)).toBe(true);
        expect(isInAppSignInUrl('https://b.test:8443/account/u/0/pass', servers)).toBe(false);
        expect(isInAppSignInUrl('https://account.proton.me/authorize', servers)).toBe(false);
    });

    test('sign-up opens externally, SSO in a window', () => {
        const servers = [a, b];
        expect(isSignupUrl(`https://b.test:8443/account/authorize?t=${ForkType.SIGNUP}`, servers)).toBe(true);
        expect(isSignupUrl('https://b.test:8443/account/authorize', servers)).toBe(false);
        expect(isSSOWindowUrl('https://account.a.test/api/auth/sso/x', servers)).toBe(true);
        expect(isSSOWindowUrl('https://b.test:8443/account/auth/sso', servers)).toBe(true);
        expect(isSSOWindowUrl('https://b.test:8443/pass/auth/sso', servers)).toBe(false);
    });

    test('account pages of any server', () => {
        expect(isAccountPage('https://b.test:8443/account/u/0/pass', [a, b])).toBe(true);
        expect(isAccountPage('https://b.test:8443/account/u/0/pass', [a])).toBe(false);
        expect(isAccountPage(undefined, [a, b])).toBe(false);
        expect(isAccountPage('file:///app/index.html#/u/0', [a, b])).toBe(false);
    });

    test('SSO callbacks go back to the account app of the answering server', () => {
        expect(fixSSOLocation('https://pass.a.test/api/auth/saml', 'https://wrong.test/sso/cb?x=1', [a])).toBe(
            'https://account.a.test/sso/cb?x=1'
        );
        expect(fixSSOLocation('https://pass.a.test/api/auth/saml', 'https://account.a.test/cb', [a])).toBeUndefined();
        expect(fixSSOLocation('https://pass.a.test/api/other', 'https://wrong.test/cb', [a])).toBeUndefined();
        expect(fixSSOLocation('https://evil.test/auth/saml', 'https://wrong.test/cb', [a])).toBeUndefined();
    });

    test('hands the trusted modulus key to the account page of its server only', () => {
        const trusted = { ...b, trustedModulusKey: 'KEY-B' };
        expect(getAccountModulusKey('https://b.test:8443/account/login', [a, trusted])).toBe('KEY-B');
        expect(getAccountModulusKey('https://b.test:8443/pass/login', [a, trusted])).toBeUndefined();
        expect(getAccountModulusKey('https://account.a.test/login', [a, trusted])).toBeUndefined();
        expect(getAccountModulusKey('https://evil.test/account/login', [a, trusted])).toBeUndefined();
        expect(getModulusTrustScript('a"b')).toContain(`'leptiq:trusted-modulus-key', "a\\"b"`);
    });
});
