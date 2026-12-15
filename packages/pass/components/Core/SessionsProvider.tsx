import { createContext, useContext, useMemo } from 'react';

import type { SwitchableSession } from '../../lib/auth/switch';
import { useAuthStore } from './AuthStoreProvider';

export const SessionsContext = createContext<SwitchableSession[]>([]);

const useSessions = () => useContext(SessionsContext);

export const useSwitchableSessionCount = () => useSessions().length;

export const useAvailableSessions = () => {
    const sessions = useSessions();
    const authStore = useAuthStore();

    return useMemo(() => {
        const currentLocalID = authStore?.getLocalID();
        /** Sessions of other servers may share the current `LocalID` */
        return sessions.filter(({ LocalID, PrimaryEmail, DisplayName, remote }) =>
            Boolean((remote || LocalID !== currentLocalID) && (PrimaryEmail || DisplayName))
        );
    }, [sessions]);
};
