#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Build and package the same-origin web application.
set -euo pipefail

if [[ $# != 1 || -z "$1" ]]; then
  echo "Usage: bash scripts/package-static-export.sh OUTPUT_DIRECTORY" >&2
  exit 2
fi
destination=$(realpath -m -- "$1")
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
case "$destination/" in
  "$PWD/out/"*) echo "Choose an archive directory outside the static export." >&2; exit 2 ;;
esac

# Next reads ignored .env files. Allow only the fresh dependency installation.
extras=$(git ls-files --others --directory --no-empty-directory -- . ':!node_modules')
if [[ -n "$extras" ]] || ! git diff --quiet; then
  echo "Use a fresh checkout with only the locked dependencies and staged sources." >&2
  exit 1
fi
commit=$(git rev-parse HEAD)
tree=$(git write-tree)
epoch=$(git show -s --format=%ct "$commit")
export LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH="$epoch"
export FLUCTARA_STATIC_RELEASE_TREE="$tree" NEXT_PUBLIC_API_BASE=""
unset NEXT_DEPLOYMENT_ID NEXT_PUBLIC_BUILD_ID EXPECTED_BASE_CSP TAR_OPTIONS GZIP
mkdir -- "$destination"

pnpm build
# Reject links and special files before any release validation follows them.
unexpected=$(find out ! -type f ! -type d -print -quit)
if [[ -n "$unexpected" ]]; then
  echo "The export must contain only directories and regular files." >&2
  exit 1
fi
pnpm web:gate
git diff --quiet
test "$(git rev-parse HEAD)" = "$commit"
test "$(git write-tree)" = "$tree"
test "$(cat .next/BUILD_ID)" = "$tree"
test -s out/.csp-manifest.json
test -s out/.csp-headers.caddy

# Archive the directory itself to retain hidden policy files. Normalize host metadata.
archive="$destination/fluctara-app-static.tar.gz"
tar --format=gnu --sort=name --mtime="@$epoch" --owner=0 --group=0 --numeric-owner \
  --mode='u=rwX,go=rX' --hard-dereference -C out -cf - . | gzip -n -9 > "$archive.tmp"
mv -- "$archive.tmp" "$archive"
sha256sum -- "$archive"
