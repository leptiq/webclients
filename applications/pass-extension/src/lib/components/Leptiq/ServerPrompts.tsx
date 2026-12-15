import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';

type TrustProps = {
    domain: string;
    fingerprint: string;
    /** The server's key changed since the user trusted it */
    changed: boolean;
    onTrust: () => void;
    onRefuse: () => void;
};

/** Asks the user to trust a server's custom SRP modulus key */
export const ServerKeyTrust: FC<TrustProps> = ({ domain, fingerprint, changed, onTrust, onRefuse }) => (
    <div className="flex flex-column gap-3 text-left" data-testid="leptiq-server-trust">
        <strong>
            {changed
                ? c('Leptiq').t`The sign-in key of ${domain} changed`
                : c('Leptiq').t`${domain} uses its own sign-in key`}
        </strong>
        <span className="text-sm color-weak">
            {changed
                ? c('Leptiq')
                      .t`Only continue if your server's administrator told you the key changed. Otherwise someone may be impersonating your server.`
                : c('Leptiq')
                      .t`Check with your server's administrator that this fingerprint is theirs before continuing.`}
        </span>
        <code className="text-sm text-break p-2 rounded bg-weak" data-testid="leptiq-server-fingerprint">
            {fingerprint}
        </code>
        <div className="flex gap-2">
            <Button color="norm" onClick={onTrust} className="flex-1">
                {c('Leptiq').t`Trust this key`}
            </Button>
            <Button color="weak" shape="outline" onClick={onRefuse} className="flex-1">
                {c('Action').t`Cancel`}
            </Button>
        </div>
    </div>
);

type OutdatedProps = { domain: string; required: string; version: string; onBack?: () => void };

/** The server needs a newer extension */
export const ServerOutdated: FC<OutdatedProps> = ({ domain, required, version, onBack }) => (
    <div className="flex flex-column gap-3 text-left" data-testid="leptiq-server-outdated">
        <strong>{c('Leptiq').t`Update ${PASS_APP_NAME}`}</strong>
        <span className="text-sm">
            {c('Leptiq')
                .t`${domain} requires ${PASS_APP_NAME} ${required} or newer. This extension is version ${version}. Update it from your browser's extension store, then try again.`}
        </span>
        {onBack && (
            <Button color="weak" shape="outline" onClick={onBack}>
                {c('Action').t`Back`}
            </Button>
        )}
    </div>
);
