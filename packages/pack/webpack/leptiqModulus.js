const path = require('path');
const webpack = require('webpack');

/**
 * Leptiq: swaps the SRP modulus check of @protontech/crypto for one that also
 * accepts a modulus signed by a key the user trusts for their server (see
 * packages/shared/lib/leptiq/modulus.ts). Proton's modulus works as before.
 */
const LEPTIQ_MODULUS_VERIFIER = path.resolve(__dirname, '../../shared/lib/leptiq/srpModulusVerifier.ts');

const getLeptiqModulusPlugin = () =>
    new webpack.NormalModuleReplacementPlugin(
        /@protontech[\\/]crypto[\\/]src[\\/]srp[\\/]utils[\\/]modulus\.ts$/,
        LEPTIQ_MODULUS_VERIFIER
    );

module.exports = { getLeptiqModulusPlugin, LEPTIQ_MODULUS_VERIFIER };
