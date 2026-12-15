import { type FC, type FormEvent, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import { AUTHENTICATOR_APP_NAME } from '@proton/shared/lib/constants';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

import { type ServerPickResult, resolveServer, trustServer } from '../../../../lib/leptiq/connect';
import { getActiveServer } from '../../../../lib/leptiq/servers';

type Props = {
    onServer: (server: LeptiqServer) => void;
    onCancel: () => void;
};

const getErrorMessage = (err: unknown) =>
    err instanceof Error ? err.message : c('authenticator-2025:Error').t`Could not connect to the server`;

/** Leptiq: the server step of the sign-in. Asks for the domain of the
 * server, then for trust in its SRP modulus key when it has its own, and
 * stops when the app is too old for it. The sign-in itself then runs on
 * the server's account app. */
export const ServerStep: FC<Props> = ({ onServer, onCancel }) => {
    const [domain, setDomain] = useState(getActiveServer()?.domain ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<ServerPickResult | null>(null);

    const onSubmit = async (evt: FormEvent) => {
        evt.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            const result = await resolveServer(domain);
            if (result.type === 'ready') onServer(result.server);
            else setPending(result);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    if (pending?.type === 'too-old') {
        const host = pending.server.domain;
        const version = pending.requiredVersion;
        return (
            <div className="flex flex-column gap-3 text-left">
                <p className="color-danger m-0">
                    {c('authenticator-2025:Error')
                        .t`${host} needs ${AUTHENTICATOR_APP_NAME} ${version} or later. Update the app to sign in to this server.`}
                </p>
                <Button pill shape="outline" color="weak" onClick={() => setPending(null)}>
                    {c('authenticator-2025:Action').t`Choose another server`}
                </Button>
            </div>
        );
    }

    if (pending?.type === 'trust') {
        const { server, fingerprint, changed } = pending;
        const host = server.domain;
        return (
            <div className="flex flex-column gap-3 text-left">
                <p className={changed ? 'color-danger m-0' : 'm-0'}>
                    {changed
                        ? c('authenticator-2025:Warning')
                              .t`The sign-in key of ${host} changed since you trusted it. Only continue if the server's administrator confirms the new fingerprint.`
                        : c('authenticator-2025:Info')
                              .t`${host} signs its sign-in parameters (SRP modulus) with its own key. Only continue if the server's administrator confirms this fingerprint.`}
                </p>
                <code className="block text-monospace user-select">{fingerprint}</code>
                <Button pill shape="solid" color="norm" onClick={() => onServer(trustServer(server))}>
                    {c('authenticator-2025:Action').t`Trust this key`}
                </Button>
                <Button pill shape="outline" color="weak" onClick={() => setPending(null)}>
                    {c('authenticator-2025:Action').t`Don't trust`}
                </Button>
            </div>
        );
    }

    return (
        <form className="flex flex-column gap-3 text-left" onSubmit={onSubmit}>
            <InputFieldTwo
                autoFocus
                label={c('authenticator-2025:Label').t`Server`}
                placeholder="leptiq.example.com"
                hint={c('authenticator-2025:Info').t`HTTPS only`}
                value={domain}
                onValue={(value: string) => {
                    setDomain(value);
                    setError(null);
                }}
                disabled={busy}
                spellCheck={false}
                error={error ?? undefined}
            />
            <Button pill shape="solid" color="norm" type="submit" loading={busy} disabled={!domain.trim()}>
                {c('authenticator-2025:Action').t`Continue`}
            </Button>
            <Button pill shape="ghost" color="weak" disabled={busy} onClick={onCancel}>
                {c('authenticator-2025:Action').t`Cancel`}
            </Button>
        </form>
    );
};
