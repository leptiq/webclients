import { getAbuseURL, getKnowledgeBaseUrl, getSupportContactURL } from '../../lib/helpers/url';
import { LEPTIQ_HELP_URL, setLeptiqSupportUrl } from '../../lib/leptiq/support';

describe('Leptiq help links', () => {
    afterEach(() => setLeptiqSupportUrl(undefined));

    it("point to Leptiq's docs, not Proton's support site", () => {
        expect(getKnowledgeBaseUrl('/pass-faq')).toBe(LEPTIQ_HELP_URL);
        expect(getSupportContactURL({ topic: 'x' })).toBe(LEPTIQ_HELP_URL);
    });

    it("point to the instance's support URL when it has one", () => {
        setLeptiqSupportUrl('https://help.example.com');
        expect(getKnowledgeBaseUrl('/pass-faq')).toBe('https://help.example.com');
        expect(getAbuseURL()).toBe('https://help.example.com');
    });
});
