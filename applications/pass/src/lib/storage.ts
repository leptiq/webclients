import { deletePassDB, getPassDBs, parsePassDBName } from 'proton-pass-web/lib/database';
import { getStorageNamespace, splitNamespace, withNamespace } from 'proton-pass-web/lib/namespace';

import { getBiometricsStorageKey } from '@proton/pass/lib/auth/lock/biometrics/utils';
import type { EncryptedAuthSession } from '@proton/pass/lib/auth/session';
import { fileStorage } from '@proton/pass/lib/file-storage/fs';
import { FORCE_SYNC_STORAGE_PREFIX, getForceSyncStorageKey } from '@proton/pass/lib/sync/force-sync';
import type { Maybe } from '@proton/pass/types/utils';
import { prop } from '@proton/pass/utils/fp/lens';
import { logger } from '@proton/pass/utils/logger';
import noop from '@proton/utils/noop';

export const B2B_STORAGE_KEY = 'b2bEvents';
export const SETTINGS_STORAGE_KEY = 'settings';
export const TELEMETRY_STORAGE_KEY = 'telemetry';
export const SPOTLIGHT_STORAGE_KEY = 'onboarding';

/** Pass sessions live under their own prefix: on an origin shared with
 * the account, drive... apps, `ps-<localID>` holds their sessions, in
 * another format. Keys are `pass-ps-<localID>[@<namespace>]`. */
export const PASS_SESSION_PREFIX = 'pass-ps-';
const PASS_SESSION_RE = /^pass-ps-(\d+)(?:@(.+))?$/;

const getStorageKey =
    (prefix: string) =>
    (localID?: number, ns?: string): string =>
        localID !== undefined ? withNamespace(`${prefix}::${localID}`, ns) : prefix;

export const getSessionKey = (localId?: number, ns?: string) =>
    withNamespace(`${PASS_SESSION_PREFIX}${localId ?? 0}`, ns);

/** Parses a Pass session key: `undefined` for any other key. */
export const parseSessionKey = (key: string): Maybe<{ localID: number; namespace: string }> => {
    const match = key.match(PASS_SESSION_RE);
    if (!match) return undefined;
    const localID = parseInt(match[1], 10);
    return Number.isFinite(localID) ? { localID, namespace: match[2] ?? '' } : undefined;
};

export const getLocalIDFromSessionKey = (key: string) => parseSessionKey(key)?.localID ?? NaN;

export const getForceSyncKey = (localID?: number, ns?: string) => withNamespace(getForceSyncStorageKey(localID), ns);

export const getB2BEventsStorageKey = getStorageKey(B2B_STORAGE_KEY);
export const getSettingsStorageKey = getStorageKey(SETTINGS_STORAGE_KEY);
export const getTelemetryStorageKey = getStorageKey(TELEMETRY_STORAGE_KEY);
export const getSpotlightStorageKey = getStorageKey(SPOTLIGHT_STORAGE_KEY);

const LOCALID_STORAGE_KEYS = [
    SETTINGS_STORAGE_KEY,
    TELEMETRY_STORAGE_KEY,
    B2B_STORAGE_KEY,
    SPOTLIGHT_STORAGE_KEY,
    FORCE_SYNC_STORAGE_PREFIX,
];
const LOCALID_STORAGE_RE = new RegExp(`^(?:${LOCALID_STORAGE_KEYS.join('|')})::(\\d+)`);

/** Removes the local data of an account. Only touches keys Pass owns,
 * in the namespace `ns` (the running client's by default). */
export const clearUserLocalData = (localID: number, ns: string = getStorageNamespace()) => {
    localStorage.removeItem(getSessionKey(localID, ns));
    localStorage.removeItem(getSettingsStorageKey(localID, ns));
    localStorage.removeItem(getTelemetryStorageKey(localID, ns));
    localStorage.removeItem(getB2BEventsStorageKey(localID, ns));
    localStorage.removeItem(getSpotlightStorageKey(localID, ns));
    localStorage.removeItem(getForceSyncKey(localID, ns));
    localStorage.removeItem(getBiometricsStorageKey(localID, ns));

    /** Completely wipes all data from file storage on logout.
     * Note: If multiple tabs are open, this may interfere with
     * ongoing read/write operations in other tabs. This is considered
     * an acceptable edge-case for ensuring thorough data cleanup */
    void fileStorage.clearAll();
};

export const localGarbageCollect = async (encryptedSessions: EncryptedAuthSession[]): Promise<number[]> => {
    const dbs = await getPassDBs();
    const userIDs = new Set(encryptedSessions.map(prop('UserID')));
    const localIDs = new Set(encryptedSessions.map(prop('LocalID')));
    const garbagedLocalIDs = new Set<number>();

    /** Remove legacy non-indexed storage keys */
    localStorage.removeItem(TELEMETRY_STORAGE_KEY);
    localStorage.removeItem(B2B_STORAGE_KEY);

    const ns = getStorageNamespace();

    /** Wipe any local database that cannot be resumed due to a missing
     * local session. Databases of other servers are left alone. */
    for (const db of dbs) {
        const parsed = parsePassDBName(db);
        if (!parsed || parsed.namespace !== ns) continue;
        if (!userIDs.has(parsed.userID)) {
            logger.debug(`[GarbageCollect] Clearing stale database for ${parsed.userID}`);
            await deletePassDB(parsed.userID).catch(noop);
        }
    }

    /** Check for localID indexed storage keys : if we do not have a valid
     * session for this entry, remove it. Keys of other servers are left alone. */
    Object.keys(localStorage).forEach((storageKey) => {
        const { key, namespace } = splitNamespace(storageKey);
        if (namespace !== ns) return;
        const match = key.match(LOCALID_STORAGE_RE);
        if (match) {
            const localID = parseInt(match[1], 10);
            if (Number.isFinite(localID) && !localIDs.has(localID)) {
                garbagedLocalIDs.add(localID);
                logger.debug(`[GarbageCollect] Clearing stale "${storageKey}" storage`);
                localStorage.removeItem(storageKey);
            }
        }
    });

    return Array.from(garbagedLocalIDs);
};
