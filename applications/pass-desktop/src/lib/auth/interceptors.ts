import { shell } from 'electron';

import { getServerId } from '@proton/shared/lib/leptiq/server';
import noop from '@proton/utils/noop';

import type { PassElectronContext } from '../../types';
import logger from '../../utils/logger';
import { getLoggableUrl, getOriginHref, isMainWindowEntry } from '../../utils/navigation';
import { getPassLoginServer, isAccountPage, isInAppSignInUrl, isSSOWindowUrl, isSignupUrl } from '../servers/match';
import { getServers, setActiveServer } from '../servers/store';
import { getLoginUrl, handleDeepLink } from './deep-link';

export const authInterceptors = (app: Electron.App, ctx: PassElectronContext) => {
    app.addListener('web-contents-created', (_, contents) => {
        contents.addListener('will-attach-webview', (evt) => evt.preventDefault());

        contents.addListener('will-navigate', (evt) => {
            // Do nothing if navigating to the bundled web app
            if (isMainWindowEntry(evt.url)) return;

            const url = new URL(evt.url);
            /** Every server the app knows: sign-ins run on the account app
             * of the server picked by the user (see `lib/servers`) */
            const servers = getServers();

            // Open 'Create account' externally
            if (isSignupUrl(url.href, servers)) {
                evt.preventDefault();
                logger.debug(`[will-navigate] allow (external): ${getLoggableUrl(url.href)}`);
                return shell.openExternal(url.href).catch(noop);
            }

            // In-app sign in: /authorize and /login load in the main frame
            if (isInAppSignInUrl(url.href, servers)) {
                logger.info(`[will-navigate] allow (main frame): ${getLoggableUrl(url.href)}`);
                if (isMainWindowEntry(contents.getURL())) ctx.originHref = getOriginHref(contents.getURL());
                return;
            }

            // Allow SSO flows (happens in a dedicated window)
            if (
                isAccountPage(evt.initiator?.url, servers) ||
                isAccountPage(ctx.window?.webContents.getURL(), servers)
            ) {
                logger.info(`[will-navigate] allow (external frame): ${getLoggableUrl(url.href)}`);
                return;
            }

            // Let OS handle anything else
            evt.preventDefault();
            logger.info(`[will-navigate] allow (external): ${getLoggableUrl(url.href)}`);
            return shell.openExternal(evt.url).catch(noop);
        });

        contents.setWindowOpenHandler(({ url: href }) => {
            const url = new URL(href);

            // Open a new window for SSO
            if (isSSOWindowUrl(url.href, getServers())) {
                logger.info(`[setWindowOpenHandler] opening url in window: ${getLoggableUrl(href)}`);
                return { action: 'allow' };
            }

            // Shell out to the OS handler for http(s) and mailto
            if (['http:', 'https:', 'mailto:'].includes(url.protocol)) {
                logger.info(`[setWindowOpenHandler] opening url externally: ${getLoggableUrl(href)}`);
                shell.openExternal(href).catch(noop);
            }

            // Always deny opening extra windows
            return { action: 'deny' };
        });
    });

    // Deep link entry point for macOS (warm + cold launch).
    // Windows delivers deep links through process.argv — see main.ts.
    app.addListener('open-url', (event, url) => {
        event.preventDefault();
        handleDeepLink(url, ctx);
    });

    /** Account redirects to the Pass app `/login` route of the server
     * once the sign-in is done: catch it on every known server (servers
     * are added at runtime, so no build-time URL filter) and consume the
     * fork in the bundled app, against that server. */
    const filter = { urls: ['https://*/*'] };

    ctx.session?.webRequest.onBeforeRequest(filter, async (details, callback) => {
        const server = getPassLoginServer(details.url, getServers());
        if (!server) return callback({ cancel: false });

        if (!ctx.window) return callback({ cancel: false });

        const url = new URL(details.url);
        setActiveServer(getServerId(server));

        logger.info(`[webRequest.onBeforeRequest] loading url in webview: ${getLoggableUrl(details.url)}`);

        callback({ cancel: true });
        await ctx.window.loadURL(getLoginUrl(url.hash));
    });
};
