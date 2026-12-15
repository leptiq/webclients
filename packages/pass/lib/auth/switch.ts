import { revoke } from '@proton/shared/lib/api/auth';
import noop from '@proton/utils/noop';

import type { Api, ApiAuth } from '../../types/api/api';
import { partition } from '../../utils/array/partition';
import { getActiveSessions } from './session';

export type SwitchableSession = {
    /** Fallsback to `Username` if address `DisplayName` is not set */
    DisplayName: string;
    lastUsedAt?: number;
    LocalID: number;
    PrimaryEmail: string;
    UID: string;
    UserID: string;
    /** Server the session belongs to, when the client knows several
     * (desktop): it is also the storage namespace of its local data. */
    server?: string;
    /** `true` for a session of another server than the one the client
     * runs against: it is listed, but not revalidated nor revoked
     * through the client's API. Switching to it changes the server. */
    remote?: boolean;
};

type AuthSwitchConfig = {
    api: Api;
    onSwitch: (LocalID: number, session?: SwitchableSession) => void;
    getSessions: () => SwitchableSession[];
    onActiveSession: (session: SwitchableSession) => void;
    onInactiveSession: (session: SwitchableSession) => void;
    onSessionsSynced: (sessions: SwitchableSession[]) => void;
};

export const createAuthSwitchService = (config: AuthSwitchConfig) => {
    const { api } = config;

    return {
        /** Revoke may be called on a session different then
         * what the authentication store is actually configured
         * with : as such, pass the `UID` to the revoke call.
         * The API call is flagged as side-effects free to avoid
         * mutating the API state of the current active session. */
        revoke: (auth: ApiAuth) => {
            const localSessions = config.getSessions();
            const revoked = localSessions.find((session) => session.UID === auth.UID);
            if (!revoked?.remote) api({ ...revoke(), sideEffects: false, auth }).catch(noop);
            if (revoked) config.onInactiveSession(revoked);
        },

        switch: config.onSwitch,

        sync: async (options: { revalidate: boolean }): Promise<SwitchableSession[]> => {
            const [remoteSessions, localSessions] = partition(config.getSessions(), ({ remote }) => Boolean(remote));
            const activeSessions = options.revalidate ? await getActiveSessions(api) : null;

            if (!activeSessions) {
                const sessions = localSessions.concat(remoteSessions);
                config.onSessionsSynced(sessions);
                return sessions;
            }

            const sessions = new Map(activeSessions.map((session) => [session.LocalID, session]));
            const [localActive, inactive] = partition(localSessions, ({ LocalID }) => sessions.has(LocalID!));

            const active = localActive.map((session) => {
                const { DisplayName, Username, PrimaryEmail = '' } = sessions.get(session.LocalID)!;
                return {
                    ...session,
                    /** Fallback to `Username` if no `DisplayName` set
                     * for the session's email address */
                    DisplayName: DisplayName ?? Username,
                    PrimaryEmail,
                };
            });

            active.forEach(config.onActiveSession);
            inactive.forEach(config.onInactiveSession);

            const synced = active.concat(remoteSessions);
            config.onSessionsSynced(synced);

            return synced;
        },
    };
};

export type AuthSwitchService = ReturnType<typeof createAuthSwitchService>;
