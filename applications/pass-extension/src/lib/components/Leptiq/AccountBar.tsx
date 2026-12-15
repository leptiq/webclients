import { type FC, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import { getActiveAccount } from '../../leptiq/accounts';
import { AccountSwitcher } from './AccountSwitcher';
import { useLeptiqAccounts } from './LeptiqAccountsProvider';

/** Active account and server, with the account switcher one click away */
export const AccountBar: FC = () => {
    const { state } = useLeptiqAccounts();
    const [open, setOpen] = useState(false);
    const active = getActiveAccount(state);
    if (!active) return null;

    const label = active.email || active.displayName || active.UserID;

    return (
        <div className="shrink-0 px-3 py-1 border-bottom border-weak text-sm" data-testid="leptiq-account-bar">
            <div className="flex items-center justify-space-between gap-2 flex-nowrap">
                <span className="text-ellipsis" title={`${label} (${active.server.domain})`}>
                    {label} <span className="color-weak">· {active.server.domain}</span>
                </span>
                <Button shape="underline" color="norm" size="small" onClick={() => setOpen((v) => !v)}>
                    {open ? c('Action').t`Close` : c('Leptiq').t`Accounts`}
                </Button>
            </div>
            {open && <AccountSwitcher className="py-2" allowAdd />}
        </div>
    );
};
