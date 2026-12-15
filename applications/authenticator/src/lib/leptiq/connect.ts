import { fetch as tauriFetch } from '@tauri-apps/plugin-http';

import { getClientID } from '@proton/shared/lib/apps/helper';
import { getRequiredClientVersion } from '@proton/shared/lib/leptiq/discovery';
import { getKeyFingerprint } from '@proton/shared/lib/leptiq/key-fingerprint';
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { connectServer, getServerId, needsModulusTrust } from '@proton/shared/lib/leptiq/server';

import { config } from '../app/env';
import { getServer } from './servers';

export type ServerPickResult =
    | { type: 'ready'; server: LeptiqServer }
    | { type: 'trust'; server: LeptiqServer; fingerprint: string; changed: boolean }
    | { type: 'too-old'; server: LeptiqServer; requiredVersion: string };

const isTauri = typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');

/** Discovery goes through the native HTTP client in the app: the server is not
 * known yet, so the webview's fetch would hit CORS. */
const discoveryFetch: typeof fetch = (input, init) =>
    isTauri ? tauriFetch(input as string, init) : fetch(input, init);

/** Connects to `domain` and tells what is left before it can be used:
 * trusting its SRP modulus key, or updating the app. Throws connection
 * errors, whose message names the URL tried (HTTP is refused). */
export const resolveServer = async (
    domain: string,
    fetchFn: typeof fetch = discoveryFetch
): Promise<ServerPickResult> => {
    const fetched = await connectServer(domain, fetchFn);
    const known = getServer(getServerId(fetched));
    const server = known?.trustedModulusKey ? { ...fetched, trustedModulusKey: known.trustedModulusKey } : fetched;

    const requiredVersion = getRequiredClientVersion(
        server.discovery,
        getClientID(config.APP_NAME),
        config.APP_VERSION
    );
    if (requiredVersion) return { type: 'too-old', server, requiredVersion };

    if (needsModulusTrust(server)) {
        const fingerprint = await getKeyFingerprint(server.discovery.SrpModulusKey!);
        return { type: 'trust', server, fingerprint, changed: Boolean(server.trustedModulusKey) };
    }

    return { type: 'ready', server };
};

export const trustServer = (server: LeptiqServer): LeptiqServer => ({
    ...server,
    trustedModulusKey: server.discovery.SrpModulusKey ?? undefined,
});
