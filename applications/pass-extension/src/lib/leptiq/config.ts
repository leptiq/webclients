import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { applyServerToConfig } from '@proton/shared/lib/leptiq/server';
import { setTrustedModulusKeys } from '@proton/shared/lib/leptiq/modulus';
import { setLeptiqSupportUrl } from '@proton/shared/lib/leptiq/support';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

/** Points a realm's config at `server` (or at no server): API/account URLs,
 * trusted SRP modulus key and support link. Used by the worker and every page. */
export const applyLeptiqServer = <T extends Pick<ProtonConfig, 'API_URL'> & { SSO_URL?: string }>(
    config: T,
    server: LeptiqServer | null
): T => {
    if (server) applyServerToConfig(config, server);
    else {
        config.API_URL = '';
        config.SSO_URL = '';
    }

    setTrustedModulusKeys([server?.trustedModulusKey]);
    setLeptiqSupportUrl(server?.discovery.SupportUrl ?? undefined);
    return config;
};

/**
 * `configureApi` reads `API_URL` once and interpolates it in every request
 * URL. Handing it a String object whose value follows `config.API_URL` keeps
 * the worker's single API client on the current server: picking a server or
 * switching account updates `config.API_URL` and the next request follows.
 */
export const withLiveApiUrl = <T extends Pick<ProtonConfig, 'API_URL'>>(config: T): T => {
    const live = { toString: () => config.API_URL, valueOf: () => config.API_URL };
    return { ...config, API_URL: live as unknown as string };
};
