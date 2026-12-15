import TOML from '@iarna/toml';
import fs from 'fs';

import { getWebpackOptions } from '@proton/pack/lib/config';
import type { ProtonPackOptions } from '@proton/pack/lib/interface';

import appConfig from './appConfig';

const dev = process.env.NODE_ENV !== 'production';

const cargo = fs.readFileSync('./src-tauri/Cargo.toml', { encoding: 'utf-8' });
const version = (TOML.parse(cargo) as any).package.version as string;

const options: Partial<ProtonPackOptions> = {
    version: dev ? `${version}-dev` : version,
    /** Leptiq: one build for every server. Signing in picks the server, applied
     * to the config at runtime (`src/lib/app/env.ts`): placeholders only. */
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
    analyze: false,
    noLogicalScss: false,
    optimizeAssets: true,
};

export const webpackOptions = getWebpackOptions({ protonPackOptions: JSON.stringify(options) }, { appConfig });
