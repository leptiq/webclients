import * as db from 'proton-pass-web/lib/database';
import { getPassDBName, parsePassDBName } from 'proton-pass-web/lib/database';
import { setStorageNamespace } from 'proton-pass-web/lib/namespace';
import {
    getPersistedLocalIDsForUserID,
    getPersistedSession,
    getPersistedSessions,
    getSwitchableSessions,
    migrateLegacySessions,
} from 'proton-pass-web/lib/sessions';
import {
    clearUserLocalData,
    getForceSyncKey,
    getSessionKey,
    getSettingsStorageKey,
    localGarbageCollect,
    parseSessionKey,
} from 'proton-pass-web/lib/storage';

import { getBiometricsStorageKey } from '@proton/pass/lib/auth/lock/biometrics/utils';
import type { EncryptedAuthSession } from '@proton/pass/lib/auth/session';
import { createAuthStore, exposeAuthStore } from '@proton/pass/lib/auth/store';
import createMemoryStore from '@proton/shared/lib/helpers/store';

jest.mock('proton-pass-web/lib/database', () => ({
    ...jest.requireActual('proton-pass-web/lib/database'),
    deletePassDB: jest.fn(() => Promise.resolve()),
    getPassDBs: jest.fn(),
}));

exposeAuthStore(createAuthStore(createMemoryStore()));

const passSession = (LocalID: number, UserID: string, extra: object = {}) =>
    ({ LocalID, UserID, UID: `uid-${UserID}-${LocalID}`, blob: 'blob', cookies: true, ...extra }) as any;

/** What the account, drive, lumo... apps persist at `ps-<localID>` */
const accountSession = (UserID: string) => ({
    UserID,
    UID: `account-uid-${UserID}`,
    blob: 'account-blob',
    persistent: true,
    trusted: false,
    payloadVersion: 2,
});

const store = (key: string, value: object) => localStorage.setItem(key, JSON.stringify(value));

