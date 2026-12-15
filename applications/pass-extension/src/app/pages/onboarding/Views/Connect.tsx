import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useAppState } from '@proton/pass/components/Core/AppStateProvider';
import { LobbyLayout } from '@proton/pass/components/Layout/Lobby/LobbyLayout';
import { PassTextLogo } from '@proton/pass/components/Layout/Logo/PassTextLogo';
import { clientBooted } from '@proton/pass/lib/client';

import { useExtensionClient } from '../../../../lib/components/Extension/ExtensionClient';
import { ConnectServer } from '../../../../lib/components/Leptiq/ConnectServer';
import { useLeptiqAccounts } from '../../../../lib/components/Leptiq/LeptiqAccountsProvider';
import { ServerGuard } from '../../../../lib/components/Leptiq/ServerGuard';
import { useRequestFork } from '../../../../lib/hooks/useRequestFork';

/** Leptiq domain step as a page: opened on install, or from places that
 * cannot host it (the autofill dropdown) */
export const Connect: FC = () => {
    const { server, state } = useLeptiqAccounts();
    const { status } = useAppState();
    const { logout } = useExtensionClient();
    const requestFork = useRequestFork();

    return (
        <LobbyLayout>
            <div
                className="flex flex-column items-center gap-6 w-full max-w-custom"
                style={{ '--max-w-custom': '25rem' }}
            >
                <PassTextLogo />
                {(() => {
                    if (!server) return <ConnectServer />;
                    if (state.active && clientBooted(status)) {
                        return <span>{c('Leptiq').t`You are signed in. Open the extension from the toolbar.`}</span>;
                    }

                    return (
                        <ServerGuard onSignOut={() => logout({ soft: false })} renderPrompt={(prompt) => prompt}>
                            <Button color="norm" fullWidth onClick={() => requestFork({ replace: true })}>
                                {c('Leptiq').t`Sign in to ${server.domain}`}
                            </Button>
                        </ServerGuard>
                    );
                })()}
            </div>
        </LobbyLayout>
    );
};
