/**
 * Fingerprint of the key a Leptiq server signs its custom SRP modulus
 * with, shown to the user before they trust the server. It is the OpenPGP
 * fingerprint of the primary key (what `gpg --fingerprint` prints), so an
 * administrator can publish it out of band. Computed without the crypto
 * worker, which may not be loaded yet when a server is picked.
 */

const ARMOR_LINE = /^-----(BEGIN|END) PGP [A-Z ]+-----$/;

/** The binary packets of an armored block (headers and checksum dropped). */
export const dearmor = (armored: string): Uint8Array => {
    const lines = armored
        .trim()
        .split(/\r?\n/)
        .map((line) => line.trim());
    const begin = lines.findIndex((line) => ARMOR_LINE.test(line));
    if (begin === -1) throw new Error('Not an armored OpenPGP block');

    const body: string[] = [];
    let inHeaders = true;
    for (const line of lines.slice(begin + 1)) {
        if (ARMOR_LINE.test(line)) break;
        if (inHeaders) {
            /** Armor headers (`Version: ...`) end with an empty line */
            if (line === '') inHeaders = false;
            else if (!/^[\w-]+: /.test(line)) {
                inHeaders = false;
                body.push(line);
            }
            continue;
        }
        if (line.startsWith('=')) break; /* checksum */
        body.push(line);
    }

    const binary = atob(body.join(''));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

/** The first packet of `data`: its tag and body. */
const readFirstPacket = (data: Uint8Array): { tag: number; body: Uint8Array } => {
    const header = data[0];
    if (header === undefined || !(header & 0x80)) throw new Error('Invalid OpenPGP packet');

    let tag: number;
    let length: number;
    let offset: number;

    if (header & 0x40) {
        /* New format */
        tag = header & 0x3f;
        const first = data[1];
        if (first < 192) {
            length = first;
            offset = 2;
        } else if (first < 224) {
            length = ((first - 192) << 8) + data[2] + 192;
            offset = 3;
        } else if (first === 255) {
            length = ((data[2] << 24) | (data[3] << 16) | (data[4] << 8) | data[5]) >>> 0;
            offset = 6;
        } else throw new Error('Unsupported OpenPGP packet length');
    } else {
        /* Old format */
        tag = (header >> 2) & 0x0f;
        switch (header & 0x03) {
            case 0:
                length = data[1];
                offset = 2;
                break;
            case 1:
                length = (data[1] << 8) | data[2];
                offset = 3;
                break;
            case 2:
                length = ((data[1] << 24) | (data[2] << 16) | (data[3] << 8) | data[4]) >>> 0;
                offset = 5;
                break;
            default:
                throw new Error('Unsupported OpenPGP packet length');
        }
    }

    if (offset + length > data.length) throw new Error('Truncated OpenPGP packet');
    return { tag, body: data.subarray(offset, offset + length) };
};

const toHex = (buffer: ArrayBuffer) =>
    Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();

/** `ABCD1234...` into `ABCD 1234 ...` */
export const formatFingerprint = (hex: string) => hex.match(/.{1,4}/g)?.join(' ') ?? hex;

/**
 * OpenPGP fingerprint of the primary key of an armored public key (v4:
 * SHA-1, v5/v6: SHA-256). Falls back to the SHA-256 of the whole block
 * when it cannot be parsed, so a changed key always shows a new value.
 */
export const getKeyFingerprint = async (armoredKey: string): Promise<string> => {
    try {
        const { tag, body } = readFirstPacket(dearmor(armoredKey));
        if (tag !== 6) throw new Error('Not a public key');
        const version = body[0];

        if (version === 4) {
            const material = new Uint8Array(3 + body.length);
            material.set([0x99, (body.length >> 8) & 0xff, body.length & 0xff]);
            material.set(body, 3);
            return formatFingerprint(toHex(await crypto.subtle.digest('SHA-1', material)));
        }

        if (version === 5 || version === 6) {
            const material = new Uint8Array(5 + body.length);
            const len = body.length;
            material.set([
                version === 6 ? 0x9b : 0x9a,
                (len >>> 24) & 0xff,
                (len >> 16) & 0xff,
                (len >> 8) & 0xff,
                len & 0xff,
            ]);
            material.set(body, 5);
            return formatFingerprint(toHex(await crypto.subtle.digest('SHA-256', material)));
        }

        throw new Error('Unsupported key version');
    } catch {
        const bytes = new TextEncoder().encode(armoredKey.trim());
        return formatFingerprint(toHex(await crypto.subtle.digest('SHA-256', bytes)));
    }
};
