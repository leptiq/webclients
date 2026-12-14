import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Redirect, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { SSO_PATHS } from '@proton/shared/lib/constants';

import type { InviteData } from './interfaces';

/**
 * Leptiq has no self-registration: signup is only reached from an invite link
 * (`/pre-invite/<selector>/<token>`, which checks the invite and passes it in the
 * location state) or happens through OIDC sign-in. Without an invite, send the
 * visitor to sign-in.
 *
 * Decided once, when the signup opens: its later steps may change the location state.
 */
export const LeptiqInviteOnly = ({ children }: { children: ReactNode }) => {
    const location = useLocation<{ invite?: InviteData } | undefined>();
    const [invited] = useState(() => !!location.state?.invite);
    const { createNotification } = useNotifications();

    useEffect(() => {
        if (!invited) {
            createNotification({
                type: 'info',
                text: c('Info').t`Accounts on this server are created by invitation. Ask your administrator for one.`,
            });
        }
    }, []);

    if (!invited) {
        return <Redirect to={SSO_PATHS.LOGIN} />;
    }
    return <>{children}</>;
};
