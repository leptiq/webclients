import logger from './utils/logger';

enum VerificationResult {
    Accept = 0,
    Reject = -2,
}

/**
 * Leptiq: the app talks to self-hosted servers, whose certificates cannot
 * be pinned at build time (Proton pinned `proton.me`). The OS trust store
 * decides: certificates it does not trust are rejected, everything it
 * trusts (including a private CA the user installed) is accepted.
 */
export const certificateVerifyProc = (request: Electron.Request, callback: (code: VerificationResult) => void) => {
    const isTrusted = request.verificationResult === 'net::OK';
    if (!isTrusted) {
        logger.warn(`[tls] certificate for ${request.hostname} is not trusted, result = ${request.verificationResult}`);
        return callback(VerificationResult.Reject);
    }

    return callback(VerificationResult.Accept);
};
