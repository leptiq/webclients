import { getAppHref } from '../../lib/apps/helper';
import { getLocalIDFromPathname, getParsedPathWithoutLocalIDBasename } from '../../lib/authentication/pathnameHelper';
import { APPS } from '../../lib/constants';
import { getApiSubdomainUrl } from '../../lib/helpers/url';
import { getLeptiqAppPath, isPathLayout, stripPublicPath } from '../../lib/leptiq/layout';

// A path-layout build of Drive: `proton-pack build --publicPath=/drive/`
vi.mock('../../lib/webpack.constants', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../lib/webpack.constants')>()),
    PUBLIC_PATH: '/drive/',
}));

const location = { hostname: 'leptiq.example.com', protocol: 'https:', port: '' };

describe('Leptiq path layout', () => {
    it('knows the layout from the public path', () => {
        expect(isPathLayout()).toBe(true);
        expect(isPathLayout('/')).toBe(false);
        expect(isPathLayout('')).toBe(false);
    });

    it('strips the base path only on path boundaries', () => {
        expect(stripPublicPath('/drive/u/0/files')).toBe('/u/0/files');
        expect(stripPublicPath('/drive')).toBe('/');
        expect(stripPublicPath('/drivers/u/0')).toBe('/drivers/u/0');
        expect(stripPublicPath('/drive/u/0', '/')).toBe('/drive/u/0');
    });

    it('reads a stored return URL below the app base', () => {
        // The URL saved before signing in; the history's basename is /drive/u/0
        expect(getParsedPathWithoutLocalIDBasename('/drive/u/0/files?x=1')).toBe('files?x=1');
        expect(getParsedPathWithoutLocalIDBasename('/drive/u/0')).toBe('');
        expect(getParsedPathWithoutLocalIDBasename('/u/0/files')).toBe('files');
    });

    it('loads API frames (challenge, captcha) from the same host, below /api', () => {
        expect(getApiSubdomainUrl('/challenge/v4/html', 'https://leptiq.example.com').href).toBe(
            'https://leptiq.example.com/api/challenge/v4/html'
        );
    });

    it('names the app paths like the server does', () => {
        expect(getLeptiqAppPath(APPS.PROTONACCOUNT)).toBe('account');
        expect(getLeptiqAppPath(APPS.PROTONPASS)).toBe('pass');
        expect(getLeptiqAppPath(APPS.PROTONDRIVE)).toBe('drive');
        expect(getLeptiqAppPath(APPS.PROTONLUMO)).toBe('lumo');
    });

    it('links apps on the same host', () => {
        expect(getAppHref('/login', APPS.PROTONACCOUNT, undefined, location)).toBe(
            'https://leptiq.example.com/account/login'
        );
        expect(getAppHref('/', APPS.PROTONPASS, 2, location)).toBe('https://leptiq.example.com/pass/u/2');
        expect(getAppHref('/', APPS.PROTONDRIVE, undefined, { ...location, port: '8443' })).toBe(
            'https://leptiq.example.com:8443/drive'
        );
    });

    it('reads the local ID below the base path', () => {
        expect(getLocalIDFromPathname('/drive/u/3/folders')).toBe(3);
        expect(getLocalIDFromPathname('/drive/login')).toBeUndefined();
    });
});
