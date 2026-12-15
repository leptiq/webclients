import { useCallback, useMemo } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { usePassCore } from '@proton/pass/components/Core/PassCoreProvider';
import type { RequestForkData, RequestForkOptions } from '@proton/pass/lib/auth/fork';
import { getStateKey, requestFork } from '@proton/pass/lib/auth/fork';
import browser from '@proton/pass/lib/globals/browser';
import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { APPS } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import { useLeptiqAccounts } from '../components/Leptiq/LeptiqAccountsProvider';
import { CONNECT_PAGE_PATH } from '../leptiq/constants';
import { createForkRecord, getForkRecordKey } from '../leptiq/fork';
import { getMinimalHostPermissions } from '../utils/permissions';
import { assertTabsAPIAvailable } from '../utils/tabs';
import { getHostPermissionsWarning, useHostPermissions } from './useHostPermissions';

type UseRequestForkOptions = Partial<RequestForkOptions & { data: RequestForkData; replace: boolean }>;
type UseRequestForkWithPermissionsOptions = Partial<{ autoClose: boolean; replace: boolean }>;

export const useRequestFork = () => {
    const { endpoint } = usePassCore();
    const { server } = useLeptiqAccounts();

    return useCallback(
        async ({ data, replace, ...options }: UseRequestForkOptions) => {
            const open = (url: string) => {
                if (replace) return window.location.replace(url);
                if (assertTabsAPIAvailable(endpoint)) browser.tabs.create({ url }).catch(noop);
                else window.open(url, '_BLANK');
            };

            /** Leptiq: no server picked yet, the domain step comes first */
            if (!server) return open(browser.runtime.getURL(CONNECT_PAGE_PATH));

            /** Leptiq: sign in on the server's own account app */
            const { url, state } = requestFork({
                ...options,
                host: server.discovery.Apps.account,
                app: APPS.PROTONPASSBROWSEREXTENSION,
                plan: BUILD_TARGET === 'safari' && options.forkType === ForkType.SIGNUP ? 'free' : undefined,
            });

            /** Binds the fork to this server: the worker only accepts it from its account app */
            const record = JSON.stringify(createForkRecord(server, Date.now()));
            await browser.storage.session.set({ [getForkRecordKey(state)]: record }).catch(noop);

            if (data) await browser.storage.session.set({ [getStateKey(state)]: JSON.stringify(data) }).catch(noop);
            return open(url);
        },
        [server]
    );
};

/** Prompts for extension permissions required for login before navigating.
 * Essential on Firefox & Safari for fallback account communication to function. */
export const useRequestForkWithPermissions = ({ replace, autoClose }: UseRequestForkWithPermissionsOptions) => {
    const { createNotification, clearNotifications } = useNotifications();

    const { server } = useLeptiqAccounts();
    const accountFork = useRequestFork();

    /** Host permissions required for successful login on Proton domains.
     * Critical in Firefox & Safari for fallback account communication.
     * Does not request `<all_urls>` permissions needed for autofill. */
    const origins = useMemo(() => getMinimalHostPermissions(server), [server]);
    const [granted, request] = useHostPermissions(origins, clearNotifications);

    return async (forkType?: ForkType) => {
        clearNotifications();
        if (granted) return accountFork({ forkType, replace }).finally(() => autoClose && window.close());

        createNotification({
            type: 'error',
            expiration: -1,
            text: getHostPermissionsWarning(
                origins,
                <InlineLinkButton className="text-strong block" onClick={request}>
                    {c('Title').t`Grant permissions`}
                </InlineLinkButton>
            ),
        });
    };
};
