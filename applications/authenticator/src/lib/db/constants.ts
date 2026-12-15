import { getActiveAccount, getDatabaseName } from '../leptiq/servers';

/** Leptiq: one database per server and user, `authenticatordb` while signed out
 * (see `lib/leptiq/servers.ts`). Chosen at load: signing in or out reloads. */
export const DATABASE_NAME = getDatabaseName(getActiveAccount());
