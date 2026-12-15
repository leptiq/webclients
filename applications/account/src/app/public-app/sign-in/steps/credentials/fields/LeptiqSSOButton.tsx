import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

/** Leptiq: switches the sign-in to the server's OIDC provider. */
export const LeptiqSSOButton = ({ name, disabled, onClick }: { name: string; disabled?: boolean; onClick: () => void }) => (
    <Button
        size="large"
        type="button"
        shape="outline"
        color="weak"
        fullWidth
        className="mt-2"
        disabled={disabled}
        onClick={onClick}
        data-testid="leptiq-sso-button"
    >
        {c('Action').t`Sign in with ${name}`}
    </Button>
);
