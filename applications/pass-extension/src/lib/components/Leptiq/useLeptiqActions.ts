import { useMemo } from 'react';

import { usePassCore } from '@proton/pass/components/Core/PassCoreProvider';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

import { WorkerMessageType } from '../../../types/messages';
import { resolveMessageFactory, sendMessage } from '../../message/send-message';

const assertSuccess = (res: { type: string; error?: string }) => {
    if (res.type !== 'success') throw new Error(res.error || 'Something went wrong');
    return true;
};

/** Account actions, run by the worker. Pages reload by themselves when the
 * current server changes (see `LeptiqAccountsProvider`). */
export const useLeptiqActions = () => {
    const { endpoint } = usePassCore();

    return useMemo(() => {
        const message = resolveMessageFactory(endpoint);

        return {
            setServer: (server: LeptiqServer | null) =>
                sendMessage(message({ type: WorkerMessageType.LEPTIQ_SERVER_SET, payload: { server } })).then(
                    assertSuccess
                ),
            trustKey: (serverId: string, key: string) =>
                sendMessage(message({ type: WorkerMessageType.LEPTIQ_SERVER_TRUST, payload: { serverId, key } })).then(
                    assertSuccess
                ),
            switchAccount: (key: string) =>
                sendMessage(message({ type: WorkerMessageType.LEPTIQ_ACCOUNT_SWITCH, payload: { key } })).then(
                    assertSuccess
                ),
            addAccount: () => sendMessage(message({ type: WorkerMessageType.LEPTIQ_ACCOUNT_ADD })).then(assertSuccess),
            removeAccount: (key: string) =>
                sendMessage(message({ type: WorkerMessageType.LEPTIQ_ACCOUNT_REMOVE, payload: { key } })).then(
                    assertSuccess
                ),
        };
    }, [endpoint]);
};
