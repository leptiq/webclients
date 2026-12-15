import { getPublicPathBase, stripPublicPath } from '@proton/shared/lib/leptiq/layout';

export const LUMO_ROUTES = {
    PRIVATE_ROUTES_PREFIX: '/u/',
    LOGIN_ROUTE: '/login',
    GUEST: '/guest',
    // Minimal, single-agent chatbot surface. Runs in guest mode so it loads almost instantly.
    AGENT: '/agent',
    AI_PAPER_TRAIL: '/aitrail',
} as const;

const isGuestPathname = (pathname: string): boolean =>
    pathname === LUMO_ROUTES.GUEST || pathname.startsWith(`${LUMO_ROUTES.GUEST}/`);

const isAgentPathname = (pathname: string): boolean =>
    pathname === LUMO_ROUTES.AGENT || pathname.startsWith(`${LUMO_ROUTES.AGENT}/`);

/** Takes `window.location.pathname`: in the Leptiq path layout the app's base
 * (`/lumo`) is removed first, so `/lumo/guest` is the guest route. */
export const isPublicPathname = (locationPathname: string, publicPath?: string): boolean => {
    const pathname = stripPublicPath(locationPathname, publicPath);
    return isGuestPathname(pathname) || isAgentPathname(pathname) || pathname === LUMO_ROUTES.AI_PAPER_TRAIL;
};

/** Home route when exiting paper trail. */
export const getPaperTrailExitPath = (): string => {
    return '/';
};

export const isStandalonePaperTrailPath = (pathname: string): boolean => {
    return pathname.replace(/\/+$/, '') === LUMO_ROUTES.AI_PAPER_TRAIL;
};

/** Leave paper trail for Lumo home (`/`). Uses a full navigation from standalone `/aitrail`. */
export const exitPaperTrail = (pathname: string, navigate: (path: string) => void): void => {
    if (isStandalonePaperTrailPath(pathname)) {
        window.location.assign(getPaperTrailExitPath());
        return;
    }

    navigate(getPaperTrailExitPath());
};

/** Leptiq path layout: Lumo's routers each read `window.location`, so their
 * basenames carry the app's base (`/lumo`). Empty in the subdomain layout. */
export const LUMO_ROUTER_BASE = getPublicPathBase() ? `/${getPublicPathBase()}` : '';

/** Basename for a router nested under a route matched at `url` (`/u/0`). */
export const withRouterBase = (url: string) => `${LUMO_ROUTER_BASE}${url}`;
