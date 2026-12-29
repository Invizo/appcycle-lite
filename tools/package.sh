#!/usr/bin/env bash
# Makes what a release offers for download: install.sh, and the files that start the published image as .zip and .tar.gz.
# Takes them from the last commit: tools/package.sh FOLDER
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:?Name a folder for the files}
mkdir -p "$out"
for format in zip tar.gz; do
  git archive --format="$format" --prefix=appcycle-lite/ -o "$out/appcycle-lite.$format" HEAD \
    .env.example LICENSE THIRD_PARTY_NOTICES.md compose.yaml docs/api-and-mcp.md docs/install.md docs/tracking.md tools/lite.sh
done
cp install.sh "$out/"
