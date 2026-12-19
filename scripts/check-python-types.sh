#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Check frontend Python against the backend that renders its fixtures
set -euo pipefail

frontend=$(git rev-parse --show-toplevel)
backend=${FLUCTARA_E2E_BACKEND_ROOT:-"$frontend/../FLUCTARA"}
manifest=$(mktemp)
trap 'rm -f -- "$manifest"' EXIT
git -C "$frontend" ls-files -z --error-unmatch -- '*.py' > "$manifest"
sources=()
while IFS= read -r -d '' path; do
    sources+=("$frontend/$path")
done < "$manifest"

# The backend config resolves src/fluctara and the extension's shipped types
# relative to its own checkout. Keep frontend modules rooted at the app.
cd -- "$backend"
MYPYPATH="$frontend" .venv/bin/python -m mypy --config-file pyproject.toml \
    --strict --explicit-package-bases --cache-dir "$frontend/output/mypy" "${sources[@]}"
