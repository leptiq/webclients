/**
 * Account app <-> extension bridge. The account app (and pass web app) of a
 * Leptiq server post messages to the page window; this script relays them
 * to the worker. The worker registers it at runtime on the origins of the
 * configured servers only (`scripting.registerContentScripts`), and it
 * checks the page origin again before relaying anything: the worker checks
 * the sender tab's origin a third time.
 */
import browser from '@proton/pass/lib/globals/browser';
import { logger } from '@proton/pass/utils/logger';
import { APPS } from '@proton/shared/lib/constants';

import { getAccountPageModulusKey, isBridgeOrigin } from '../../../lib/leptiq/accounts';
import type { LocalArea } from '../../../lib/leptiq/storage';
import { readAccountsState, readOrigins } from '../../../lib/leptiq/storage';
import { contentScriptMessage, sendMessage, successMessage } from '../../../lib/message/send-message';
import { WorkerMessageType } from '../../../types/messages';

const isConfiguredOrigin = async () => {
    try {
        return isBridgeOrigin(window.location.origin, await readOrigins(browser.storage.local as unknown as LocalArea));
    } catch {
        return false;
    }
};

/** The user trusted this server's modulus key in the extension: the account
 * page takes it rather than asking again (content scripts share the page's
 * localStorage). */
void (async () => {
    try {
        if (!(await isConfiguredOrigin())) return;
        const state = await readAccountsState(browser.storage.local as unknown as LocalArea);
        const key = getAccountPageModulusKey(state, window.location.href);
        if (key) window.localStorage.setItem('leptiq:trusted-modulus-key', key);
    } catch {
        /* the page asks instead */
    }
})();

window.addEventListener('message', async (message) => {
    try {
        if (
            message.origin === window.location.origin &&
            message.source === window &&
            message.data &&
            message.data?.type !== undefined &&
            message.data?.app === APPS.PROTONPASSBROWSEREXTENSION &&
            (await isConfiguredOrigin())
        ) {
            switch (message.data.type) {
                case WorkerMessageType.ACCOUNT_FORK:
                    return await sendMessage.on(
                        contentScriptMessage({
                            type: WorkerMessageType.ACCOUNT_FORK,
                            payload: message.data.payload,
                        }),
                        (response) =>
                            window.postMessage({
                                token: message.data?.token,
                                ...response,
                            })
                    );

                case WorkerMessageType.ACCOUNT_EXTENSION:
                    return await sendMessage(
                        contentScriptMessage({
                            type: WorkerMessageType.ACCOUNT_EXTENSION,
                        })
                    );

                case WorkerMessageType.ACCOUNT_ONBOARDING:
                    return await sendMessage(
                        contentScriptMessage({
                            type: WorkerMessageType.ACCOUNT_ONBOARDING,
                        })
                    );

                case WorkerMessageType.ACCOUNT_PROBE_2:
                    return await sendMessage.on(
                        contentScriptMessage({ type: WorkerMessageType.ACCOUNT_PROBE_2 }),
                        (response) =>
                            window.postMessage({
                                token: message.data?.token,
                                ...response,
                            })
                    );

                case WorkerMessageType.ACCOUNT_PROBE:
                    return window.postMessage(
                        successMessage({
                            token: message.data?.token,
                        })
                    );
            }
        }
    } catch (e) {
        logger.warn('[ContentScript::Fallback]', e);
    }
});
