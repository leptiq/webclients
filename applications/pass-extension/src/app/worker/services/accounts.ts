/**
 * Leptiq accounts in the worker (see `lib/leptiq/accounts.ts` for the
 * storage layout). One account is active at a time: its local data lives in
 * the regular storage keys and `config` points at its server. Switching
 * stashes the active account's data, signs it out locally (soft logout, the
 * session is not revoked), restores the target's data and resumes its
 * persisted session. The worker's single API client follows `config.API_URL`
 * (see `withLiveApiUrl`), so no worker reload is needed.
 */
import type { Runtime } from 'webextension-polyfill';

import { api } from '@proton/pass/lib/api/api';
import browser from '@proton/pass/lib/globals/browser';
import { cacheCancel, stopEventPolling } from '@proton/pass/store/actions/creators/client';
import { registerStoreEffect } from '@proton/pass/store/connect/effect';
import { selectUser } from '@proton/pass/store/selectors/user';
import { AppStatus } from '@proton/pass/types/worker/state';
import { asyncLock } from '@proton/pass/utils/fp/promises';
import { logger } from '@proton/pass/utils/logger';
import { revoke } from '@proton/shared/lib/api/auth';
import { getClientID } from '@proton/shared/lib/apps/helper';
import { getAppVersionHeaders } from '@proton/shared/lib/fetch/headers';
import { parseDiscovery } from '@proton/shared/lib/leptiq/discovery';
import { connectServer, getServerId } from '@proton/shared/lib/leptiq/server';
import noop from '@proton/utils/noop';

import type { LeptiqAccountsState, LeptiqOrigins } from '../../../lib/leptiq/accounts';
import {
    ACCOUNTS_KEY,
    GLOBAL_LOCAL_KEYS,
    ORIGINS_KEY,
    activateAccount,
    createAccountsState,
    detachActive,
    getActiveAccount,
    getBridgeMatches,
    getCurrentServer,
    getLeptiqOrigins,
    getStashKey,
    isBridgeOrigin,
    registerLogin,
    registerLogout,
    removeAccount,
    setAccountProfile,
    setPendingServer,
    trustServerKey,
    updateServer,
} from '../../../lib/leptiq/accounts';
import { applyLeptiqServer } from '../../../lib/leptiq/config';
import type { LocalArea } from '../../../lib/leptiq/storage';
import {
    clearActiveItems,
    dropStash,
    readAccountsState,
    readStash,
    restoreStash,
    stashActiveItems,
    writeAccountsState,
} from '../../../lib/leptiq/storage';
import type { MessageHandlerCallback } from '../../../lib/message/message-broker';
import { WorkerMessageType } from '../../../types/messages';
import config from '../../config';
import WorkerMessageBroker from '../channel';
import { withContext } from '../context/inject';
import { shouldForceLock } from './auth/auth.utils';

export const BRIDGE_SCRIPT_ID = 'leptiq-account-bridge';

/** Re-read a server's discovery document when older than this */
const DISCOVERY_MAX_AGE = 6 * 60 * 60 * 1_000;

const getSenderUrl = (sender: Runtime.MessageSender) => sender.tab?.url ?? sender.url;
const getSenderOrigin = (sender: Runtime.MessageSender) => {
    try {
        const url = getSenderUrl(sender);
        return url ? new URL(url).origin : undefined;
    } catch {
        return undefined;
    }
};

