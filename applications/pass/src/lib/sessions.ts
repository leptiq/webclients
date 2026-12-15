import { getStorageNamespace, withNamespace } from 'proton-pass-web/lib/namespace';
import { clearUserLocalData, getSessionKey, parseSessionKey } from 'proton-pass-web/lib/storage';

import type { EncryptedAuthSession } from '@proton/pass/lib/auth/session';
import { authStore } from '@proton/pass/lib/auth/store';
import { decodeUserData } from '@proton/pass/lib/auth/store.utils';
import type { SwitchableSession } from '@proton/pass/lib/auth/switch';
import type { Maybe } from '@proton/pass/types/utils';
import { first } from '@proton/pass/utils/array/first';
import { safeCall } from '@proton/pass/utils/fp/safe-call';
import { sortOn } from '@proton/pass/utils/fp/sort';
import { logger } from '@proton/pass/utils/logger';
import { STORAGE_PREFIX } from '@proton/shared/lib/authentication/persistedSessionStorage';

const LEGACY_SESSION_RE = new RegExp(`^${STORAGE_PREFIX}(\\d+)$`);

const parseSession = (raw: string | null): Maybe<EncryptedAuthSession> => {
    if (!raw) return undefined;
    try {
        const session = JSON.parse(raw);
        return authStore.validPersistedSession(session) ? session : undefined;
    } catch {
        return undefined;
    }
};

/** A Pass session (not the session of another app of the origin): it carries
 * its `LocalID` and the API credentials (cookies or tokens) Pass stores. */
const isPassSession = (session: Maybe<EncryptedAuthSession>): session is EncryptedAuthSession =>
    !!session && typeof session.LocalID === 'number';

/**
 * Pass used to store its sessions at `ps-<localID>`, the key the account,
 * drive... apps store theirs at, in another format. Moves the entries that
 * are Pass sessions to the Pass prefix and leaves every other one alone:
 * on an origin shared with those apps, they are not Pass's to delete.
 * The desktop app does not migrate: its legacy sessions were made against a
 * server it no longer knows.
 */
export const migrateLegacySessions = (ns: string = getStorageNamespace()): number[] => {
    if (DESKTOP_BUILD) return [];
    const migrated: number[] = [];

    Object.keys(localStorage).forEach((key) => {
        const match = key.match(LEGACY_SESSION_RE);
        if (!match) return;

        const raw = localStorage.getItem(key);
        const session = parseSession(raw);
        const localID = parseInt(match[1], 10);
        if (!isPassSession(session) || session.LocalID !== localID) return;

        const target = getSessionKey(localID, ns);
        if (!localStorage.getItem(target)) localStorage.setItem(target, raw!);
        localStorage.removeItem(key);
        migrated.push(localID);
        logger.info(`[Sessions] migrated legacy session for localID[${localID}]`);
    });

    return migrated;
};

export const getPersistedSession = (localID: Maybe<number>) =>
    parseSession(localStorage.getItem(getSessionKey(localID))) ?? null;

/** Sessions keys of Pass, in the namespace `ns` (all namespaces when `null`). */
const getSessionKeys = (ns: string | null = getStorageNamespace()) =>
    Object.keys(localStorage).flatMap((key) => {
        const parsed = parseSessionKey(key);
        if (!parsed || (ns !== null && parsed.namespace !== ns)) return [];
        return [{ key, ...parsed }];
    });

export const getPersistedLocalIDsForUserID = (UserID: string): number[] =>
    getSessionKeys()
        .filter(({ key }) => parseSession(localStorage.getItem(key))?.UserID === UserID)
        .map(({ localID }) => localID);

/** Pass sessions of the running client's namespace.
 * NOTE: as a side-effect this will wipe the local data of any invalid
 * Pass session. Keys Pass does not own are never touched. */
export const getPersistedSessions = (): EncryptedAuthSession[] => {
    migrateLegacySessions();

    return getSessionKeys().reduce<EncryptedAuthSession[]>((sessions, { key, localID, namespace }) => {
        const session = parseSession(localStorage.getItem(key));
        if (session) sessions.push(session);
        else clearUserLocalData(localID, namespace);
        return sessions;
    }, []);
};

/** Sessions of the other namespaces (other servers, desktop only). They are
 * listed for switching, never validated against the running client's API. */
const getRemoteSessions = (): { namespace: string; session: EncryptedAuthSession }[] => {
    const current = getStorageNamespace();
    return getSessionKeys(null).flatMap(({ key, namespace }) => {
        if (namespace === current || !namespace) return [];
        const session = parseSession(localStorage.getItem(key));
        return session ? [{ namespace, session }] : [];
    });
};

const toSwitchableSession = (encryptedSession: EncryptedAuthSession, server?: string): SwitchableSession => {
    const { userData, LocalID, lastUsedAt } = encryptedSession;
    const { PrimaryEmail = '', DisplayName = '' } = userData ? decodeUserData(userData) : {};

    return {
        DisplayName,
        lastUsedAt,
        LocalID: LocalID!,
        PrimaryEmail,
        UID: encryptedSession.UID,
        UserID: encryptedSession.UserID,
        ...(server ? { server, remote: server !== getStorageNamespace() } : {}),
    };
};

export const getSwitchableSessions = (): SwitchableSession[] => {
    const current = getStorageNamespace() || undefined;
    return [
        ...getPersistedSessions().map((session) => toSwitchableSession(session, current)),
        ...getRemoteSessions().map(({ namespace, session }) => toSwitchableSession(session, namespace)),
    ];
};

/** Resolves the most recent used localID */
export const getDefaultLocalID = (sessions: EncryptedAuthSession[]): Maybe<number> =>
    first(sessions.sort(sortOn('lastUsedAt')))?.LocalID;

const getPendingRevokeKey = () => withNamespace('rs');

export const getPendingRevocations = (): string[] => {
    const UIDs = safeCall(() => {
        const data = localStorage.getItem(getPendingRevokeKey());
        if (!data) return [];
        return JSON.parse(data);
    })();

    return Array.isArray(UIDs) ? (UIDs as string[]) : [];
};

export const setPendingRevocation = (UID: string): void => {
    const UIDs = getPendingRevocations();
    UIDs.push(UID);
    localStorage.setItem(getPendingRevokeKey(), JSON.stringify(UIDs));
};

export const clearPendingRevocations = () => localStorage.removeItem(getPendingRevokeKey());
