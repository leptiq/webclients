/**
 * Where users get help. Proton's support pages don't describe a Leptiq
 * server, so the apps' help and contact links go to the instance's support
 * URL (`support_url`, published as `SupportUrl` in discovery) or, when the
 * instance has none, to Leptiq's documentation.
 */
export const LEPTIQ_HELP_URL = 'https://github.com/leptiq/core#readme';

let instanceSupportUrl: string | undefined;

/** Set from the discovery document of the server in use. */
export const setLeptiqSupportUrl = (url: string | null | undefined) => {
    instanceSupportUrl = url || undefined;
};

export const getLeptiqSupportUrl = () => instanceSupportUrl ?? LEPTIQ_HELP_URL;
