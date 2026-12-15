/**
 * Replacement for `@protontech/crypto/src/srp/utils/modulus.ts`, swapped in at
 * build time (`packages/pack/webpack/leptiqModulus.js`). Same API: it accepts
 * Proton's modulus as before, and also one signed by a key the user trusts for
 * the server (see `./modulus.ts`).
 */
import { CryptoProxy, type PublicKeyReference, VERIFICATION_STATUS } from '@protontech/crypto';

/**
 * Same as `getModulusTrust` in `./modulus`, inlined: once this file replaces the
 * module inside @protontech/crypto, webpack resolves its relative imports from
 * that package's folder, so it must not import anything by relative path.
 */
const getModulusTrust = () =>
    (
        globalThis as {
            __leptiqModulus?: { keys?: string[]; resolve?: () => Promise<string | undefined> };
        }
    ).__leptiqModulus;

/** Proton's modulus signing key (from `@protontech/crypto`, which does not export it). */
const SRP_MODULUS_KEY = `-----BEGIN PGP PUBLIC KEY BLOCK-----

xjMEXAHLgxYJKwYBBAHaRw8BAQdAFurWXXwjTemqjD7CXjXVyKf0of7n9Ctm
L8v9enkzggHNEnByb3RvbkBzcnAubW9kdWx1c8J3BBAWCgApBQJcAcuDBgsJ
BwgDAgkQNQWFxOlRjyYEFQgKAgMWAgECGQECGwMCHgEAAPGRAP9sauJsW12U
MnTQUZpsbJb53d0Wv55mZIIiJL2XulpWPQD/V6NglBd96lZKBmInSXX/kXat
Sv+y0io+LR8i2+jV+AbOOARcAcuDEgorBgEEAZdVAQUBAQdAeJHUz1c9+KfE
kSIgcBRE3WuXC4oj5a2/U3oASExGDW4DAQgHwmEEGBYIABMFAlwBy4MJEDUF
hcTpUY8mAhsMAAD/XQD8DxNI6E78meodQI+wLsrKLeHn32iLvUqJbVDhfWSU
WO4BAMcm1u02t4VKw++ttECPt+HUgPUq5pqQWe5Q2cW4TMsE
=Y4Mw
-----END PGP PUBLIC KEY BLOCK-----`;

const verifyModulus = async (publicKey: PublicKeyReference, modulus: string) => {
    try {
        const { data, verificationStatus } = await CryptoProxy.verifyCleartextMessage({
            armoredCleartextMessage: modulus,
            verificationKeys: publicKey,
        });
        if (verificationStatus !== VERIFICATION_STATUS.SIGNED_AND_VALID) {
            throw new Error();
        }
        return data;
    } catch {
        throw new Error('Unable to verify server identity');
    }
};

/** Imported per call: references die when the key store is cleared on sign-out. */
const verifyWithKey = async (armoredKey: string, modulus: string) =>
    verifyModulus(await CryptoProxy.importPublicKey({ armoredKey }), modulus);

/**
 * Verify modulus from the API and get the value: signed by Proton's key, or
 * by a key the user trusts for this server.
 */
export const verifyAndGetModulus = async (modulus: string) => {
    let data: string | undefined;
    let protonError: unknown;
    try {
        data = await verifyWithKey(SRP_MODULUS_KEY, modulus);
    } catch (e) {
        protonError = e;
    }
    const trust = getModulusTrust();
    for (const key of data ? [] : (trust?.keys ?? [])) {
        data = await verifyWithKey(key, modulus).catch(() => undefined);
        if (data) {
            break;
        }
    }
    if (!data && trust?.resolve) {
        const key = await trust.resolve();
        data = key ? await verifyWithKey(key, modulus).catch(() => undefined) : undefined;
    }
    if (!data) {
        throw protonError;
    }
    return Uint8Array.fromBase64(data);
};
