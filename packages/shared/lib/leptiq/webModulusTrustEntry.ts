/**
 * Webpack entry added to every web app (see packages/pack/webpack/entries.ts):
 * sets up the custom SRP modulus prompt on pages a Leptiq server serves.
 * Desktop and extension pages (file:, chrome-extension:...) set their trusted
 * keys from the server the user picked instead.
 */
import { setupWebModulusTrust } from './webModulusTrust';

if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    setupWebModulusTrust();
}
