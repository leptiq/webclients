/**
 * Binds an account fork to the server it was requested for. The popup stores
 * a record per fork `state` (session storage) when it opens the account app;
 * the worker only consumes a fork posted from that server's account app, and
 * pulls it from that server's API. The page never chooses the server.
 */
import type { LeptiqServer } from '@proton/shared/lib/leptiq/server';
import { getServerId } from '@proton/shared/lib/leptiq/server';

export type LeptiqForkRecord = {
    serverId: string;
    /** Origin of the account app the fork was requested on */
    accountOrigin: string;
    createdAt: number;
};

/** Forks older than this are refused */
export const FORK_RECORD_TTL = 60 * 60 * 1_000;

export const getForkRecordKey = (state: string) => `leptiq::fork:${state}`;

export const createForkRecord = (server: LeptiqServer, now: number): LeptiqForkRecord => ({
    serverId: getServerId(server),
    accountOrigin: new URL(server.discovery.Apps.account).origin,
    createdAt: now,
});

export class ForkOriginError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ForkOriginError';
    }
}

/**
 * Checks a posted fork against its record and returns the API URL to pull it
 * from. `senderUrl` is the URL of the tab the browser says posted the fork.
 */
export const validateForkSender = (options: {
    record: unknown;
    senderUrl: string | undefined;
    server: LeptiqServer | null;
    now: number;
}): string => {
    const { record, senderUrl, server, now } = options;

    if (!record || typeof record !== 'object') throw new ForkOriginError('Unknown sign-in request');
    const { serverId, accountOrigin, createdAt } = record as Partial<LeptiqForkRecord>;
    if (typeof createdAt !== 'number' || now - createdAt > FORK_RECORD_TTL) {
        throw new ForkOriginError('Sign-in request expired');
    }

    if (!server || getServerId(server) !== serverId) throw new ForkOriginError('Sign-in request for another server');

    const expected = new URL(server.discovery.Apps.account).origin;
    if (accountOrigin !== expected) throw new ForkOriginError('Sign-in request for another server');

    let origin: string | undefined;
    try {
        origin = senderUrl ? new URL(senderUrl).origin : undefined;
    } catch {}

    if (origin !== expected) throw new ForkOriginError('Sign-in from an unexpected page');
    return server.discovery.ApiUrl;
};
