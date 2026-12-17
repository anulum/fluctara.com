#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Check the frontend development environment

set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

node --version
pnpm --version
python --version
pnpm changelog:check
pnpm exec tsc --noEmit -p tsconfig.json
