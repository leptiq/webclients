/**
 * Leptiq: applies the active server to the renderer before anything else
 * loads (imported first by `renderer.tsx`): the config and API (`lib/env`)
 * and the storage namespace, which keeps the local data (sessions,
 * settings, databases, biometrics keys) of accounts of different servers
 * apart. LocalIDs and UserIDs of different servers may collide.
 */
import { setStorageNamespace } from 'proton-pass-web/lib/namespace';

import { STORAGE_NAMESPACE } from '../lib/env';

setStorageNamespace(STORAGE_NAMESPACE);
