import { type FC, type ReactNode, useEffect, useState } from 'react';

import { getServerId } from '@proton/shared/lib/leptiq/server';

import config from '../../../app/config';
import type { ConnectResult } from '../../leptiq/connect';
import { checkServer } from '../../leptiq/connect';
import { useLeptiqAccounts } from './LeptiqAccountsProvider';
import { ServerKeyTrust, ServerOutdated } from './ServerPrompts';
import { useLeptiqActions } from './useLeptiqActions';

type Props = {
    children: ReactNode;
    /** Signs out of the active account (the user refused its server's new key) */
    onSignOut: () => void;
    /** Wraps the prompts in the page's layout */
    renderPrompt: (prompt: ReactNode) => ReactNode;
};

/** Blocks the current server when its discovery (re-read by the worker) says
 * this extension is too old, or when its SRP modulus key changed. */
export const ServerGuard: FC<Props> = ({ children, onSignOut, renderPrompt }) => {
    const { state, server } = useLeptiqAccounts();
    const actions = useLeptiqActions();
    const [check, setCheck] = useState<ConnectResult | null>(null);

    useEffect(() => {
        if (!server) return setCheck(null);
        let cancelled = false;
        checkServer(server, { trustedKeys: state.trustedKeys, version: config.APP_VERSION })
            .then((result) => !cancelled && setCheck(result))
            .catch(() => !cancelled && setCheck(null));
        return () => {
            cancelled = true;
        };
    }, [server?.discovery, state.trustedKeys]);

    if (server && check?.type === 'outdated') {
        return renderPrompt(
            <ServerOutdated domain={server.domain} required={check.required} version={config.APP_VERSION} />
        );
    }

    if (server && check?.type === 'trust') {
        return renderPrompt(
            <ServerKeyTrust
                domain={server.domain}
                fingerprint={check.fingerprint}
                changed={check.changed}
                onTrust={() => actions.trustKey(getServerId(server), server.discovery.SrpModulusKey!)}
                onRefuse={() => (state.active ? onSignOut() : actions.setServer(null))}
            />
        );
    }

    return <>{children}</>;
};
