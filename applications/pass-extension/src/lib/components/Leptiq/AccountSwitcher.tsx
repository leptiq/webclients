import { type FC, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import clsx from '@proton/utils/clsx';

import type { LeptiqAccount } from '../../leptiq/accounts';
import { getAccountsList } from '../../leptiq/accounts';
import { useLeptiqAccounts } from './LeptiqAccountsProvider';
import { useLeptiqActions } from './useLeptiqActions';

const getAccountLabel = (account: LeptiqAccount) => account.email || account.displayName || account.UserID;

type Props = {
    className?: string;
    /** Shows "Add account" (only meaningful when an account is active) */
    allowAdd?: boolean;
};

/** Bitwarden-like account list: switch account, sign out of an inactive one, add one */
export const AccountSwitcher: FC<Props> = ({ className, allowAdd }) => {
    const { state, server } = useLeptiqAccounts();
    const actions = useLeptiqActions();
    const { createNotification } = useNotifications();
    const [busy, setBusy] = useState<string | null>(null);

    const run = (id: string, fn: () => Promise<unknown>) => async () => {
        setBusy(id);
        try {
            await fn();
        } catch (err) {
            createNotification({ type: 'error', text: err instanceof Error ? err.message : String(err) });
        } finally {
            setBusy(null);
        }
    };

    const others = getAccountsList(state).filter(({ key }) => key !== state.active);

    return (
        <div className={clsx('flex flex-column gap-1 text-left', className)} data-testid="leptiq-account-switcher">
            {!state.active && server && (
                <div className="flex items-center justify-space-between gap-2 text-sm">
                    <span className="text-ellipsis" title={server.domain}>
                        {c('Leptiq').t`Server: ${server.domain}`}
                    </span>
                    <Button
                        shape="underline"
                        color="norm"
                        size="small"
                        loading={busy === 'server'}
                        onClick={run('server', () => actions.setServer(null))}
                    >
                        {c('Leptiq').t`Change`}
                    </Button>
                </div>
            )}

            {others.length > 0 && (
                <span className="text-sm color-weak">
                    {state.active ? c('Leptiq').t`Other accounts` : c('Leptiq').t`Your accounts`}
                </span>
            )}

            {others.map((account) => (
                <div key={account.key} className="flex items-center gap-1 flex-nowrap">
                    <Button
                        shape="ghost"
                        size="small"
                        className="flex-1 text-left text-ellipsis"
                        title={`${getAccountLabel(account)} (${account.server.domain})`}
                        loading={busy === account.key}
                        disabled={busy !== null}
                        onClick={run(account.key, () => actions.switchAccount(account.key))}
                    >
                        <span className="block text-ellipsis">{getAccountLabel(account)}</span>
                        <span className="block text-xs color-weak text-ellipsis">{account.server.domain}</span>
                    </Button>
                    <Button
                        shape="ghost"
                        color="danger"
                        size="small"
                        disabled={busy !== null}
                        title={c('Leptiq').t`Sign out of this account`}
                        onClick={run(`rm:${account.key}`, () => actions.removeAccount(account.key))}
                    >
                        {c('Action').t`Sign out`}
                    </Button>
                </div>
            ))}

            {allowAdd && state.active && (
                <Button
                    shape="outline"
                    color="weak"
                    size="small"
                    loading={busy === 'add'}
                    disabled={busy !== null}
                    onClick={run('add', () => actions.addAccount())}
                >
                    {c('Leptiq').t`Add account`}
                </Button>
            )}
        </div>
    );
};
