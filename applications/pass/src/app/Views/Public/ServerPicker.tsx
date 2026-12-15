import { type FC, type FormEvent, useState } from 'react';

import { getServersBridge, resolveServer, trustServer, type ServerPickResult } from 'proton-pass-web/lib/servers';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import { useOnline } from '@proton/pass/components/Core/ConnectivityProvider';
import { Card } from '@proton/pass/components/Layout/Card/Card';
import type { MaybeNull } from '@proton/pass/types/utils';
import { getErrorMessage } from '@proton/pass/utils/errors/get-error-message';
import { PASS_APP_NAME } from '@proton/shared/lib/constants';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

type Props = {
    /** Prefilled domain (the current server, when changing it) */
    initialDomain?: string;
    /** Called once the server is saved and active: the app must reload */
    onSelected: (server: LeptiqServer) => void;
    onCancel?: () => void;
    /** Starts at this step (the active server's key changed, the app is too old...) */
    initialResult?: ServerPickResult;
};

/** Desktop only: asks for the domain of the Leptiq server to sign in to,
 * like Bitwarden's server picker. The sign-in itself then runs on that
 * server's account app. */
export const ServerPicker: FC<Props> = ({ initialDomain = '', initialResult, onSelected, onCancel }) => {
    const online = useOnline();
    const [domain, setDomain] = useState(initialDomain);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<MaybeNull<string>>(null);
    const [pending, setPending] = useState<MaybeNull<ServerPickResult>>(initialResult ?? null);

    const select = async (server: LeptiqServer) => {
        const bridge = getServersBridge();
        if (!bridge) return;
        setBusy(true);
        try {
            await bridge.select(server);
            onSelected(server);
        } catch (err) {
            setError(getErrorMessage(err));
            setPending(null);
        } finally {
            setBusy(false);
        }
    };

    const onSubmit = async (evt: FormEvent) => {
        evt.preventDefault();
        const bridge = getServersBridge();
        if (!bridge || busy) return;

        setBusy(true);
        setError(null);

        try {
            const result = await resolveServer(bridge, domain);
            if (result.type === 'ready') return await select(result.server);
            setPending(result);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    if (pending?.type === 'too-old') {
        const { requiredVersion, server } = pending;
        const host = server.domain;
        return (
            <div className="flex flex-column gap-4">
                <Card type="danger" className="text-sm">
                    {c('Error')
                        .t`${host} needs ${PASS_APP_NAME} ${requiredVersion} or later. Update the app to sign in to this server.`}
                </Card>
                <Button pill shape="solid" color="weak" className="w-full" onClick={() => setPending(null)}>
                    {c('Action').t`Choose another server`}
                </Button>
            </div>
        );
    }

    if (pending?.type === 'trust') {
        const { fingerprint, server, changed } = pending;
        const host = server.domain;
        return (
            <div className="flex flex-column gap-4">
                <Card type={changed ? 'danger' : 'primary'} className="text-sm">
                    <p className="m-0 mb-2">
                        {changed
                            ? c('Warning')
                                  .t`The sign-in key of ${host} changed since you trusted it. Only continue if the server's administrator confirms the new fingerprint.`
                            : c('Info')
                                  .t`${host} signs its sign-in parameters (SRP modulus) with its own key. Only continue if the server's administrator confirms this fingerprint.`}
                    </p>
                    <code className="block text-monospace user-select" data-testid="server-key-fingerprint">
                        {fingerprint}
                    </code>
                </Card>
                <Button
                    pill
                    shape="solid"
                    color="norm"
                    className="w-full"
                    loading={busy}
                    onClick={() => select(trustServer(server))}
                >
                    {c('Action').t`Trust this key`}
                </Button>
                <Button
                    pill
                    shape="solid"
                    color="weak"
                    className="w-full"
                    disabled={busy}
                    onClick={() => setPending(null)}
                >
                    {c('Action').t`Don't trust`}
                </Button>
            </div>
        );
    }

    return (
        <form className="flex flex-column gap-2" onSubmit={onSubmit}>
            <InputFieldTwo
                autoFocus
                label={c('Label').t`Server`}
                placeholder="leptiq.example.com"
                hint={c('Info').t`HTTPS only`}
                value={domain}
                onValue={(value: string) => {
                    setDomain(value);
                    setError(null);
                }}
                disabled={busy}
                autoComplete="url"
                spellCheck={false}
                data-testid="server-domain"
            />
            {error && (
                <Card type="danger" className="text-sm">
                    {error}
                </Card>
            )}
            <Button
                pill
                shape="solid"
                color="norm"
                className="w-full"
                type="submit"
                loading={busy}
                disabled={!online || !domain.trim()}
            >
                {c('Action').t`Continue`}
            </Button>
            {onCancel && (
                <Button pill shape="ghost" color="weak" className="w-full" disabled={busy} onClick={onCancel}>
                    {c('Action').t`Cancel`}
                </Button>
            )}
        </form>
    );
};
