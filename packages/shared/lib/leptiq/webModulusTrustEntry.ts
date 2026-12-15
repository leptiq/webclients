/**
 * Webpack entry added to every web app (see packages/pack/webpack/entries.ts),
 * for pages a Leptiq server serves:
 * - sets up the custom SRP modulus prompt;
 * - reads the instance's support URL for the help links.
 * Desktop and extension pages (file:, chrome-extension:...) take both from
 * the server the user picked instead.
 */
import { loadInstanceDiscovery } from './instance';
import { setLeptiqSupportUrl } from './support';
import { setupWebModulusTrust } from './webModulusTrust';

if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    setupWebModulusTrust();
    // No discovery document here: help links go to Leptiq's docs
    void loadInstanceDiscovery().then((discovery) => setLeptiqSupportUrl(discovery?.SupportUrl));
}
