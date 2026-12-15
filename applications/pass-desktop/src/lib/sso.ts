import type { OnHeadersReceivedListenerDetails } from 'electron';

import logger from '../utils/logger';
import { fixSSOLocation } from './servers/match';
import { getServers } from './servers/store';

// Fix SSO callback URL: point it at the account app of the server that answered
export const fixSSOUrl = ({ responseHeaders, url }: OnHeadersReceivedListenerDetails) => {
    if (!responseHeaders || !url.endsWith('/auth/saml')) return;

    const location = (responseHeaders.Location || responseHeaders.location)?.[0];
    const newLocation = location ? fixSSOLocation(url, location, getServers()) : undefined;

    if (location && newLocation) {
        delete responseHeaders.location;
        delete responseHeaders.Location;
        responseHeaders.location = [newLocation];
        logger.debug(`[onHeadersReceived] rewriting SSO callback URL from '${location}' to '${newLocation}'`);
    }
};
