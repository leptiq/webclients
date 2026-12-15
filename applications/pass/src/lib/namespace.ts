/**
 * Storage namespace of the running client.
 *
 * The web app is served by the Leptiq server it talks to, so its local
 * data needs no server namespace (empty). The desktop app talks to any
 * number of servers from one origin (`file://`): LocalIDs and UserIDs of
 * different servers may collide, so every local key and database of an
 * account carries the server it belongs to (`<key>@<serverId>`). The
 * desktop app sets the namespace of the active server at load, before
 * anything reads local data.
 */

let namespace = '';

export const setStorageNamespace = (value: string) => {
    if (value.includes('@')) throw new Error('Invalid storage namespace');
    namespace = value;
};

export const getStorageNamespace = () => namespace;

/** Appends `@<namespace>` to `key` when there is a namespace. */
export const withNamespace = (key: string, ns: string = namespace) => (ns ? `${key}@${ns}` : key);

/** Splits a key built with `withNamespace` into its key and namespace. */
export const splitNamespace = (value: string): { key: string; namespace: string } => {
    const index = value.indexOf('@');
    return index === -1
        ? { key: value, namespace: '' }
        : { key: value.slice(0, index), namespace: value.slice(index + 1) };
};
