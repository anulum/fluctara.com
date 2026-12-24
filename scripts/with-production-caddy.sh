#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Run a command with the web server of the production host.
#
# Usage: bash scripts/with-production-caddy.sh COMMAND [ARGUMENT...]
#
# The command finds the program in FLUCTARA_CADDY, which may name an installed Caddy. Without it
# the release that runs on the production host is fetched and checked against the SHA-256 that
# GitHub records for the archive.
set -euo pipefail

[[ $# -gt 0 ]] || { echo "usage: with-production-caddy.sh COMMAND [ARGUMENT...]" >&2; exit 2; }
if [[ -z ${FLUCTARA_CADDY:-} ]]; then
  folder=$(mktemp -d)
  trap 'rm -r "${folder:?}"' EXIT
  curl -fsSL --retry 3 -o "$folder/caddy.tar.gz" \
    https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_linux_amd64.tar.gz
  echo "5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb  $folder/caddy.tar.gz" \
    | sha256sum --check --strict
  tar -xzf "$folder/caddy.tar.gz" -C "$folder" caddy
  export FLUCTARA_CADDY=$folder/caddy
fi
"$@"
