import { setModulusKeyResolver, setTrustedModulusKeys } from '../../lib/leptiq/modulus';
import { verifyAndGetModulus } from '../../lib/leptiq/srpModulusVerifier';
import { setupWebModulusTrust } from '../../lib/leptiq/webModulusTrust';
import { CUSTOM_MODULUS_KEY, CUSTOM_MODULUS_KEY_FINGERPRINT, CUSTOM_SIGNED_MODULUS } from './modulusFixtures';

/** Proton's published modulus, signed with Proton's modulus key (as Leptiq serves it by default). */
const PROTON_SIGNED_MODULUS =
    '-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\nW2z5HBi8RvsfYzZTS7qBaUxxPhsfHJFZpu3Kd6s1JafNrCCH9rfvPLrfuqocxWPgWDH2R8neK7PkNvjxto9TStuY5z7jAzWRvFWN9cQhAKkdWgy0JY6ywVn22+HFpF4cYesHrqFIKUPDMSSIlWjBVmEJZ/MusD44ZT29xcPrOqeZvwtCffKtGAIjLYPZIEbZKnDM1Dm3q2K/xS5h+xdhjnndhsrkwm9U9oyA2wxzSXFL+pdfj2fOdRwuR5nW0J2NFrq3kJjkRmpO/Genq1UW+TEknIWAb6VzJJJA244K/H8cnSx2+nSNZO3bbo6Ys228ruV9A8m6DhxmS+bihN3ttQ==\n-----BEGIN PGP SIGNATURE-----\nVersion: ProtonMail\nComment: https://protonmail.com\n\nwl4EARYIABAFAlwB1j0JEDUFhcTpUY8mAAD8CgEAnsFnF4cF0uSHKkXa1GIa\nGO86yMV4zDZEZcDSJo0fgr8A/AlupGN9EdHlsrZLmTA1vhIx+rOgxdEff28N\nkvNM7qIK\n=q6vu\n-----END PGP SIGNATURE-----';

const reset = () => {
    delete (globalThis as { __leptiqModulus?: unknown }).__leptiqModulus;
    window.localStorage.removeItem('leptiq:trusted-modulus-key');
};

const discoveryResponse = (key: string | null) =>
    (async () =>
        new Response(
            JSON.stringify({
                Server: 'leptiq',
                ApiUrl: 'https://pass.example.com/api',
                Apps: { account: 'https://account.example.com' },
                SrpModulusKey: key,
            })
        )) as unknown as typeof fetch;

describe('verifyAndGetModulus', () => {
    beforeEach(reset);

    it("accepts Proton's modulus without any trust set up", async () => {
        const modulus = await verifyAndGetModulus(PROTON_SIGNED_MODULUS);
        expect(modulus.length).toBe(256);
    });

    it('refuses a modulus signed by an untrusted key', async () => {
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).rejects.toThrow('Unable to verify server identity');
    });

    it('accepts a modulus signed by a trusted key', async () => {
        setTrustedModulusKeys([CUSTOM_MODULUS_KEY]);
        const modulus = await verifyAndGetModulus(CUSTOM_SIGNED_MODULUS);
        expect(modulus).toEqual(await verifyAndGetModulus(PROTON_SIGNED_MODULUS));
    });

    it('asks the resolver when no trusted key matches', async () => {
        let asked = 0;
        setModulusKeyResolver(async () => {
            asked++;
            return CUSTOM_MODULUS_KEY;
        });
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).resolves.toHaveLength(256);
        expect(asked).toBe(1);
        setModulusKeyResolver(async () => undefined);
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).rejects.toThrow();
    });
});

describe('setupWebModulusTrust', () => {
    beforeEach(reset);

    it('shows the fingerprint, remembers a yes and does not ask again', async () => {
        const messages: string[] = [];
        const confirm = (message: string) => {
            messages.push(message);
            return true;
        };
        setupWebModulusTrust({ fetchFn: discoveryResponse(CUSTOM_MODULUS_KEY), confirm });
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).resolves.toHaveLength(256);
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain(CUSTOM_MODULUS_KEY_FINGERPRINT);

        // A new page load: the key is remembered
        delete (globalThis as { __leptiqModulus?: unknown }).__leptiqModulus;
        setupWebModulusTrust({ fetchFn: discoveryResponse(CUSTOM_MODULUS_KEY), confirm });
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).resolves.toHaveLength(256);
        expect(messages).toHaveLength(1);
    });

    it('refuses when the user says no or the server has no key', async () => {
        setupWebModulusTrust({ fetchFn: discoveryResponse(CUSTOM_MODULUS_KEY), confirm: () => false });
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).rejects.toThrow();
        expect(window.localStorage.getItem('leptiq:trusted-modulus-key')).toBeNull();

        setupWebModulusTrust({ fetchFn: discoveryResponse(null), confirm: () => true });
        await expect(verifyAndGetModulus(CUSTOM_SIGNED_MODULUS)).rejects.toThrow();
    });
});
