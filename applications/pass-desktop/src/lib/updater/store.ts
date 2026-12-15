import { UpdateStatus } from '@proton/pass/types/desktop';
import type { UpdateStore } from '@proton/pass/types/desktop';

import config from '../../app/config';
import { store } from '../../store';
import { isProdEnv } from '../../utils/platform';
import { ARCH } from '../env';
import { calculateUpdateDistribution } from './helpers';

/**
 * Leptiq: updates come from the GitHub releases of leptiq/webclients. The
 * manifests (same formats as Proton's) live on a rolling release tagged
 * `pass-desktop-updates`, re-uploaded by CI on every release:
 *
 *   https://github.com/leptiq/webclients/releases/download/pass-desktop-updates/<asset>
 *
 * with one asset per platform/arch: `pass-desktop-<platform>-<arch>-version.json`,
 * plus the macOS Squirrel feeds `pass-desktop-darwin-universal-RELEASES.json`
 * and `pass-desktop-darwin-universal-beta-RELEASES.json`. Packages are assets
 * of the versioned release `pass-desktop-v<version>`, referenced by URL from
 * the manifests. A fixed tag rather than `releases/latest`: the repository
 * also releases other apps (authenticator), so "latest" is not Pass's.
 */
export const RELEASES_ROOT = 'https://github.com/leptiq/webclients/releases/download';
export const UPDATE_MANIFEST_TAG = 'pass-desktop-updates';
const UPDATE_PATH = `PassDesktop/${process.platform}/${ARCH}`;
export const UPDATE_SOURCE_URL = `${RELEASES_ROOT}/${UPDATE_MANIFEST_TAG}`;

export type UpdateFile = 'version.json' | 'RELEASES.json' | 'beta/RELEASES.json';

/** Release asset name of an update manifest for this platform */
export const getUpdateAssetName = (file: UpdateFile) =>
    `pass-desktop-${process.platform}-${ARCH}-${file.replace('/', '-')}`;
const ALLOW_MOCK_UPDATE = !isProdEnv() || Boolean(process.env.PASS_DEBUG);

export const getUpdateStore = (): UpdateStore => {
    const stored = store.get('update');
    return {
        distribution: stored?.distribution ?? calculateUpdateDistribution(),
        beta: stored?.beta ?? false,
        status: stored?.status ?? UpdateStatus.Idle,
        errorType: stored?.errorType ?? null,
        currentVersion: stored?.currentVersion ?? config.APP_VERSION,
        newVersion: stored?.newVersion ?? null,
        progress: stored?.progress ?? null,
        // Mock fields are forced to safe defaults unless mocking is allowed, so a value persisted
        // during a PASS_DEBUG session can never take effect in a later prod-mode launch.
        mockUpdateBaseUrl: ALLOW_MOCK_UPDATE ? (stored?.mockUpdateBaseUrl ?? null) : null,
        mockDownload: ALLOW_MOCK_UPDATE ? (stored?.mockDownload ?? !isProdEnv()) : false,
        mockDoDownloadError: ALLOW_MOCK_UPDATE ? (stored?.mockDoDownloadError ?? false) : false,
    };
};

export const setUpdateStore = (update: Partial<UpdateStore>) => {
    const stored = getUpdateStore();
    const merged = { ...stored, ...update };
    if (merged.status !== UpdateStatus.Error && !('errorType' in update)) merged.errorType = null;
    store.set('update', merged);
};

export const onUpdateStore = (callback: (value: UpdateStore | undefined) => void) =>
    store.onDidChange('update', callback);

export const initUpdateStore = () => {
    // Create a distribution value only if there were none
    if (store.get('update')?.distribution == null) {
        setUpdateStore({ distribution: calculateUpdateDistribution() });
    }

    // Always reset current version, update status and debug/mock overrides at boot
    setUpdateStore({
        currentVersion: config.APP_VERSION,
        status: UpdateStatus.Idle,
        newVersion: null,
        progress: null,
        mockUpdateBaseUrl: null,
        mockDownload: !isProdEnv(),
        mockDoDownloadError: false,
    });
};

export const isUpdateInProgress = () =>
    [UpdateStatus.Checking, UpdateStatus.Downloading].includes(getUpdateStore().status);

const getMockUpdateBaseUrl = () => {
    // Outside a mocking-allowed context, never even read the persisted override.
    if (!ALLOW_MOCK_UPDATE) return null;
    // mockUpdateBaseUrl is the server root; the PassDesktop/{platform}/{arch} path is appended
    // (layout of the local update server, see `update/README.md`).
    const { mockUpdateBaseUrl } = getUpdateStore();
    if (!mockUpdateBaseUrl) return null;
    return `${mockUpdateBaseUrl.replace(/\/$/, '')}/${UPDATE_PATH}`;
};

/** URL of an update manifest: the GitHub release asset, or the local update server when mocking. */
export const getUpdateFileUrl = (file: UpdateFile) => {
    const mockBaseUrl = getMockUpdateBaseUrl();
    if (mockBaseUrl) return `${mockBaseUrl}/${file}`;
    return `${UPDATE_SOURCE_URL}/${getUpdateAssetName(file)}`;
};