describe('Pass session storage', () => {
    beforeEach(() => {
        localStorage.clear();
        setStorageNamespace('');
        jest.clearAllMocks();
    });

    afterAll(() => setStorageNamespace(''));

    describe('keys', () => {
        test('Pass sessions have their own prefix', () => {
            expect(getSessionKey(0)).toBe('pass-ps-0');
            expect(getSessionKey(3, 'a.example')).toBe('pass-ps-3@a.example');
            expect(parseSessionKey('pass-ps-3@a.example:8443')).toEqual({ localID: 3, namespace: 'a.example:8443' });
            expect(parseSessionKey('pass-ps-3')).toEqual({ localID: 3, namespace: '' });
            expect(parseSessionKey('ps-3')).toBeUndefined();
        });

        test('no namespace keeps the existing key formats', () => {
            expect(getSettingsStorageKey(1)).toBe('settings::1');
            expect(getForceSyncKey(1)).toBe('forceSync::1');
            expect(getBiometricsStorageKey(1)).toBe('offlineKey_biometrics::1');
            expect(getPassDBName('user')).toBe('pass:db::user');
        });

        test('two servers returning the same LocalID and UserID do not collide', () => {
            const keysFor = (ns: string) => [
                getSessionKey(0, ns),
                getSettingsStorageKey(0, ns),
                getForceSyncKey(0, ns),
                getBiometricsStorageKey(0, ns),
                getPassDBName('same-user', ns),
            ];

            const a = keysFor('a.example');
            const b = keysFor('b.example');
            a.forEach((key, idx) => expect(key).not.toBe(b[idx]));
            expect(parsePassDBName(getPassDBName('same-user', 'b.example'))).toEqual({
                userID: 'same-user',
                namespace: 'b.example',
            });
        });
    });

    describe('legacy `ps-*` entries', () => {
        test('migrates Pass sessions and leaves the other apps sessions alone', () => {
            store('ps-0', passSession(0, 'pass-user'));
            store('ps-1', accountSession('account-user'));
            localStorage.setItem('ps-2', 'not json');

            expect(migrateLegacySessions()).toEqual([0]);

            expect(localStorage.getItem('ps-0')).toBeNull();
            expect(JSON.parse(localStorage.getItem('pass-ps-0')!).UserID).toBe('pass-user');
            expect(JSON.parse(localStorage.getItem('ps-1')!).UserID).toBe('account-user');
            expect(localStorage.getItem('ps-2')).toBe('not json');
        });

        test('does not overwrite an existing Pass session', () => {
            store('ps-0', passSession(0, 'old'));
            store('pass-ps-0', passSession(0, 'new'));
            migrateLegacySessions();
            expect(getPersistedSession(0)?.UserID).toBe('new');
            expect(localStorage.getItem('ps-0')).toBeNull();
        });

        test('reading sessions never deletes keys Pass does not own', () => {
            store('ps-1', accountSession('account-user'));
            localStorage.setItem('ps-5', 'garbage');
            store('settings::1', { theme: 1 });
            store('pass-ps-0', passSession(0, 'pass-user'));
            store('pass-ps-4', { invalid: true });

            const sessions = getPersistedSessions();

            expect(sessions.map(({ UserID }) => UserID)).toEqual(['pass-user']);
            expect(localStorage.getItem('ps-1')).not.toBeNull();
            expect(localStorage.getItem('ps-5')).toBe('garbage');
            expect(localStorage.getItem('settings::1')).not.toBeNull();
            /** Invalid Pass sessions are Pass's own: removed */
            expect(localStorage.getItem('pass-ps-4')).toBeNull();
        });
    });

    describe('server namespaces (desktop)', () => {
        beforeEach(() => {
            store('pass-ps-0@a.example', passSession(0, 'same-user', { lastUsedAt: 1 }));
            store('pass-ps-0@b.example', passSession(0, 'same-user', { lastUsedAt: 2 }));
            store('pass-ps-1@b.example', passSession(1, 'other-user'));
            store('settings::0@a.example', { a: true });
            store('settings::0@b.example', { b: true });
        });

        test('only the sessions of the active server are resumable', () => {
            setStorageNamespace('a.example');
            expect(getPersistedSessions().map(({ UID }) => UID)).toEqual(['uid-same-user-0']);
            expect(getPersistedSession(0)?.lastUsedAt).toBe(1);
            expect(getPersistedLocalIDsForUserID('same-user')).toEqual([0]);

            setStorageNamespace('b.example');
            expect(getPersistedSession(0)?.lastUsedAt).toBe(2);
            expect(getPersistedLocalIDsForUserID('other-user')).toEqual([1]);
        });

        test('switchable sessions list every server, flagging the other ones', () => {
            setStorageNamespace('a.example');
            const sessions = getSwitchableSessions();

            expect(sessions).toHaveLength(3);
            expect(sessions.filter(({ remote }) => !remote).map(({ server }) => server)).toEqual(['a.example']);
            expect(sessions.filter(({ remote }) => remote).map(({ server }) => server)).toEqual([
                'b.example',
                'b.example',
            ]);
        });

        test('clearing an account only touches its server', () => {
            setStorageNamespace('a.example');
            clearUserLocalData(0);

            expect(localStorage.getItem('pass-ps-0@a.example')).toBeNull();
            expect(localStorage.getItem('settings::0@a.example')).toBeNull();
            expect(localStorage.getItem('pass-ps-0@b.example')).not.toBeNull();
            expect(localStorage.getItem('settings::0@b.example')).not.toBeNull();

            clearUserLocalData(1, 'b.example');
            expect(localStorage.getItem('pass-ps-1@b.example')).toBeNull();
        });

        test('garbage collection leaves other servers alone', async () => {
            (db.getPassDBs as jest.Mock).mockResolvedValue([
                getPassDBName('same-user', 'a.example'),
                getPassDBName('stale-user', 'a.example'),
                getPassDBName('stale-user', 'b.example'),
            ]);
            store('settings::7@a.example', {});
            store('settings::7@b.example', {});

            setStorageNamespace('a.example');
            const garbaged = await localGarbageCollect([{ UserID: 'same-user', LocalID: 0 } as EncryptedAuthSession]);

            expect(garbaged).toEqual([7]);
            expect(db.deletePassDB).toHaveBeenCalledTimes(1);
            expect(db.deletePassDB).toHaveBeenCalledWith('stale-user');
            expect(localStorage.getItem('settings::7@a.example')).toBeNull();
            expect(localStorage.getItem('settings::7@b.example')).not.toBeNull();
            expect(localStorage.getItem('settings::0@b.example')).not.toBeNull();
        });
    });
});
