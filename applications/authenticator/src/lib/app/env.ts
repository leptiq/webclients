import { setTrustedModulusKeys } from '@proton/shared/lib/leptiq/modulus';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { applyServerToConfig } from '@proton/shared/lib/leptiq/server';
import { setLeptiqSupportUrl } from '@proton/shared/lib/leptiq/support';

import APP_CONFIG from '../../app/config';
import { getActiveServer } from '../leptiq/servers';

export const config = APP_CONFIG;

/** Leptiq: points the config (API, account app), the SRP modulus trust and
 * the support links at `server`. The API must be re-created after (`resetAPI`). */
export const applyServer = (server: LeptiqServer | undefined) => {
    if (server) applyServerToConfig(config, server);
    setTrustedModulusKeys([server?.trustedModulusKey]);
    setLeptiqSupportUrl(server?.discovery.SupportUrl);
};

/** The server of the active account, applied at load before the API exists */
applyServer(getActiveServer());

const SENTRY_HOST = new URL(getActiveServer()?.discovery.Apps.authenticator ?? config.API_URL).host;

export const sentryConfig = {
    host: SENTRY_HOST,
    release: APP_CONFIG.APP_VERSION,
    environment: SENTRY_HOST.split('.').splice(1).join('.'),
};
