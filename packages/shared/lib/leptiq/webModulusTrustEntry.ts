/**
 * Webpack entry added to every web app (see packages/pack/webpack/entries.ts),
 * for pages a Leptiq server serves:
 * - sets up the custom SRP modulus prompt;
 * - reads the instance's support URL for the help links.
 * Desktop and extension pages (file:, chrome-extension:...) take both from
 * the server the user picked instead.
 */
import { WELL_KNOWN_PATH, parseDiscovery } from './discovery';
import { setLeptiqSupportUrl } from './support';
import { setupWebModulusTrust } from './webModulusTrust';

if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    setupWebModulusTrust();
    const url = `${window.location.origin}${WELL_KNOWN_PATH}`;
    fetch(url, { credentials: 'omit' })
        .then(async (response) => (response.ok ? parseDiscovery(await response.json(), url) : undefined))
        .then((discovery) => setLeptiqSupportUrl(discovery?.SupportUrl))
        .catch(() => {
            // No discovery document here: help links go to Leptiq's docs
        });
}
