import { createServer } from './fixtures';
import { FORK_RECORD_TTL, createForkRecord, validateForkSender } from './fork';

const alpha = createServer('alpha.example');
const beta = createServer('beta.example');
const now = 1_000_000;

describe('Leptiq fork origin validation', () => {
    const record = createForkRecord(alpha, now);

    test('accepts a fork posted by the account app it was requested on, and pulls it from that API', () => {
        expect(
            validateForkSender({ record, senderUrl: 'https://account.alpha.example/authorize?x', server: alpha, now })
        ).toBe('https://alpha.example/api');
    });

    test('refuses forks posted from another origin', () => {
        for (const senderUrl of [
            'https://account.beta.example/authorize',
            'https://evil.example/',
            'http://account.alpha.example/',
            undefined,
            'not a url',
        ]) {
            expect(() => validateForkSender({ record, senderUrl, server: alpha, now })).toThrow();
        }
    });

    test('refuses forks it did not request, expired ones, and forks for another server', () => {
        const senderUrl = 'https://account.alpha.example/';
        expect(() => validateForkSender({ record: null, senderUrl, server: alpha, now })).toThrow();
        expect(() =>
            validateForkSender({ record, senderUrl, server: alpha, now: now + FORK_RECORD_TTL + 1 })
        ).toThrow();
        /* the current server changed since the fork was requested */
        expect(() => validateForkSender({ record, senderUrl, server: beta, now })).toThrow();
        expect(() => validateForkSender({ record, senderUrl, server: null, now })).toThrow();
        /* tampered record */
        expect(() =>
            validateForkSender({
                record: { ...record, accountOrigin: 'https://evil.example' },
                senderUrl: 'https://evil.example/',
                server: alpha,
                now,
            })
        ).toThrow();
    });
});
