import { type FC, type PropsWithChildren, useEffect, useState } from 'react';

import { c } from 'ttag';

import { LobbyLayout } from '@proton/pass/components/Layout/Lobby/LobbyLayout';
import { reloadHref } from '@proton/pass/components/Navigation/routing';
import type { MaybeNull } from '@proton/pass/types/utils';
import { logger } from '@proton/pass/utils/logger';

import { ServerPicker } from 'proton-pass-web/app/Views/Public/ServerPicker';
import { type ServerPickResult, getServersBridge, resolveServer } from 'proton-pass-web/lib/servers';

import { ACTIVE_SERVER } from '../../../lib/env';

/** Leptiq: re-reads the active server's discovery document at start-up.
 * When its SRP modulus key changed since the user trusted it, or the app
 * became too old for it, the app stops there until the user decides (or
 * picks another server). Offline or unreachable: the app runs as is. */
export const ServerGate: FC<PropsWithChildren> = ({ children }) => {
    const [blocked, setBlocked] = useState<MaybeNull<ServerPickResult>>(null);

    useEffect(() => {
        const bridge = getServersBridge();
        if (!bridge || !ACTIVE_SERVER) return;

        resolveServer(bridge, ACTIVE_SERVER.domain)
            .then(async (result) => {
                if (result.type !== 'ready') return setBlocked(result);
                /** Keep the stored discovery (app URLs...) up to date */
                const changed = JSON.stringify(result.server.discovery) !== JSON.stringify(ACTIVE_SERVER!.discovery);
                if (changed) await bridge.select(result.server);
            })
            .catch((err) => logger.info('[ServerGate] could not refresh the server', err));
    }, []);

    if (!blocked) return <>{children}</>;

    return (
        <LobbyLayout>
            <div className="flex flex-column gap-4 mt-6">
                <span className="text-bold text-lg text-center">{c('Title').t`Check your server`}</span>
                <ServerPicker
                    initialDomain={ACTIVE_SERVER?.domain}
                    initialResult={blocked}
                    onSelected={() => reloadHref('/')}
                />
            </div>
        </LobbyLayout>
    );
};
