import type { FC } from 'react';

import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { useAppState } from '@proton/pass/components/Core/AppStateProvider';
import { LobbyLayout } from '@proton/pass/components/Layout/Lobby/LobbyLayout';
import { PasswordUnlockProvider } from '@proton/pass/components/Lock/PasswordUnlockProvider';
import { PinUnlockProvider } from '@proton/pass/components/Lock/PinUnlockProvider';

import { useExtensionClient } from '../../lib/components/Extension/ExtensionClient';
import { ServerGuard } from '../../lib/components/Leptiq/ServerGuard';
import { useExtensionReauth } from '../../lib/hooks/useExtensionReauth';
import { usePopupContext } from './PopupProvider';
import { Lobby } from './Views/Lobby/Lobby';
import { Main } from './Views/Main';

/* The lobby view is meaningless once booted but before `POPUP_INIT` resolves:
 * a logged-in user would briefly see the signin view. Render a plain loader
 * for this transient window instead. */
const Booting: FC = () => (
    <div className="flex items-center justify-center" style={{ height: '100vh' }}>
        <CircleLoader size="medium" className="color-primary" />
    </div>
);

export const AppGuard: FC = () => {
    const { initialized } = usePopupContext();
    const { booted } = useAppState();
    const ready = booted && initialized;
    const onReauth = useExtensionReauth();
    const { logout } = useExtensionClient();

    if (ready) {
        return (
            <ServerGuard
                onSignOut={() => logout({ soft: false })}
                renderPrompt={(prompt) => (
                    <LobbyLayout>
                        <div className="w-full">{prompt}</div>
                    </LobbyLayout>
                )}
            >
                <PasswordUnlockProvider onReauth={onReauth}>
                    <PinUnlockProvider>
                        <Main />
                    </PinUnlockProvider>
                </PasswordUnlockProvider>
            </ServerGuard>
        );
    }

    return booted ? <Booting /> : <Lobby />;
};
