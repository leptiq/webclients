/** Moves accounts' local data in and out of the active slot (see `./accounts`). */
import type { LeptiqAccountsState, LeptiqOrigins } from './accounts';
import {
    ACCOUNTS_KEY,
    ORIGINS_KEY,
    getLeptiqOrigins,
    getStashKey,
    isAccountLocalKey,
    parseAccountsState,
} from './accounts';

/** The subset of `browser.storage.local` used here */
export type LocalArea = {
    get: (keys?: null | string | string[]) => Promise<Record<string, any>>;
    set: (items: Record<string, any>) => Promise<void>;
    remove: (keys: string | string[]) => Promise<void>;
};

export const readAccountsState = async (area: LocalArea): Promise<LeptiqAccountsState> =>
    parseAccountsState((await area.get(ACCOUNTS_KEY))[ACCOUNTS_KEY]);

/** Saves the registry and the origins content scripts read. */
export const writeAccountsState = async (area: LocalArea, state: LeptiqAccountsState): Promise<LeptiqOrigins> => {
    const origins = getLeptiqOrigins(state);
    await area.set({ [ACCOUNTS_KEY]: JSON.stringify(state), [ORIGINS_KEY]: origins });
    return origins;
};

export const readOrigins = async (area: Pick<LocalArea, 'get'>): Promise<LeptiqOrigins> => {
    const value = (await area.get(ORIGINS_KEY))[ORIGINS_KEY];
    return {
        bridge: Array.isArray(value?.bridge) ? value.bridge : [],
        passApps: Array.isArray(value?.passApps) ? value.passApps : [],
    };
};

/** Local items of the active slot */
export const getActiveItems = async (area: LocalArea): Promise<Record<string, any>> => {
    const all = await area.get(null);
    return Object.fromEntries(Object.entries(all).filter(([key]) => isAccountLocalKey(key)));
};

/** Removes the active slot's items, except `preserve`. */
export const clearActiveItems = async (area: LocalArea, preserve: string[] = []) => {
    const keys = Object.keys(await getActiveItems(area)).filter((key) => !preserve.includes(key));
    if (keys.length) await area.remove(keys);
};

/** Copies the active slot's items to the stash of `accountKey`. */
export const stashActiveItems = async (area: LocalArea, accountKey: string) => {
    const items = await getActiveItems(area);
    await area.set({ [getStashKey(accountKey)]: items });
};

/** Moves the stash of `accountKey` into the (cleared) active slot. */
export const restoreStash = async (area: LocalArea, accountKey: string) => {
    const stashKey = getStashKey(accountKey);
    const items = (await area.get(stashKey))[stashKey];
    await clearActiveItems(area);
    if (items && typeof items === 'object') await area.set(items);
    await area.remove(stashKey);
};

export const readStash = async (area: LocalArea, accountKey: string): Promise<Record<string, any> | null> => {
    const stashKey = getStashKey(accountKey);
    return (await area.get(stashKey))[stashKey] ?? null;
};

export const dropStash = (area: LocalArea, accountKey: string) => area.remove(getStashKey(accountKey));
