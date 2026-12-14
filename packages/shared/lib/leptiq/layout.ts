/**
 * Leptiq app layouts. A server serves its web apps either on one host each
 * (`account.example.com`, `pass.example.com`, Proton's layout) or on one host
 * with one path each (`leptiq.example.com/account`, `/pass`, ...).
 *
 * A path-layout build of an app has its path as webpack public path
 * (`proton-pack build --publicPath=/pass/`), so the layout is known
 * synchronously, without asking the server.
 */
import { APPS, type APP_NAMES, APPS_CONFIGURATION } from '../constants';
import { stripLeadingAndTrailingSlash } from '../helpers/string';
import { PUBLIC_PATH } from '../webpack.constants';

/** The path of each app in the path layout (the same names as the subdomains). */
export const getLeptiqAppPath = (app: APP_NAMES) => {
    if (app === APPS.PROTONACCOUNT) {
        return 'account';
    }
    return APPS_CONFIGURATION[app].subdomain || stripLeadingAndTrailingSlash(APPS_CONFIGURATION[app].publicPath);
};

/** This build's base path without slashes (`pass`), or `''` at the host root. */
export const getPublicPathBase = (publicPath: string = PUBLIC_PATH) => stripLeadingAndTrailingSlash(publicPath);

/** Whether this build runs in the path layout (it has a base path). */
export const isPathLayout = (publicPath: string = PUBLIC_PATH) => getPublicPathBase(publicPath) !== '';

/** `pathname` without this build's base path: `/pass/u/0/x` → `/u/0/x`. */
export const stripPublicPath = (pathname: string, publicPath: string = PUBLIC_PATH) => {
    const base = getPublicPathBase(publicPath);
    if (!base) {
        return pathname;
    }
    const prefix = `/${base}`;
    if (pathname === prefix) {
        return '/';
    }
    if (pathname.startsWith(`${prefix}/`)) {
        return pathname.slice(prefix.length);
    }
    return pathname;
};
