import { c } from 'ttag';

import { BRAND_NAME } from '@proton/shared/lib/constants';

import type { Paths } from '../../../../helper';
import SignupButton from './SignupButton';

/** Leptiq has no self-registration (accounts come from invite links or OIDC), so no prompt. */
const LEPTIQ_SELF_SIGNUP = false;

export const SignUpPrompt = ({ paths, className }: { paths: Paths; className: string }) => {
    if (!paths.signup || !LEPTIQ_SELF_SIGNUP) {
        return null;
    }
    const signUp = <SignupButton paths={paths} key="signup" />;
    return (
        <div className={className}>
            {
                // translator: Full sentence "New to Proton? Create account"
                c('Go to sign up').jt`New to ${BRAND_NAME}? ${signUp}`
            }
        </div>
    );
};
