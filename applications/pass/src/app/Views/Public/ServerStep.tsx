import type { FC } from 'react';

import { AccountSwitcherList } from 'proton-pass-web/app/Views/AccountSwitcher/AccountSwitcherList';
import { ServerPicker } from 'proton-pass-web/app/Views/Public/ServerPicker';
import { getActiveServer } from 'proton-pass-web/lib/servers';
import { c } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { useAuthStore } from '@proton/pass/components/Core/AuthStoreProvider';
import { useAvailableSessions } from '@proton/pass/components/Core/SessionsProvider';
import { reloadHref } from '@proton/pass/components/Navigation/routing';

type ServerStepProps = { onCancel?: () => void };

/** Desktop only: the server step of the sign-in. Picking a server makes
 * it the active one and reloads the app, which then runs against it. The
 * accounts already signed in (on any server) stay one click away. */
export const ServerStep: FC<ServerStepProps> = ({ onCancel }) => {
    const authStore = useAuthStore();
    const sessions = useAvailableSessions();
    const active = getActiveServer();

    return (
        <div className="anime-fade-in flex flex-column h-full" style={{ '--anime-delay': '250ms' }}>
            <div className="flex flex-column items-center gap-3">
                <span className="pass-lobby--heading w-full text-bold text-norm text-no-wrap user-select-none">
                    {c('Title').t`Choose your server`}
                </span>
                <span className="text-norm">{c('Info').t`Enter the domain of your Leptiq server`}</span>
            </div>

            <div className="flex-1 flex flex-column gap-2 mt-6">
                <ServerPicker
                    initialDomain={active?.domain}
                    onCancel={onCancel}
                    onSelected={() => {
                        authStore?.clear();
                        reloadHref('/');
                    }}
                />

                {sessions.length > 0 && (
                    <div
                        className="flex flex-column gap-2 overflow-auto mt-4 max-h-custom max-w-full"
                        style={{ '--max-h-custom': '11.5em' }}
                    >
                        <AccountSwitcherList sessions={sessions} />
                    </div>
                )}
            </div>
        </div>
    );
};

/** Desktop only: names the server the sign-in runs against, with a way to change it. */
export const ServerFooter: FC<{ onChange: () => void }> = ({ onChange }) => {
    const active = getActiveServer();
    if (!active) return null;
    const domain = <strong key="domain">{active.domain}</strong>;

    return (
        <div className="text-sm color-weak mt-4 text-center">
            {c('Info').jt`Server: ${domain}`}{' '}
            <InlineLinkButton onClick={onChange}>{c('Action').t`Change`}</InlineLinkButton>
        </div>
    );
};
