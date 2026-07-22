#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'
node scripts/playable-launcher.mjs
