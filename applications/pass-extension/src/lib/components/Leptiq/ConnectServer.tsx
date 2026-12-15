import { type FC, type FormEvent, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';

import config from '../../../app/config';
import type { ConnectResult } from '../../leptiq/connect';
import { acceptServerKey, connectToServer } from '../../leptiq/connect';
import { useLeptiqAccounts } from './LeptiqAccountsProvider';
import { ServerKeyTrust, ServerOutdated } from './ServerPrompts';
import { useLeptiqActions } from './useLeptiqActions';

type Props = { onCancel?: () => void };

/** Domain step: asks which Leptiq server to sign in to */
export const ConnectServer: FC<Props> = ({ onCancel }) => {
    const { state } = useLeptiqAccounts();
    const actions = useLeptiqActions();
    const [domain, setDomain] = useState('');
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<ConnectResult | null>(null);

    const select = async (server: LeptiqServer) => {
        setLoading(true);
        try {
            await actions.setServer(server);
        } catch (err) {
            setResult({ type: 'error', message: err instanceof Error ? err.message : String(err) });
        } finally {
            setLoading(false);
        }
    };

    const onSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setLoading(true);
        setResult(null);

        const next = await connectToServer(domain, { trustedKeys: state.trustedKeys, version: config.APP_VERSION });
        setLoading(false);

        if (next.type === 'ok') return select(next.server);
        setResult(next);
    };

    if (result?.type === 'trust') {
        return (
            <ServerKeyTrust
                domain={result.server.domain}
                fingerprint={result.fingerprint}
                changed={result.changed}
                onTrust={() => select(acceptServerKey(result.server))}
                onRefuse={() => setResult(null)}
            />
        );
    }

    if (result?.type === 'outdated') {
        return (
            <ServerOutdated
                domain={result.server.domain}
                required={result.required}
                version={config.APP_VERSION}
                onBack={() => setResult(null)}
            />
        );
    }

    return (
        <form className="flex flex-column gap-2 text-left" onSubmit={onSubmit} data-testid="leptiq-connect-server">
            <InputFieldTwo
                id="leptiq-server-domain"
                label={c('Leptiq').t`Server`}
                placeholder="example.com"
                autoFocus
                autoComplete="url"
                spellCheck={false}
                value={domain}
                disabled={loading}
                onValue={setDomain}
                hint={c('Leptiq').t`The domain of your Leptiq server`}
                error={result?.type === 'error' ? result.message : undefined}
            />
            <Button type="submit" color="norm" loading={loading} disabled={!domain.trim()} fullWidth>
                {c('Action').t`Continue`}
            </Button>
            {onCancel && (
                <Button shape="ghost" color="weak" onClick={onCancel} disabled={loading} fullWidth>
                    {c('Action').t`Cancel`}
                </Button>
            )}
        </form>
    );
};
