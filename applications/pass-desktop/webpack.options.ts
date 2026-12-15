import { getWebpackOptions } from '@proton/pack/lib/config';
import type { ProtonPackOptions } from '@proton/pack/lib/interface';

import appConfig from './appConfig';
import pkg from './package.json';

const dev = process.env.NODE_ENV !== 'production';

const options: Partial<ProtonPackOptions> = {
    version: dev ? `${pkg.version}-dev` : pkg.version,
    /** Leptiq: one build for every server. The user picks the server at
     * runtime and the renderer applies it to the config before creating its
     * API (`src/lib/env.ts`): these placeholders are never reached. */
    api: 'https://server.invalid/api',
    apiProxy: false,
    sso: 'https://server.invalid',
    publicPath: '/',
    appMode: 'standalone',
    featureFlags: '',
    sri: true,
    warningLogs: false,
    errorLogs: false,
    overlayWarnings: false,
    overlayErrors: false,
    overlayRuntimeErrors: false,
    noLogicalScss: true,
    analyze: false,
    optimizeAssets: true,
};

export const webpackOptions = getWebpackOptions({ protonPackOptions: JSON.stringify(options) }, { appConfig });
