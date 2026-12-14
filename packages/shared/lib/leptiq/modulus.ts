/**
 * Trust in custom SRP moduli.
 *
 * Proton clients only accept an SRP modulus signed by Proton's modulus key.
 * A Leptiq server may sign its own (`srp_modulus_key_file`, published as
 * `SrpModulusKey` in its discovery document); the user decides whether to
 * trust that key. Apps register what the user trusts here, and the modulus
 * check (`srpModulusVerifier.ts`, swapped into `@protontech/crypto` at build
 * time) reads it.
 */

export interface LeptiqModulusTrust {
    /** Armored public keys the user agreed to trust. */
    keys?: string[];
    /**
     * Called when a modulus is signed by none of `keys`: may ask the user to
     * trust the server's key and returns it, or `undefined` to refuse.
     */
    resolve?: () => Promise<string | undefined>;
}

const GLOBAL_KEY = '__leptiqModulus';

type WithTrust = { [GLOBAL_KEY]?: LeptiqModulusTrust };

export const getModulusTrust = (): LeptiqModulusTrust | undefined => (globalThis as WithTrust)[GLOBAL_KEY];

/** Replaces the trusted keys (e.g. the active account's server key). */
export const setTrustedModulusKeys = (keys: (string | null | undefined)[]) => {
    const current = getModulusTrust() ?? {};
    (globalThis as WithTrust)[GLOBAL_KEY] = { ...current, keys: keys.filter((k): k is string => !!k) };
};

/** Sets how to ask the user about an unknown modulus key. */
export const setModulusKeyResolver = (resolve: LeptiqModulusTrust['resolve']) => {
    const current = getModulusTrust() ?? {};
    (globalThis as WithTrust)[GLOBAL_KEY] = { ...current, resolve };
};
