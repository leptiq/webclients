#!/usr/bin/env bash
# Builds the Leptiq web clients. Nothing about your server is built in:
#
# - The web apps (account, pass, drive, lumo) are served by your server and
#   talk to the API on their own origin (/api).
# - The browser extension and the Authenticator ask the user for the server's
#   domain and read https://<domain>/.well-known/leptiq, so one build works
#   with every Leptiq server.
#
#   leptiq/build.sh                                   # account, pass, pass-extension
#   APPS="account pass drive lumo" leptiq/build.sh
#   APPS=pass-extension BUILD_TARGET=firefox leptiq/build.sh
#   LAYOUT=path APPS="account pass" leptiq/build.sh   # apps under example.com/<app>/
#
# Apps: account (sign-in; every other app needs it), pass, pass-extension,
# authenticator, drive, lumo. Each is built into applications/<app>/dist.
#
# LAYOUT: "subdomain" (default: account.example.com, pass.example.com...) or
# "path" (one host: example.com/account/, example.com/pass/...). It must match
# `layout` in the server's leptiq.toml. Only the web apps depend on it.
set -euo pipefail

cd "$(dirname "$0")/.."
TARGET="${BUILD_TARGET:-chrome}"
APPS="${APPS:-account pass pass-extension}"
LAYOUT="${LAYOUT:-subdomain}"
PNPM="npx -y pnpm@$(sed -n 's/.*"packageManager": "pnpm@\([^"]*\)".*/\1/p' package.json)"

case "$LAYOUT" in
    subdomain | path) ;;
    *) echo "LAYOUT must be \"subdomain\" or \"path\", not \"$LAYOUT\"" >&2; exit 1 ;;
esac
if [ -n "${DOMAIN:-}" ]; then
    echo "note: DOMAIN is no longer needed; clients find the server at runtime" >&2
fi

filters=()
for app in $APPS; do
    case "$app" in
        account) filters+=(--filter 'proton-account...') ;;
        pass) filters+=(--filter 'proton-pass...') ;;
        pass-extension) filters+=(--filter 'proton-pass-extension...') ;;
        authenticator) filters+=(--filter 'proton-authenticator...') ;;
        drive) filters+=(--filter 'proton-drive...') ;;
        lumo) filters+=(--filter 'proton-lumo...') ;;
        *) echo "unknown app: $app" >&2; exit 1 ;;
    esac
done
CI=true $PNPM install --frozen-lockfile "${filters[@]}"

export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}" NODE_ENV=production

# Web apps use the API on their own origin (/api). In the path layout each app
# lives under /<app>/ of one host.
web_build() {
    local public_path=()
    if [ "$LAYOUT" = path ]; then
        public_path=(--publicPath "/$1/")
    fi
    (cd "applications/$1" && TS_NODE_PROJECT=../../tsconfig.webpack.json \
        npx proton-pack build --appMode=sso --api=/api "${public_path[@]}" "${@:2}")
}

for app in $APPS; do
    case "$app" in
        account) web_build account ;;
        pass) web_build pass --noLogicalScss ;;
        drive) web_build drive ;;
        # The Assistant fetches your server's key at runtime (/api/assistant/public-key).
        lumo) web_build lumo ;;
        authenticator)
            (cd applications/authenticator && npx webpack --config webpack.config.ts) ;;
        pass-extension)
            (
                cd applications/pass-extension
                rm -rf dist
                BUILD_TARGET="$TARGET" npx webpack --config webpack.config.ts
            ) ;;
    esac
    echo "built $app: applications/$app/dist"
done