export const createAccountsService = () => {
    const area = browser.storage.local as unknown as LocalArea;

    let state: LeptiqAccountsState = createAccountsState();
    let origins: LeptiqOrigins = getLeptiqOrigins(state);
    let detaching = false;
    let cleanup: Promise<unknown> = Promise.resolve();
    let resolveReady: () => void = noop;
    const ready = new Promise<void>((resolve) => (resolveReady = resolve));

    /** (Re-)registers the account bridge content script on the known servers' origins */
    const syncBridgeScripts = async () => {
        if (BUILD_TARGET === 'safari') return;
        const matches = getBridgeMatches(origins);

        try {
            const registered = await browser.scripting.getRegisteredContentScripts({ ids: [BRIDGE_SCRIPT_ID] });
            if (registered.length > 0) await browser.scripting.unregisterContentScripts({ ids: [BRIDGE_SCRIPT_ID] });
            if (matches.length === 0) return;

            await browser.scripting.registerContentScripts([
                {
                    id: BRIDGE_SCRIPT_ID,
                    js: ['external.js'],
                    matches,
                    runAt: 'document_end',
                    allFrames: false,
                    persistAcrossSessions: true,
                },
            ]);
        } catch (err) {
            logger.warn('[Accounts] could not register the account bridge', err);
        }
    };

    /** Points this realm at the current server */
    const apply = withContext<() => Promise<void>>(async (ctx) => {
        const server = getCurrentServer(state);
        applyLeptiqServer(config, server);
        ctx.service.apiProxy.sync?.();
        ctx.service.sentry?.init();
        await syncBridgeScripts();
    });

    const save = async (next: LeptiqAccountsState) => {
        state = next;
        origins = await writeAccountsState(area, state);
    };

    /** Re-reads the current server's discovery document (addresses may move) */
    const refresh = async (force = false) => {
        const server = getCurrentServer(state);
        if (!server || (!force && Date.now() - server.fetchedAt < DISCOVERY_MAX_AGE)) return;

        try {
            const fresh = await connectServer(server.domain);
            if (getServerId(fresh) !== getServerId(server)) return;
            await save(updateServer(state, fresh));
            await apply();
        } catch (err) {
            logger.info('[Accounts] discovery refresh failed', err);
        }
    };

    const init = withContext<() => Promise<void>>(async (ctx) => {
        try {
            state = await readAccountsState(area);
            await save(state);
            await apply();
        } catch (err) {
            logger.error('[Accounts] could not load accounts', err);
        } finally {
            resolveReady();
        }

        /** Keep the account list's email up to date */
        registerStoreEffect(ctx.service.store, selectUser, (user) => {
            if (!user || !state.active) return;
            const next = setAccountProfile(state, state.active, {
                email: user.Email || user.Name,
                displayName: user.DisplayName || undefined,
            });
            if (next !== state) void save(next);
        });

        void ctx.service.connectivity.check().catch(noop);
        void refresh();
    });

    /** A session was established (fork consumed or session resumed) */
    const onLoginComplete = async (UserID: string | undefined) => {
        await ready;
        if (!UserID) return;
        try {
            const result = registerLogin(state, UserID, Date.now());
            if (result.dropStash) await dropStash(area, result.dropStash);
            await save(result.state);
            await apply();
        } catch (err) {
            logger.warn('[Accounts] login without a selected server', err);
        }
    };

    /** The active account signed out. `clear` is its local data cleanup. */
    const onLogoutComplete = (clear: Promise<unknown>) => {
        cleanup = clear;
        if (detaching) return;
        void ready
            .then(() => save(registerLogout(state)))
            .then(() => apply())
            .catch(noop);
    };

    /** Puts the active account aside: its data goes to its stash, then a local sign out */
    const detach = withContext<() => Promise<void>>(async (ctx) => {
        const active = getActiveAccount(state);

        if (active) {
            ctx.service.store.dispatch(cacheCancel());
            ctx.service.store.dispatch(stopEventPolling());
            await api.idle();
            await stashActiveItems(area, active.key);
        }

        detaching = true;
        try {
            await save(detachActive(state));
            await ctx.service.auth.logout({ soft: true, broadcast: true });
            await cleanup;
            await clearActiveItems(area);
        } finally {
            detaching = false;
        }

        await apply();
    });

    const switchAccount = asyncLock(
        withContext<(key: string) => Promise<boolean>>(async (ctx, key) => {
            await ready;
            if (state.active === key) return true;
            if (!state.accounts[key]) throw new Error('Unknown account');

            await detach();
            await restoreStash(area, key);
            await save(activateAccount(state, key, Date.now()));
            await apply();
            void refresh();

            /** The soft logout left the worker UNAUTHORIZED, where `init` does not resume */
            ctx.setStatus(AppStatus.IDLE);
            await ctx.service.auth.init({ forceLock: await shouldForceLock(), retryable: false });
            return true;
        })
    );

    const addAccount = asyncLock(async () => {
        await ready;
        await detach();
        return true;
    });

    /** Signs out of an inactive account: best-effort session revocation, then forget its data */
    const removeInactiveAccount = asyncLock(async (key: string) => {
        await ready;
        const account = state.accounts[key];
        if (!account) return true;

        try {
            const stash = await readStash(area, key);
            const ps = typeof stash?.ps === 'string' ? JSON.parse(stash.ps) : null;

            if (ps?.UID && ps?.AccessToken) {
                const { url, method } = revoke();
                await fetch(`${account.server.discovery.ApiUrl}/${url}`, {
                    method: method.toUpperCase(),
                    credentials: 'omit',
                    headers: {
                        'x-pm-uid': ps.UID,
                        Authorization: `Bearer ${ps.AccessToken}`,
                        ...getAppVersionHeaders(getClientID(config.APP_NAME), config.APP_VERSION),
                    },
                }).catch(noop);
            }
        } catch {}

        await dropStash(area, key);
        await save(removeAccount(state, key));
        await apply();
        return true;
    });

    const handleServerSet: MessageHandlerCallback<WorkerMessageType.LEPTIQ_SERVER_SET> = async ({ payload }) => {
        await ready;
        const server = payload.server
            ? { ...payload.server, discovery: parseDiscovery(payload.server.discovery) }
            : null;

        await save(setPendingServer(state, server));
        await apply();
        return true;
    };

    const handleServerTrust: MessageHandlerCallback<WorkerMessageType.LEPTIQ_SERVER_TRUST> = async ({ payload }) => {
        await ready;
        const server = getCurrentServer(state);
        if (!server || getServerId(server) !== payload.serverId || server.discovery.SrpModulusKey !== payload.key) {
            throw new Error('This is not the key of the current server');
        }

        await save(trustServerKey(state, payload.serverId, payload.key));
        await apply();
        return true;
    };

    WorkerMessageBroker.registerMessage(WorkerMessageType.LEPTIQ_SERVER_SET, handleServerSet);
    WorkerMessageBroker.registerMessage(WorkerMessageType.LEPTIQ_SERVER_TRUST, handleServerTrust);
    WorkerMessageBroker.registerMessage(WorkerMessageType.LEPTIQ_ACCOUNT_ADD, () => addAccount());
    WorkerMessageBroker.registerMessage(WorkerMessageType.LEPTIQ_ACCOUNT_SWITCH, ({ payload }) =>
        switchAccount(payload.key)
    );
    WorkerMessageBroker.registerMessage(WorkerMessageType.LEPTIQ_ACCOUNT_REMOVE, ({ payload }) =>
        removeInactiveAccount(payload.key)
    );

    return {
        ready,
        init,
        refresh,
        getState: () => state,
        getCurrentServer: () => getCurrentServer(state),
        /** Local items a sign out must keep: registry, other accounts' stashes, globals */
        getPreservedKeys: () => [
            ACCOUNTS_KEY,
            ORIGINS_KEY,
            ...GLOBAL_LOCAL_KEYS,
            ...Object.keys(state.accounts).map(getStashKey),
        ],
        /** Whether a message comes from the account or pass app of a known server */
        isBridgeSender: (sender: Runtime.MessageSender) => isBridgeOrigin(getSenderOrigin(sender), origins),
        getSenderUrl,
        onLoginComplete,
        onLogoutComplete,
    };
};

export type AccountsService = ReturnType<typeof createAccountsService>;

/** Guards a message the account bridge relays: only from the account or pass
 * app of a known server (the browser reports the sender tab's URL). */
export const withBridgeSender = <T extends WorkerMessageType>(handler: MessageHandlerCallback<T>) =>
    withContext<MessageHandlerCallback<T>>((ctx, message, sender) => {
        if (!ctx.service.accounts.isBridgeSender(sender)) throw new Error('Unauthorized origin');
        return handler(message, sender);
    });
