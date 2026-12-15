import { type FC, useCallback } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useAppState } from '@proton/pass/components/Core/AppStateProvider';
import { useLobbyConnectivityBar } from '@proton/pass/components/Core/ConnectivityProvider';
import { LobbyContent } from '@proton/pass/components/Layout/Lobby/LobbyContent';
import { LobbyLayout } from '@proton/pass/components/Layout/Lobby/LobbyLayout';
import { clientBooted, clientBusy, clientErrored } from '@proton/pass/lib/client';
import browser from '@proton/pass/lib/globals/browser';
import { or } from '@proton/pass/utils/fp/predicates';
import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { PASS_APP_NAME, PASS_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import { useExtensionClient } from '../../../../lib/components/Extension/ExtensionClient';
import { PromptForReload } from '../../../../lib/components/Extension/ExtensionError';
import { AccountSwitcher } from '../../../../lib/components/Leptiq/AccountSwitcher';
import { ConnectServer } from '../../../../lib/components/Leptiq/ConnectServer';
import { useLeptiqAccounts } from '../../../../lib/components/Leptiq/LeptiqAccountsProvider';
import { ServerGuard } from '../../../../lib/components/Leptiq/ServerGuard';
import { useRequestForkWithPermissions } from '../../../../lib/hooks/useRequestFork';
import { popupMessage, sendMessage } from '../../../../lib/message/send-message';
import { WorkerMessageType } from '../../../../types/messages';

const getCriticalRuntimeErrorMessage = (): string => {
    const base = c('Error').t`Your browser is having difficulties activating ${PASS_APP_NAME}.`;
    const note = c('Info')
        .t`Try reloading or reinstalling the extension and make sure your browser and ${PASS_SHORT_APP_NAME} are up-to-date.`;

    if (BUILD_TARGET === 'safari') {
        const warning = c('Error')
            .t`This may occur after a long time of not using ${PASS_SHORT_APP_NAME}, or clearing your Safari history.`;

        return `${base} ${warning}\n${note}`;
    }

    return `${base}\n${note}`;
};

export const Lobby: FC = () => {
    const { logout } = useExtensionClient();
    const { server } = useLeptiqAccounts();
    const state = useAppState();
    const errored = clientErrored(state.status);

    const requestFork = useRequestForkWithPermissions({ autoClose: true });
    const connectivityBar = useLobbyConnectivityBar();

    const criticalError = state.criticalRuntimeError ? getCriticalRuntimeErrorMessage() : undefined;
    const autoReload = BUILD_TARGET === 'safari' && state.criticalRuntimeError;

    const viewLogs = useCallback(() => {
        const url = browser.runtime.getURL('/internal.html#/logs');
        browser.tabs.create({ url }).catch(noop);
    }, []);

    /** Leptiq: the domain step comes first, then the regular sign-in on that server */
    if (!server && !criticalError) {
        return (
            <LobbyLayout>
                <div className="flex flex-column gap-4 w-full">
                    <ConnectServer />
                    <AccountSwitcher />
                </div>
            </LobbyLayout>
        );
    }

    return (
        <LobbyLayout>
            <ServerGuard
                onSignOut={() => logout({ soft: false })}
                renderPrompt={(prompt) => <div className="w-full">{prompt}</div>}
            >
                <LobbyContent
                    error={criticalError}
                    status={state.status}
                    warning={errored ? c('Warning').t`An error occurred while resuming your session` : undefined}
                    onFork={requestFork}
                    onLogin={(options) => sendMessage(popupMessage({ type: WorkerMessageType.AUTH_INIT, options }))}
                    onLogout={logout}
                    onOfflineFallback={() => sendMessage(popupMessage({ type: WorkerMessageType.AUTH_OFFLINE_SWITCH }))}
                    onRegister={() => requestFork(ForkType.SIGNUP)}
                    renderAccountSwitcher={() => <AccountSwitcher />}
                    renderError={(message) => (
                        <PromptForReload message={message} autoReload={autoReload} browserError />
                    )}
                    renderFooter={() =>
                        errored ? (
                            <div className="absolute bottom-0 right-0 mb-2 mr-2">
                                <Button
                                    color="weak"
                                    shape="underline"
                                    size="small"
                                    className="text-sm color-weak"
                                    onClick={viewLogs}
                                >
                                    {c('Action').t`View app logs`}
                                </Button>
                            </div>
                        ) : null
                    }
                />
            </ServerGuard>

            {!or(clientBusy, clientBooted)(state.status) && connectivityBar}
        </LobbyLayout>
    );
};
