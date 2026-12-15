import type { FC, PropsWithChildren } from 'react';
import { createContext, useContext, useEffect, useState } from 'react';

import browser from '@proton/pass/lib/globals/browser';
import type { MaybeNull } from '@proton/pass/types/utils';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { getServerId } from '@proton/shared/lib/leptiq/server';

import config from '../../../app/config';
import type { LeptiqAccountsState } from '../../leptiq/accounts';
import { ACCOUNTS_KEY, getCurrentServer, parseAccountsState } from '../../leptiq/accounts';
import { applyLeptiqServer } from '../../leptiq/config';
import type { LocalArea } from '../../leptiq/storage';
import { readAccountsState } from '../../leptiq/storage';

type LeptiqAccountsContextValue = {
    state: LeptiqAccountsState;
    /** The active account's server, else the one picked in the domain step */
    server: MaybeNull<LeptiqServer>;
};

const LeptiqAccountsContext = createContext<MaybeNull<LeptiqAccountsContextValue>>(null);

export const useLeptiqAccounts = (): LeptiqAccountsContextValue => {
    const value = useContext(LeptiqAccountsContext);
    if (!value) throw new Error('`LeptiqAccountsProvider` missing');
    return value;
};

const getServerKey = (state: LeptiqAccountsState) => {
    const server = getCurrentServer(state);
    return server ? `${getServerId(server)}|${server.discovery.ApiUrl}|${server.trustedModulusKey ?? ''}` : '';
};

/** Loads the Leptiq accounts and points this page's `config` at the current
 * server before rendering. When the current server changes (account switch,
 * domain step), the page reloads so nothing keeps the previous server. */
export const LeptiqAccountsProvider: FC<PropsWithChildren> = ({ children }) => {
    const [state, setState] = useState<MaybeNull<LeptiqAccountsState>>(null);

    useEffect(() => {
        let serverKey: MaybeNull<string> = null;

        const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
            if (area !== 'local' || !(ACCOUNTS_KEY in changes)) return;
            const next = parseAccountsState(changes[ACCOUNTS_KEY].newValue);
            if (serverKey !== null && getServerKey(next) !== serverKey) return window.location.reload();
            setState(next);
        };

        browser.storage.onChanged.addListener(onChanged);

        readAccountsState(browser.storage.local as unknown as LocalArea)
            .then((loaded) => {
                applyLeptiqServer(config, getCurrentServer(loaded));
                serverKey = getServerKey(loaded);
                setState(loaded);
            })
            .catch(() => setState(parseAccountsState(null)));

        return () => browser.storage.onChanged.removeListener(onChanged);
    }, []);

    if (!state) return null;

    return (
        <LeptiqAccountsContext.Provider value={{ state, server: getCurrentServer(state) }}>
            {children}
        </LeptiqAccountsContext.Provider>
    );
};

/** Provides a fixed accounts state (tests, previews) */
export const LeptiqAccountsStaticProvider: FC<PropsWithChildren<{ state: LeptiqAccountsState }>> = ({
    state,
    children,
}) => (
    <LeptiqAccountsContext.Provider value={{ state, server: getCurrentServer(state) }}>
        {children}
    </LeptiqAccountsContext.Provider>
);
