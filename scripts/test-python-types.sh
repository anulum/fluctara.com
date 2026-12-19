#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Verify discovery and strict typing with a temporary Git index
set -euo pipefail

root=$(git rev-parse --show-toplevel)
export FLUCTARA_E2E_BACKEND_ROOT
FLUCTARA_E2E_BACKEND_ROOT=$(cd -- "${FLUCTARA_E2E_BACKEND_ROOT:-"$root/../FLUCTARA"}" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
cd "$work"
git init -q
mkdir -p tools/nested
printf 'count: int = 1\n' > tools/count.py
git add -- tools/count.py
probe=tools/nested/future.py
printf 'count: int = "bad"\ndef current():\n    return count\n' > "$probe"

# The untracked file must stay out. Tracking it must expose both diagnostics.
bash "$root/scripts/check-python-types.sh"
git add -- "$probe"
if bash "$root/scripts/check-python-types.sh" >report 2>&1; then
    echo 'Strict Python checking accepted a new file with two type errors' >&2
    exit 1
fi
grep -F "$probe:1:" report | grep -F '[assignment]'
grep -F "$probe:2:" report | grep -F '[no-untyped-def]'
