import { describe, expect, it, vi } from 'vitest';

import { LEPTIQ_LUMO_KEY_PATH, LUMO_GPG_PUB_KEY, resetServerLumoPubKey, resolveLumoPubKey } from '../keys';

const SERVER_KEY = '-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nserver\n-----END PGP PUBLIC KEY BLOCK-----';

describe('Leptiq server assistant key', () => {
    it('fetches the server key once for the default key', async () => {
        resetServerLumoPubKey();
        const fetchFn = vi.fn(async () => new Response(SERVER_KEY)) as unknown as typeof fetch;
        await expect(resolveLumoPubKey(LUMO_GPG_PUB_KEY, fetchFn)).resolves.toBe(SERVER_KEY);
        await expect(resolveLumoPubKey(LUMO_GPG_PUB_KEY, fetchFn)).resolves.toBe(SERVER_KEY);
        expect(fetchFn).toHaveBeenCalledTimes(1);
        expect(fetchFn).toHaveBeenCalledWith(LEPTIQ_LUMO_KEY_PATH, { credentials: 'omit' });
    });

    it('keeps an explicitly configured key', async () => {
        resetServerLumoPubKey();
        const fetchFn = vi.fn() as unknown as typeof fetch;
        await expect(resolveLumoPubKey('explicit key', fetchFn)).resolves.toBe('explicit key');
        expect(fetchFn).not.toHaveBeenCalled();
    });

    it('fails clearly and retries later when the server has no key', async () => {
        resetServerLumoPubKey();
        const missing = vi.fn(async () => new Response('not found', { status: 404 })) as unknown as typeof fetch;
        await expect(resolveLumoPubKey(LUMO_GPG_PUB_KEY, missing)).rejects.toThrow(LEPTIQ_LUMO_KEY_PATH);
        const ok = vi.fn(async () => new Response(SERVER_KEY)) as unknown as typeof fetch;
        await expect(resolveLumoPubKey(LUMO_GPG_PUB_KEY, ok)).resolves.toBe(SERVER_KEY);
    });
});
