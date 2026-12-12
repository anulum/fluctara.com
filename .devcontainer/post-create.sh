#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Commercial license available
# © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
# © Code 2020–2026 Miroslav Šotek. All rights reserved.
# ORCID: 0009-0009-3560-0851
# Contact: www.anulum.li | protoscience@anulum.li
# Fluctara — Install the locked frontend development environment

set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

pnpm install --frozen-lockfile
python3 -m venv .venv-devcontainer
venv_python=.venv-devcontainer/bin/python

"${venv_python}" -m pip install --require-hashes --only-binary=:all: \
    -r .devcontainer/requirements-build-py3.12.txt
# REUSE 6.2.0 provides a source distribution for Python 3.12.
"${venv_python}" -m pip install --require-hashes --no-build-isolation \
    --only-binary=:all: --no-binary=reuse \
    -r requirements-ci-changelog.txt -r requirements-ci-audit.txt \
    -r requirements-ci-licence.txt -r requirements-ci-lint.txt
"${venv_python}" -m pip check
