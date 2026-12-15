import { getLeptiqSupportUrl } from '@proton/shared/lib/leptiq/support';

/** Leptiq: Linux builds update from Leptiq's GitHub releases (no auto-update there) */
export const AUTHENTICATOR_LINUX_DOWNLOAD_URL = 'https://github.com/leptiq/webclients/releases';
export const AUTHENTICATOR_DESKTOP_CHANGELOG_URL =
    'https://github.com/leptiq/webclients/blob/main/applications/authenticator/CHANGELOG.md';
/** Leptiq: the support URL of the server in use, or Leptiq's documentation */
export const getContactUrl = () => getLeptiqSupportUrl();
